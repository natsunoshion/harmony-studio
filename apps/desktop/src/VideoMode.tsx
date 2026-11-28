import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { Group, Panel, Separator } from "react-resizable-panels";
import {
  Button as HeroButton,
  Card,
  CardBody,
  Chip,
  Progress,
  Switch,
} from "@heroui/react";
import {
  Activity,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { HarmonyVideo, videoTimeline, type VideoProps } from "@harmony/video";
import {
  energySchema,
  projectSchema,
  analyze,
  keyAt,
  functionColors,
  type Project,
  type Energy,
} from "@harmony/core";
import { z } from "zod";
import { API, request } from "./api";
import { useStore, flushSave } from "./store";
import { StandardSettings } from "./StandardSettings";
import { CoverDesigner } from "./CoverDesigner";
import { Button, Input, Select } from "./components/ui";

const RENDERER = "http://127.0.0.1:8766";
// Module-level cache for 3.4MB energy/spectrum payloads so switching Edit <-> Video is 0ms instant!
const energyCache = new Map<string, Energy>();

function parseEnergyFast(raw: unknown): Energy {
  if (
    raw &&
    typeof raw === "object" &&
    "fps" in raw &&
    "low" in raw &&
    "full" in raw &&
    Array.isArray((raw as Energy).low) &&
    Array.isArray((raw as Energy).full)
  ) {
    return raw as Energy;
  }
  return energySchema.parse(raw);
}
const jobSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  status: z.enum(["queued", "rendering", "complete", "error", "cancelled"]),
  progress: z.number().min(0).max(1),
  stage: z.string(),
  started: z.number(),
  etaSec: z.number().nullable(),
  output: z.string().optional(),
  error: z.string().optional(),
});
type Job = z.infer<typeof jobSchema>;

async function renderRequest(path: string, body?: unknown) {
  const response = await fetch(
    RENDERER + path,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "导出服务不可用");
  return result;
}

export function VideoMode({
  project,
  playerRef,
  initialTime,
  autoPlay = false,
  showSettings = true,
  onPlaying,
}: {
  project: Project;
  playerRef: React.RefObject<PlayerRef>;
  initialTime: number;
  autoPlay?: boolean;
  showSettings?: boolean;
  onPlaying: (playing: boolean) => void;
}) {
  const edit = useStore((s) => s.edit);
  const [energy, setEnergy] = useState<Energy | null>(null),
    [energyStatus, setEnergyStatus] = useState("正在检查能量缓存…"),
    [error, setError] = useState(""),
    [job, setJob] = useState<Job | null>(null),
    [clip, setClip] = useState(false),
    [from, setFrom] = useState(0),
    [to, setTo] = useState(Math.min(20, project.meta.durationSec));
  const mounted = useRef(true),
    initial = useRef(initialTime);
  const settings = project.videoSettings;
  const tl = useMemo(() => videoTimeline(project), [project]);
  const [mode, setMode] = useState<"video" | "cover">("video");
  const [currentCueId, setCurrentCueId] = useState("");
  const lastVideoCueRef = useRef("");

  useEffect(() => {
    if (!(import.meta as { env?: { DEV?: boolean } }).env?.DEV) return;
    // Lets screenshot scripts seek to exact intro/outro frames.
    Object.assign(window, { __harmonyPlayer: playerRef.current, __harmonyTimeline: tl, __harmonyFps: settings.fps });
  });

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const cues = [...settings.scoreCues].sort((a, b) => a.start - b.start);
    const update = (event: { detail: { frame: number } }) => {
      const time = Math.max(0, event.detail.frame / settings.fps - tl.introSec);
      let nextId = "";
      for (let i = cues.length - 1; i >= 0; i--) {
        if (cues[i].start <= time + 0.025) {
          nextId = cues[i].id;
          break;
        }
      }
      if (nextId !== lastVideoCueRef.current) {
        lastVideoCueRef.current = nextId;
        setCurrentCueId(nextId);
      }
    };
    update({ detail: { frame: player.getCurrentFrame() } });
    player.addEventListener("frameupdate", update);
    return () => player.removeEventListener("frameupdate", update);
  }, [project.id, settings.scoreCues, settings.fps, tl.introSec]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const hit = energyCache.get(project.id);
    if (hit && (settings.layout !== "standard" || hit.spectrumVersion === 1)) {
      setEnergy(hit);
      setEnergyStatus(
        settings.layout === "standard" ? "频谱数据就绪" : "能量数据就绪",
      );
      return;
    }
    setEnergy(null);
    setEnergyStatus("正在检查能量缓存…");
    fetch(`${API}/projects/${project.id}/energy`)
      .then(async (r) => {
        if (settings.layout === "standard") {
          const cached = r.ok ? parseEnergyFast(await r.json()) : null;
          const data =
            cached?.spectrumVersion === 1
              ? cached
              : parseEnergyFast(
                  await request(`/projects/${project.id}/energy`, {
                    method: "POST",
                  }),
                );
          energyCache.set(project.id, data);
          if (alive) {
            setEnergy(data);
            setEnergyStatus("频谱数据就绪");
          }
          return;
        }
        if (r.status === 404) {
          if (alive) setEnergyStatus("未生成能量数据 · 呼吸动效已关闭");
          return;
        }
        if (!r.ok) throw new Error("无法读取能量缓存");
        const data = parseEnergyFast(await r.json());
        energyCache.set(project.id, data);
        if (alive) {
          setEnergy(data);
          setEnergyStatus("能量数据就绪");
        }
      })
      .catch((e) => {
        if (alive) {
          setEnergyStatus("呼吸动效已关闭");
          setError(String(e));
        }
      });
    return () => {
      alive = false;
    };
  }, [project.id, settings.layout]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const seekSec =
      initial.current <= 0.02 ? 0 : initial.current + tl.introSec;
    player.seekTo(Math.round(seekSec * settings.fps));
    const play = () => onPlaying(true),
      pause = () => onPlaying(false);
    player.addEventListener("play", play);
    player.addEventListener("pause", pause);
    player.addEventListener("ended", pause);
    if (autoPlay) {
      requestAnimationFrame(() => player.play());
    }
    return () => {
      player.removeEventListener("play", play);
      player.removeEventListener("pause", pause);
      player.removeEventListener("ended", pause);
    };
  }, [project.id]);

  useEffect(() => {
    if (!job || !["queued", "rendering"].includes(job.status)) return;
    let active = true;
    const timer = setInterval(() => {
      renderRequest(`/renders/${job.id}`)
        .then((data) => {
          if (active) setJob(jobSchema.parse(data));
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    }, 750);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [job?.id, job?.status]);

  const inputProps = useMemo<VideoProps>(
    () => ({
      project,
      energy,
      audioUrl: `${API}/projects/${project.id}/audio`,
    }),
    [project, energy],
  );

  function change<K extends keyof Project["videoSettings"]>(
    key: K,
    value: Project["videoSettings"][K],
  ) {
    edit((p) => {
      p.videoSettings[key] = value;
    });
  }

  async function computeEnergy() {
    setError("");
    setEnergyStatus("正在计算低频与全频能量…");
    try {
      const result = energySchema.parse(
        await request(`/projects/${project.id}/energy`, { method: "POST" }),
      );
      if (mounted.current) {
        setEnergy(result);
        setEnergyStatus("能量数据就绪");
      }
    } catch (e) {
      if (mounted.current) {
        setError(String(e));
        setEnergyStatus("计算失败 · 呼吸动效已关闭");
      }
    }
  }

  async function exportVideo() {
    setError("");
    try {
      playerRef.current?.pause();
      await flushSave();
      const snapshot = projectSchema.parse(useStore.getState().project);
      if (clip && (to <= from || from < 0 || to > project.meta.durationSec))
        throw new Error("请设置有效的片段起止时间");
      const rangeTag = clip
        ? `${Math.round(from)}s-${Math.round(to)}s`
        : `${settings.resolution}-${settings.fps}fps`;
      const defaultName = `${project.meta.title || "harmony"}-${rangeTag}.mp4`;
      const picked = (await renderRequest("/pick-save-path", {
        defaultName,
      })) as { path: string | null };
      if (!picked.path) return;
      const data = await renderRequest("/renders", {
        project: snapshot,
        ...(clip ? { range: [from, to] } : {}),
        outputPath: picked.path,
      });
      const parsed = jobSchema.parse(data);
      sessionStorage.setItem("harmony-export:" + project.id, parsed.id);
      if (mounted.current) setJob(parsed);
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => {
    const id = sessionStorage.getItem("harmony-export:" + project.id);
    if (id)
      renderRequest("/renders/" + id)
        .then((data) => {
          if (mounted.current) setJob(jobSchema.parse(data));
        })
        .catch(() => sessionStorage.removeItem("harmony-export:" + project.id));
  }, [project.id]);

  const busy = job?.status === "queued" || job?.status === "rendering";
  const fps = settings.fps;

  if (mode === "cover") {
    return (
      <CoverDesigner
        project={project}
        showSettings={showSettings}
        onSwitchToVideo={() => setMode("video")}
      />
    );
  }

  return (
    <div className="video-workspace flex min-h-0 flex-1 overflow-hidden bg-bg-0">
      <Group orientation="horizontal" className="h-full w-full">
        {/* Left: Cinema Stage + Bottom Dock */}
        <Panel defaultSize={showSettings ? "74%" : "100%"} minSize="55%">
          <Group orientation="vertical" className="h-full w-full">
            {/* Stage Panel */}
            <Panel
              defaultSize={settings.layout === "standard" ? "62%" : "100%"}
              minSize="38%"
              className="flex min-h-0 flex-col bg-bg-0"
            >
              {/* Harmonic Color Scrubber */}
              <div
                className="video-overview relative h-2.5 w-full shrink-0 border-b border-border bg-bg-1"
                aria-label="视频概览"
              >
                {project.chords.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`定位 ${c.symbol} ${c.start} 秒`}
                    style={{
                      left: `${(c.start / project.meta.durationSec) * 100}%`,
                      width: `${((c.end - c.start) / project.meta.durationSec) * 100}%`,
                      background:
                        functionColors[
                          analyze(c, keyAt(project, c.start)).func
                        ] + "99",
                    }}
                    className="absolute inset-y-0 border-r border-bg-0/40 transition-opacity hover:opacity-100"
                    onClick={() =>
                      playerRef.current?.seekTo(
                        Math.round((c.start + tl.introSec) * fps),
                      )
                    }
                  />
                ))}
              </div>

              {/* Stage Info Header */}
              <div className="flex h-8 shrink-0 items-center justify-between border-b border-border/60 bg-bg-1/70 px-3.5 text-[11px] text-text-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-text-1">
                    <Film className="h-3.5 w-3.5 text-accent" />
                    视频预览
                  </span>
                  <Button variant="ghost" size="xs" onClick={() => setMode("cover")}>
                    <ImageIcon className="h-3 w-3" />
                    封面设计
                  </Button>
                </div>
                <span className="font-mono text-[10.5px] text-text-3">
                  {settings.resolution === "4K" ? "3840 × 2160" : "1920 × 1080"}{" "}
                  · {fps} FPS ·{" "}
                  {settings.layout === "standard" ? "标准和声分析" : "Midnight"}
                </span>
              </div>

              {/* Framed 16:9 Cinema Preview — zero letterbox, tight fit */}
              <div
                className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2"
                style={{
                  background:
                    "radial-gradient(ellipse at 50% 45%, color-mix(in srgb, var(--accent) 12%, var(--bg-0)) 0%, var(--bg-0) 75%)",
                }}
              >
                <div className="relative flex h-full max-w-full aspect-video items-center justify-center overflow-hidden rounded-lg shadow-[0_14px_40px_rgba(0,0,0,0.38),0_0_0_1px_rgba(255,255,255,0.12)]">
                  <Player
                    ref={playerRef}
                    component={HarmonyVideo}
                    inputProps={inputProps}
                    durationInFrames={Math.max(
                      1,
                      Math.ceil(tl.totalSec * fps),
                    )}
                    compositionWidth={
                      settings.previewQuality === "draft"
                        ? 960
                        : settings.resolution === "4K"
                          ? 3840
                          : 1920
                    }
                    compositionHeight={
                      settings.previewQuality === "draft"
                        ? 540
                        : settings.resolution === "4K"
                          ? 2160
                          : 1080
                    }
                    fps={fps}
                    controls
                    spaceKeyToPlayOrPause={false}
                    numberOfSharedAudioTags={1}
                    style={{ width: "100%", height: "100%" }}
                    errorFallback={({ error }) => (
                      <div className="flex h-full items-center justify-center p-4 text-[12px] text-red-400">
                        预览失败：{error.message}
                      </div>
                    )}
                  />
                </div>
              </div>

              {/* Energy / Spectrum Footer Strip */}
              <div className="flex h-8 shrink-0 items-center justify-between border-t border-border bg-bg-1/80 px-3.5 text-[11px] text-text-2">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-emerald-500" />
                  {energyStatus}
                </span>
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={energyStatus.startsWith("正在")}
                  onClick={() => void computeEnergy()}
                >
                  <RefreshCw className="h-3 w-3" />
                  {energy ? "重新分析频谱" : "生成频谱"}
                </Button>
              </div>
            </Panel>

            {settings.layout === "standard" && (
              <>
                <Separator className="h-[3px] bg-border" />
                <Panel defaultSize="38%" minSize="22%">
                  <StandardSettings
                    project={project}
                    currentCueId={currentCueId}
                    onSeek={(time) =>
                      playerRef.current?.seekTo(
                        Math.round((time + tl.introSec) * fps),
                      )
                    }
                    getTime={() =>
                      Math.max(
                        0,
                        (playerRef.current?.getCurrentFrame() ?? 0) / fps -
                          tl.introSec,
                      )
                    }
                  />
                </Panel>
              </>
            )}
          </Group>
        </Panel>

        {showSettings && (
          <>
            <Separator className="w-[3px] bg-border" />

            {/* Right: Video Settings & Export Sidebar */}
            <Panel defaultSize="26%" minSize="20%" maxSize="36%">
          <aside className="video-settings flex h-full w-full flex-col overflow-hidden bg-bg-1 text-text-1">
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-border px-3">
              <span className="text-[11.5px] font-semibold tracking-tight text-text-1">
                画面与导出
              </span>
              <Chip size="sm" variant="flat" color="primary" className="h-5 font-mono text-[10px]">
                MP4
              </Chip>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-3">
              {/* Frame / Layout Section */}
              <Card shadow="none" className="border border-border bg-bg-0/40">
                <CardBody className="gap-2 p-2.5">
                <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                  画面
                </h3>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-text-2">布局</span>
                  <Select
                    compact
                    aria-label="视频布局"
                    value={settings.layout}
                    onChange={(e) =>
                      change("layout", e.target.value as "standard" | "midnight")
                    }
                    wrapperClassName="w-36"
                  >
                    <option value="standard">标准和声分析</option>
                    <option value="midnight">和弦与琴键</option>
                  </Select>
                </div>
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-text-2">画幅</span>
                  <span className="font-mono text-[11.5px] text-text-1">
                    16:9 · 横屏
                  </span>
                </div>
                {settings.layout === "standard" ? (
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="text-text-2">样式</span>
                    <Select
                      compact
                      aria-label="视频样式"
                      value={settings.standardStyle}
                      onChange={(e) =>
                        change("standardStyle", e.target.value as "glass" | "board")
                      }
                      wrapperClassName="w-36"
                    >
                      <option value="board">板书 · 分页讲解</option>
                      <option value="glass">玻璃 · 滚动轨道</option>
                    </Select>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-text-2">主题</span>
                    <span className="text-[11.5px] text-text-1">Midnight</span>
                  </div>
                )}
                {settings.layout === "standard" && settings.standardStyle === "board" && (
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="text-text-2">配色</span>
                    <div className="flex gap-1.5">
                      <Select
                        compact
                        aria-label="板书配色"
                        value={settings.boardPalette}
                        onChange={(e) =>
                          change("boardPalette", e.target.value as "cover" | "claude" | "slate")
                        }
                        wrapperClassName="w-[88px]"
                      >
                        <option value="cover">封面取色</option>
                        <option value="claude">Claude</option>
                        <option value="slate">冷灰</option>
                      </Select>
                      <Select
                        compact
                        aria-label="板书明暗"
                        value={settings.boardTone}
                        onChange={(e) => change("boardTone", e.target.value as "dark" | "light")}
                        wrapperClassName="w-[60px]"
                      >
                        <option value="dark">深色</option>
                        <option value="light">浅色</option>
                      </Select>
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-text-2">预览质量</span>
                  <Select
                    compact
                    aria-label="预览质量"
                    value={settings.previewQuality}
                    onChange={(e) =>
                      change(
                        "previewQuality",
                        e.target.value as "draft" | "full",
                      )
                    }
                    wrapperClassName="w-36"
                  >
                    <option value="draft">流畅</option>
                    <option value="full">完整</option>
                  </Select>
                </div>
                </CardBody>
              </Card>

              {/* Layers Section */}
              <Card shadow="none" className="border border-border bg-bg-0/40">
                <CardBody className="gap-2 p-2.5">
                <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                  显示元素
                </h3>
                {settings.layout === "midnight" && (
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="text-text-2">琴键样式</span>
                    <Select
                      compact
                      aria-label="琴键样式"
                      value={settings.pianoStyle}
                      onChange={(e) =>
                        change(
                          "pianoStyle",
                          e.target.value as "classic" | "photo",
                        )
                      }
                      wrapperClassName="w-36"
                    >
                      <option value="classic">简洁琴键</option>
                      <option value="photo">照片琴键</option>
                    </Select>
                  </div>
                )}

                {(
                  [
                    ["roman", "级数"],
                    ["piano", "钢琴"],
                    ["circle", "五度圈"],
                    ["voiceLeading", "声部连接"],
                    ["beats", "拍点"],
                    ["progress", "进度条"],
                    ["watermark", "创作者署名"],
                  ] as const
                )
                  .filter(
                    ([key]) =>
                      settings.layout === "midnight" ||
                      ![
                        "piano",
                        "circle",
                        "voiceLeading",
                        "beats",
                        "progress",
                      ].includes(key),
                  )
                  .map(([key, label]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between text-[12px] text-text-2"
                    >
                      <span>{label}</span>
                      <Switch
                        size="sm"
                        aria-label={label}
                        isSelected={settings[key]}
                        onValueChange={(v) => change(key, v)}
                      />
                    </div>
                  ))}

                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-text-2">标签语言</span>
                  <Select
                    compact
                    value={settings.language}
                    onChange={(e) =>
                      change("language", e.target.value as "zh" | "en" | "both")
                    }
                    wrapperClassName="w-36"
                  >
                    <option value="both">中文 / English</option>
                    <option value="zh">中文</option>
                    <option value="en">English</option>
                  </Select>
                </div>

                {settings.watermark && (
                  <div className="space-y-2 border-t border-border/60 pt-2">
                    <Input
                      compact
                      aria-label="创作者名称"
                      placeholder="创作者名称"
                      value={settings.creator}
                      onChange={(e) => change("creator", e.target.value)}
                    />
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="text-text-2">署名位置</span>
                      <Select
                        compact
                        value={settings.watermarkPosition}
                        onChange={(e) =>
                          change(
                            "watermarkPosition",
                            e.target
                              .value as typeof settings.watermarkPosition,
                          )
                        }
                        wrapperClassName="w-28"
                      >
                        {Object.entries({
                          "top-left": "左上",
                          "top-right": "右上",
                          "bottom-left": "左下",
                          "bottom-right": "右下",
                        }).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                )}
                </CardBody>
              </Card>

              {/* Intro & Finis Outro Section */}
              {settings.layout === "standard" &&
                settings.standardStyle === "board" && (
                  <Card
                    shadow="none"
                    className="border border-border bg-bg-0/40"
                  >
                    <CardBody className="gap-2 p-2.5">
                      <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                        片头与尾声
                      </h3>
                      <div className="flex items-center justify-between text-[12px] text-text-2">
                        <span>黑胶片头动效</span>
                        <Switch
                          size="sm"
                          aria-label="黑胶片头动效"
                          isSelected={settings.intro}
                          onValueChange={(v) => change("intro", v)}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[12px] text-text-2">
                        <span>终止淡出尾声</span>
                        <Switch
                          size="sm"
                          aria-label="终止淡出尾声"
                          isSelected={settings.outro}
                          onValueChange={(v) => change("outro", v)}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-text-2">终止小节</span>
                        <div className="flex items-center gap-1.5">
                          <Input
                            compact
                            aria-label="终止小节"
                            type="number"
                            min={1}
                            max={Math.max(1, project.grid.downbeats.length)}
                            placeholder={`全曲 (${project.grid.downbeats.length})`}
                            className="w-28 font-mono"
                            value={settings.endBar ?? ""}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              if (!raw) {
                                edit((p) => {
                                  delete p.videoSettings.endBar;
                                });
                                return;
                              }
                              const n = Math.floor(Number(raw));
                              if (
                                Number.isFinite(n) &&
                                n >= 1 &&
                                n <= project.grid.downbeats.length
                              ) {
                                change("endBar", n);
                              }
                            }}
                          />
                        </div>
                      </div>
                      {settings.outro && (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="text-text-2">尾声时长（秒）</span>
                            <Input
                              compact
                              aria-label="尾声时长"
                              type="number"
                              min={1}
                              max={10}
                              step={0.5}
                              className="w-28 font-mono"
                              value={settings.outroDuration}
                              onChange={(e) => {
                                const n = Number(e.target.value);
                                if (Number.isFinite(n) && n >= 1 && n <= 10) {
                                  change("outroDuration", n);
                                }
                              }}
                            />
                          </div>
                          <div className="space-y-1 text-[11px]">
                            <span className="text-text-3">尾声寄语</span>
                            <Input
                              compact
                              aria-label="尾声寄语"
                              placeholder="Thanks for listening"
                              value={settings.outroText}
                              onChange={(e) =>
                                change("outroText", e.target.value)
                              }
                            />
                          </div>
                        </>
                      )}
                    </CardBody>
                  </Card>
                )}

              {/* Technical Parameters */}
              <Card shadow="none" className="border border-border bg-bg-0/40">
                <CardBody className="gap-2 p-2.5">
                <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                  技术参数
                </h3>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-text-2">帧率</span>
                  <Select
                    compact
                    aria-label="视频帧率"
                    value={fps}
                    onChange={(e) =>
                      change("fps", Number(e.target.value) as 30 | 60)
                    }
                    wrapperClassName="w-36"
                  >
                    <option value={60}>60 fps</option>
                    <option value={30}>30 fps</option>
                  </Select>
                </div>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-text-2">分辨率</span>
                  <Select
                    compact
                    aria-label="视频分辨率"
                    value={settings.resolution}
                    onChange={(e) =>
                      change("resolution", e.target.value as "1080p" | "4K")
                    }
                    wrapperClassName="w-36"
                  >
                    <option>1080p</option>
                    <option>4K</option>
                  </Select>
                </div>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-text-2">画面偏移</span>
                  <Select
                    compact
                    aria-label="视觉提前量"
                    value={settings.visualOffsetFrames}
                    onChange={(e) =>
                      change("visualOffsetFrames", Number(e.target.value))
                    }
                    wrapperClassName="w-36"
                  >
                    {[-2, -1, 0, 1, 2].map((n) => (
                      <option key={n} value={n}>
                        {n < 0 ? `提前 ${-n}` : n > 0 ? `延后 ${n}` : "同步 0"}{" "}
                        帧
                      </option>
                    ))}
                  </Select>
                </div>
                <p className="font-mono text-[10.5px] text-text-3">
                  H.264 · AAC 320 kbps · 原曲音频
                </p>
                </CardBody>
              </Card>

              {/* Export Section */}
              <Card shadow="none" className="border border-border bg-bg-0/40">
                <CardBody className="gap-2.5 p-2.5">
                <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                  导出
                </h3>
                <div className="flex items-center justify-between text-[12px] text-text-2">
                  <span>只导出片段</span>
                  <Switch
                    size="sm"
                    aria-label="只导出片段"
                    isSelected={clip}
                    onValueChange={setClip}
                  />
                </div>

                {clip && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[10.5px] text-text-3">
                      <span>起点（秒）</span>
                      <Input
                        compact
                        aria-label="导出起点"
                        type="number"
                        min={0}
                        max={project.meta.durationSec}
                        step={0.1}
                        className="font-mono"
                        value={from}
                        onChange={(e) => setFrom(Number(e.target.value))}
                      />
                    </label>
                    <label className="space-y-1 text-[10.5px] text-text-3">
                      <span>终点（秒）</span>
                      <Input
                        compact
                        aria-label="导出终点"
                        type="number"
                        min={0}
                        max={project.meta.durationSec}
                        step={0.1}
                        className="font-mono"
                        value={to}
                        onChange={(e) => setTo(Number(e.target.value))}
                      />
                    </label>
                  </div>
                )}

                <HeroButton
                  color="primary"
                  variant="shadow"
                  size="sm"
                  className="export-button h-9 w-full font-medium"
                  isDisabled={busy || !project.chords.length}
                  isLoading={busy}
                  startContent={!busy && <Sparkles className="h-3.5 w-3.5" />}
                  onPress={() => void exportVideo()}
                >
                  导出 MP4
                </HeroButton>

                {job && (
                  <div
                    className="space-y-2 rounded-lg border border-border bg-bg-1 p-2.5 text-[11.5px]"
                    role="status"
                  >
                    <div className="flex items-center justify-between text-text-1">
                      <span>{job.stage}</span>
                      <span className="font-mono text-text-2">
                        {Math.round(job.progress * 100)}%
                      </span>
                    </div>
                    <Progress
                      size="sm"
                      color="primary"
                      isStriped={busy}
                      aria-label="导出进度"
                      value={Math.round(job.progress * 100)}
                    />
                    {job.etaSec !== null && busy && (
                      <div className="text-[10.5px] text-text-3">
                        预计剩余约 {job.etaSec} 秒
                      </div>
                    )}
                    {busy && (
                      <Button
                        variant="default"
                        size="xs"
                        className="w-full"
                        onClick={() =>
                          renderRequest(`/renders/${job.id}/cancel`, {})
                            .then((data) => setJob(jobSchema.parse(data)))
                            .catch((e) => setError(String(e)))
                        }
                      >
                        取消导出
                      </Button>
                    )}
                    {job.status === "complete" && (
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <Button
                          variant="default"
                          size="xs"
                          onClick={() =>
                            renderRequest(
                              `/renders/${job.id}/reveal`,
                              {},
                            ).catch((e) => setError(String(e)))
                          }
                        >
                          <FolderOpen className="h-3 w-3" />
                          在 Finder 中显示
                        </Button>
                        <a
                          href={`${RENDERER}/renders/${job.id}/file`}
                          download
                          className="inline-flex h-6 items-center justify-center gap-1 rounded-[5px] bg-accent-soft px-2 text-[11px] font-medium text-accent transition hover:bg-accent/20"
                        >
                          <Download className="h-3 w-3" />
                          下载视频
                        </a>
                      </div>
                    )}
                    {job.error && (
                      <p className="text-[11px] text-red-400">{job.error}</p>
                    )}
                  </div>
                )}
                </CardBody>
              </Card>

              {error && (
                <div
                  className="flex items-start justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[11.5px] text-red-400"
                  role="alert"
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => setError("")}
                    className="shrink-0 rounded p-0.5 hover:bg-red-500/20"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </aside>
        </Panel>
          </>
        )}
      </Group>
    </div>
  );
}
