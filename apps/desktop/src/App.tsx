import React, { useEffect, useRef, useState } from "react";
import {
  Button as HeroButton,
  Kbd as HeroKbd,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@heroui/react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { X } from "lucide-react";
import { videoTimeline } from "@harmony/video";
import { z } from "zod";
import {
  analyze,
  meterAt,
  rebuildMeterGrid,
  meterRegions,
  normalizeSymbol,
  keyAt,
  diatonicChord,
  insertChords,
  pasteChords,
  snapTime,
  nextPoint,
  gridPoints,
  projectSchema,
  type Project,
  type ChordEvent,
  type Snap,
  type HarmonicAnalysis,
} from "@harmony/core";
import {
  API,
  request,
  listProjects,
  loadProject,
  importAudio,
  getPeaks,
  type Peaks,
} from "./api";
import { useStore, flushSave } from "./store";
import { transport, timecode } from "./audio";
import { Timeline } from "./Timeline";
import { VideoMode } from "./VideoMode";
import type { PlayerRef } from "@remotion/player";
import { isTauri } from "@tauri-apps/api/core";
import { LibraryView } from "./components/LibraryView";
import { TopBar } from "./components/TopBar";
import { InspectorPanel } from "./components/InspectorPanel";
import { StatusBar } from "./components/StatusBar";
import { Button } from "./components/ui";
import { cn } from "./lib/cn";

const help = [
  ["Space", "播放 / 暂停"],
  ["← / →", "选择相邻和弦"],
  ["Shift + ← / →", "按小节移动"],
  ["Enter", "编辑 / 新建和弦"],
  ["B–G；A（未选中）", "直接输入和弦"],
  ["A（选中） / Shift A", "试听 / 叠加试听"],
  ["1–7 / Option 1–7", "三和弦 / 七和弦"],
  ["Shift 1–7", "副属和弦"],
  ["Tab", "提交并继续下一网格"],
  ["⌘C / ⌘V / ⌘D", "复制 / 粘贴 / 紧邻复制"],
  ["Delete / ⌘Z / ⌘⇧Z", "删除 / 撤销 / 重做"],
  ["L / [ / ] / S", "循环 / 变速 / 网格"],
  ["⌘ + 滚轮", "以鼠标为锚点缩放"],
];

export function App() {
  const {
    project: p,
    selected,
    snap,
    saved,
    error,
    open,
    edit,
    select,
    undo,
    redo,
  } = useStore();
  const [beatCandidate, setBeatCandidate] = useState<{
    id: string;
    grid: Project["grid"];
    base: string;
  } | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [mode, setMode] = useState<"edit" | "video">("edit");
  const resumeVideoRef = useRef(false);
  const videoPlayer = useRef<PlayerRef>(null);
  const [library, setLibrary] = useState(true),
    [projects, setProjects] = useState<Project[]>([]),
    [busy, setBusy] = useState(""),
    [notice, setNotice] = useState(""),
    [peaks, setPeaks] = useState<Peaks | null>(null),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1),
    [loop, setLoop] = useState(false),
    [helpOpen, setHelpOpen] = useState(false),
    [inspector, setInspector] = useState(true),
    [draft, setDraft] = useState<string | null>(null),
    [inputError, setInputError] = useState(""),
    [analysis, setAnalysis] = useState("手动编辑"),
    [overlay, setOverlay] = useState(false),
    [inversion, setInversion] = useState<"figured" | "slash">("figured"),
    [triangle, setTriangle] = useState(false);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let cancelled = false;
    if (isTauri())
      import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
        const window = getCurrentWindow();
        const off = await window.onCloseRequested(async (event) => {
          event.preventDefault();
          try {
            await flushSave();
            await window.destroy();
          } catch (error) {
            setNotice(`保存失败，窗口未关闭：${error}`);
          }
        });
        if (cancelled) off();
        else dispose = off;
      });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  const archiveFile = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null),
    input = useRef<HTMLInputElement>(null),
    clock = useRef<HTMLElement>(null),
    clip = useRef<ChordEvent[]>([]),
    cursor = useRef(0),
    events = useRef<EventSource | null>(null),
    editId = useRef<string | null>(null),
    draftTime = useRef(0);

  const active = p?.chords.find((c) => selected.includes(c.id));
  const key = p ? keyAt(p, active?.start ?? cursor.current) : null;
  const harmony = active && key ? analyze(active, key, inversion) : null;
  const fail = (e: unknown) =>
    setNotice(e instanceof Error ? e.message : String(e));
  const refresh = () =>
    listProjects()
      .then(setProjects)
      .catch(() => setNotice("本地服务未连接。请在项目目录运行 pnpm dev。"));

  useEffect(() => {
    refresh();
    return () => events.current?.close();
  }, []);

  useEffect(() => {
    let id = 0;
    const tick = () => {
      const video = mode === "video" && videoPlayer.current;
      const curProj = useStore.getState().project;
      const introSec = curProj ? videoTimeline(curProj).introSec : 0;
      const now = video
        ? Math.max(
            0,
            video.getCurrentFrame() /
              (curProj?.videoSettings.fps ?? 60) -
              introSec,
          )
        : transport.time;
      if (clock.current) clock.current.textContent = timecode(now);
      if (video || transport.playing) cursor.current = now;
      id = requestAnimationFrame(tick);
    };
    tick();
    const ended = () => {
      transport.pause();
      setPlaying(false);
    };
    transport.element.addEventListener("ended", ended);
    return () => {
      cancelAnimationFrame(id);
      transport.element.removeEventListener("ended", ended);
    };
  }, [mode]);

  useEffect(() => {
    if (draft !== null && document.activeElement !== input.current) {
      input.current?.focus();
      input.current?.setSelectionRange(draft.length, draft.length);
    }
  }, [draft === null]);

  const seek = (t: number) => {
    cursor.current = t;
    transport.seek(t);
    if (mode === "video")
      videoPlayer.current?.seekTo(Math.round(t * (p?.videoSettings.fps ?? 60)));
  };

  async function toggle() {
    if (mode === "video") {
      videoPlayer.current?.toggle();
      return;
    }
    try {
      if (transport.playing) transport.pause();
      else await transport.play();
      setPlaying(transport.playing);
    } catch (e) {
      fail(e);
    }
  }

  async function enter(project: Project) {
    events.current?.close();
    setMode("edit");
    open(project);
    cursor.current = 0;
    setPlaying(false);
    setLoop(false);
    transport.loop = null;
    setDraft(null);
    setLibrary(false);
    setPeaks(null);
    setNotice("");
    setAnalysis("手动编辑");
    try {
      await transport.load(`${API}/projects/${project.id}/audio`);
      setPeaks(await getPeaks(project.id));
    } catch (e) {
      fail(e);
    }
  }

  async function analyzeBeats(id: string) {
    const base = JSON.stringify(useStore.getState().project?.grid);
    setDetecting(true);
    setBeatCandidate(null);
    setAnalysis("节拍检测 · 加载模型…");
    try {
      await request(`/projects/${id}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ steps: ["beats"] }),
      });
      events.current?.close();
      const source = new EventSource(`${API}/projects/${id}/events`);
      events.current = source;
      source.onmessage = (e) => {
        try {
          const event = z
            .object({
              status: z.enum(["running", "complete", "error"]),
              progress: z.number(),
              message: z.string().optional(),
              partialResult: projectSchema.innerType().shape.grid.optional(),
            })
            .parse(JSON.parse(e.data));
          if (useStore.getState().project?.id !== id) {
            source.close();
            return;
          }
          if (event.status === "complete" && event.partialResult) {
            setBeatCandidate({ id, grid: event.partialResult!, base });
            setDetecting(false);
            setAnalysis("检测结果待应用");
            source.close();
          } else if (event.status === "error") {
            setDetecting(false);
            setAnalysis("节拍检测失败 · 可手动设置 BPM");
            fail(event.message ?? "检测失败");
            source.close();
          } else
            setAnalysis(
              `节拍检测 ${Math.round(event.progress * 100)}% · ${event.message ?? ""}`,
            );
        } catch (e) {
          setDetecting(false);
          source.close();
          fail(e);
        }
      };
      source.onerror = () => {
        source.close();
        setDetecting(false);
        setAnalysis("节拍连接断开 · 请重试");
      };
    } catch (e) {
      setDetecting(false);
      setAnalysis("节拍检测失败");
      fail(e);
    }
  }

  async function openArchive(f: File) {
    setBusy("正在打开工程…");
    try {
      if (p && !library) await flushSave();
      const data = new FormData();
      data.append("file", f);
      const project = projectSchema.parse(
        await request("/projects/open", { method: "POST", body: data }),
      );
      await enter(project);
      refresh();
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  }

  async function exportArchive() {
    if (!p) return;
    setBusy("正在导出工程…");
    try {
      await flushSave();
      const result = await fetch(`${API}/projects/${p.id}/export`);
      if (!result.ok) throw new Error(await result.text());
      const url = URL.createObjectURL(await result.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${p.meta.title.replace(/[\\/:*?"<>|]/g, "_")}.harmony`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  }

  useEffect(() => {
    const save = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "s" &&
        !library
      ) {
        event.preventDefault();
        void flushSave().catch(fail);
      }
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (saved === "正在保存…" || saved === "保存失败") {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("keydown", save);
    window.addEventListener("beforeunload", leaving);
    return () => {
      window.removeEventListener("keydown", save);
      window.removeEventListener("beforeunload", leaving);
    };
  }, [library, saved]);

  async function importFile(f: File) {
    if (p && !library) {
      try {
        await flushSave();
      } catch (e) {
        fail(e);
        return;
      }
    }
    setBusy("正在导入音频并生成波形…");
    try {
      const project = await importAudio(f);
      await enter(project);
      void analyzeBeats(project.id);
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  }

  function begin(text = "", t?: number) {
    if (!p) return;
    setInspector(true);
    const chord = t === undefined ? active : undefined;
    editId.current = chord?.id ?? null;
    draftTime.current = t ?? chord?.start ?? cursor.current;
    setDraft(text || chord?.symbol || "");
    setInputError("");
    setTimeout(() => input.current?.focus(), 0);
  }

  function commit(advance = false) {
    if (draft === null || !p) return;
    try {
      const symbol = normalizeSymbol(draft),
        existing = p.chords.find((c) => c.id === editId.current);
      const start = existing?.start ?? snapTime(p, draftTime.current, snap),
        end = existing?.end ?? nextPoint(p, start, snap);
      if (end <= start) throw new Error("已到歌曲末尾");
      const c: ChordEvent = {
        id: existing?.id ?? crypto.randomUUID(),
        start,
        end,
        symbol,
        source: "manual",
      };
      edit((q) => {
        q.chords = insertChords(q.chords, [c]);
      });
      select([c.id]);
      if (advance) {
        const t = nextPoint(p, start, snap);
        seek(t);
        editId.current = null;
        draftTime.current = t;
        setDraft("");
        setInputError("");
      } else {
        setDraft(null);
        input.current?.blur();
      }
    } catch (e) {
      setInputError(String(e));
    }
  }

  function insertDegree(n: number, seventh: boolean, secondary: boolean) {
    if (!p) return;
    const start = snapTime(p, cursor.current, snap),
      end = nextPoint(p, start, snap);
    if (end <= start) return;
    const c: ChordEvent = {
      id: crypto.randomUUID(),
      start,
      end,
      symbol: diatonicChord(keyAt(p, start), n, seventh, secondary),
      source: "manual",
    };
    edit((q) => {
      q.chords = insertChords(q.chords, [c]);
    });
    select([c.id]);
  }

  function cycleSpeed(dir: number) {
    const choices = [0.5, 0.75, 1],
      rate = choices[(choices.indexOf(speed) + dir + 3) % 3];
    transport.speed(rate);
    setSpeed(rate);
  }

  function toggleLoop() {
    if (transport.loop) {
      transport.loop = null;
      setLoop(false);
    } else if (p) {
      const sel = p.chords.filter((c) => selected.includes(c.id));
      transport.loop = sel.length
        ? [
            Math.min(...sel.map((c) => c.start)),
            Math.max(...sel.map((c) => c.end)),
          ]
        : [0, p.meta.durationSec];
      setLoop(true);
    }
  }

  function paste(at: number) {
    if (!p) return;
    const incoming = pasteChords(p, clip.current, at);
    edit((q) => {
      q.chords = insertChords(q.chords, incoming);
    });
    select(incoming.map((c) => c.id));
  }

  function context(action: string, t: number) {
    if (!p) return;
    const ids = useStore.getState().selected;
    const selectedChord = p.chords.find((c) => ids.includes(c.id));
    if (action === "edit") begin();
    if (action === "delete")
      edit((q) => {
        q.chords = q.chords.filter((c) => !selected.includes(c.id));
      });
    if (action === "confirm")
      edit((q) => {
        q.chords.forEach((c) => {
          if (selected.includes(c.id)) c.source = "manual";
        });
      });
    if (
      action === "split" &&
      selectedChord &&
      t > selectedChord.start &&
      t < selectedChord.end
    )
      edit((q) => {
        const c = q.chords.find((c) => c.id === selectedChord.id)!;
        const tail = { ...c, id: crypto.randomUUID(), start: t };
        c.end = t;
        q.chords.push(tail);
        q.chords.sort((a, b) => a.start - b.start);
      });
    if (action === "merge" && selectedChord)
      edit((q) => {
        const i = q.chords.findIndex((c) => c.id === selectedChord.id);
        if (i < q.chords.length - 1) {
          q.chords[i].end = q.chords[i + 1].end;
          q.chords.splice(i + 1, 1);
        }
      });
    if (action === "key") {
      seek(t);
      select([]);
      setInspector(true);
      requestAnimationFrame(() => {
        const panel =
          document.querySelector<HTMLDetailsElement>(".tonality-editor");
        if (panel) {
          panel.open = true;
          panel.scrollIntoView({ block: "nearest" });
        }
        document
          .querySelector<HTMLButtonElement>(
            ".tonality-editor .key-actions button",
          )
          ?.click();
      });
    }
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const target = e.target as HTMLElement;
      if (
        e.code === "Space" &&
        !library &&
        p &&
        !helpOpen &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (e.isComposing) return;
        if (
          target.matches("input,textarea,select") ||
          target.isContentEditable ||
          target.closest("[role='listbox'],[role='menu']")
        )
          return;
        e.preventDefault();
        e.stopPropagation();
        if (
          document.activeElement instanceof HTMLElement &&
          document.activeElement.matches("button,[role='tab']")
        ) {
          document.activeElement.blur();
        }
        if (e.repeat) return;
        void toggle();
        return;
      }
      if (
        target.matches("input,textarea,select") ||
        target.isContentEditable ||
        library ||
        !p
      )
        return;
      if (e.key === "?") {
        setHelpOpen(true);
        return;
      }
      if (helpOpen) return;
      if (mode === "video") return;
      const cmd = e.metaKey || e.ctrlKey,
        k = e.key.toLowerCase();
      if (cmd && ["z", "c", "v", "d"].includes(k)) {
        e.preventDefault();
        if (k === "z") e.shiftKey ? redo() : undo();
        if (k === "c")
          clip.current = p.chords
            .filter((c) => selected.includes(c.id))
            .map((c) => ({ ...c }));
        if (k === "v") paste(snapTime(p, cursor.current, snap));
        if (k === "d") {
          clip.current = p.chords
            .filter((c) => selected.includes(c.id))
            .map((c) => ({ ...c }));
          if (clip.current.length)
            paste(Math.max(...clip.current.map((c) => c.end)));
        }
        return;
      }
      if (cmd) return;
      if (e.code === "Space") {
        e.preventDefault();
        void toggle();
      } else if (e.key === "Enter") {
        e.preventDefault();
        begin();
      } else if (e.key === "Tab") {
        e.preventDefault();
        seek(nextPoint(p, cursor.current, snap));
        select([]);
      } else if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        context("delete", cursor.current);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        const idx = p.chords.findIndex((c) => selected.includes(c.id));
        if (!e.shiftKey && idx >= 0) {
          const c =
            p.chords[Math.max(0, Math.min(p.chords.length - 1, idx + dir))];
          select([c.id]);
          seek(c.start);
        } else {
          const grid = gridPoints(p, e.shiftKey ? "Bar" : "Beat");
          const t =
            dir > 0
              ? grid.find((t) => t > cursor.current + 0.001)
              : [...grid].reverse().find((t) => t < cursor.current - 0.001);
          seek(t ?? cursor.current);
        }
      } else if (/^Digit[1-7]$/.test(e.code)) {
        e.preventDefault();
        insertDegree(Number(e.code.at(-1)), e.altKey, e.shiftKey);
      } else if (k === "l") {
        toggleLoop();
      } else if (k === "s") {
        const values: Snap[] = ["Bar", "Beat", "½ Beat", "Off"];
        useStore.setState({ snap: values[(values.indexOf(snap) + 1) % 4] });
      } else if (e.key === "[" || e.key === "]") {
        cycleSpeed(e.key === "]" ? 1 : -1);
      } else if (k === "a" && e.shiftKey) {
        transport.overlay = !transport.overlay;
        setOverlay(transport.overlay);
      } else if (k === "a" && active) {
        void transport.audition(active.symbol).catch(fail);
      } else if (/^[a-g]$/.test(k)) {
        e.preventDefault();
        begin(k.toUpperCase());
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [p, selected, snap, library, active, speed, helpOpen, mode, draft]);

  function updateSymbol(symbol: string) {
    try {
      const normalized = normalizeSymbol(symbol);
      if (active) {
        edit((q) => {
          const c = q.chords.find((c) => c.id === active.id)!;
          c.symbol = normalized;
          c.source = "manual";
        });
        setDraft(null);
        setInputError("");
      }
    } catch (e) {
      setInputError(String(e));
    }
  }

  const section = p?.sections.find(
    (s) => s.start <= cursor.current && s.end > cursor.current,
  );

  function switchMode(next: "edit" | "video") {
    if (next === mode) return;
    const wasPlaying =
      mode === "video"
        ? Boolean(videoPlayer.current?.isPlaying())
        : transport.playing;
    if (mode === "video" && videoPlayer.current) {
      const introSec = p ? videoTimeline(p).introSec : 0;
      const rawSec =
        videoPlayer.current.getCurrentFrame() /
        (p?.videoSettings.fps ?? 60);
      cursor.current = Math.max(
        0,
        Math.min(p?.meta.durationSec ?? rawSec, rawSec - introSec),
      );
      videoPlayer.current.pause();
    } else {
      cursor.current = transport.time;
      transport.pause();
    }
    resumeVideoRef.current = next === "video" && wasPlaying;
    setMode(next);
    if (next === "edit") {
      transport.seek(cursor.current);
      if (wasPlaying) {
        void transport
          .play()
          .then(() => setPlaying(true))
          .catch(() => setPlaying(false));
      } else {
        setPlaying(false);
      }
    } else if (!wasPlaying) {
      setPlaying(false);
    }
  }

  return (
    <main
      className={cn(
        "flex h-screen w-screen flex-col overflow-hidden bg-bg-0 text-text-1",
        mode === "video" ? "video-mode" : "edit-mode",
      )}
      data-native={isTauri() ? "true" : "false"}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f)
          void (f.name.endsWith(".harmony") ? openArchive(f) : importFile(f));
      }}
    >
      <input
        type="file"
        ref={archiveFile}
        hidden
        aria-label="打开工程文件"
        accept=".harmony"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void openArchive(f);
          e.target.value = "";
        }}
      />
      <input
        type="file"
        ref={file}
        hidden
        accept=".mp3,.wav,.flac,.m4a"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f)
            void (f.name.endsWith(".harmony") ? openArchive(f) : importFile(f));
          e.target.value = "";
        }}
      />

      {library ? (
        <LibraryView
          projects={projects}
          onOpenProject={(id) => loadProject(id).then(enter).catch(fail)}
          onOpenArchive={() => archiveFile.current?.click()}
          onImportAudio={() => file.current?.click()}
        />
      ) : (
        p && (
          <>
            <TopBar
              project={p}
              saved={saved}
              mode={mode}
              playing={playing}
              speed={speed}
              loop={loop}
              inspector={inspector}
              clockRef={clock}
              getCursorTime={() => cursor.current}
              onBackToLibrary={async () => {
                transport.pause();
                videoPlayer.current?.pause();
                try {
                  await flushSave();
                  setLibrary(true);
                  refresh();
                } catch (e) {
                  fail(e);
                }
              }}
              onSeekStart={() => seek(0)}
              onTogglePlay={() => void toggle()}
              onNextChord={() =>
                seek(
                  p.chords.find((c) => c.start > cursor.current + 0.01)
                    ?.start ?? p.meta.durationSec,
                )
              }
              onOpenTempoEditor={() => {
                setInspector(true);
                requestAnimationFrame(() => {
                  const panel =
                    document.querySelector<HTMLDetailsElement>(".tempo-editor");
                  if (panel) {
                    panel.open = true;
                    panel.scrollIntoView({ block: "nearest" });
                  }
                });
              }}
              onSaveProject={() => void flushSave().catch(fail)}
              onExportArchive={() => void exportArchive()}
              onOpenArchive={() => archiveFile.current?.click()}
              onChangeSpeed={(v) => {
                setSpeed(v);
                transport.speed(v);
              }}
              onToggleLoop={toggleLoop}
              onSwitchMode={switchMode}
              onToggleInspector={() => setInspector(!inspector)}
            />

            {mode === "video" ? (
              <VideoMode
                project={p}
                playerRef={videoPlayer}
                initialTime={cursor.current}
                autoPlay={resumeVideoRef.current}
                showSettings={inspector}
                onPlaying={setPlaying}
              />
            ) : (
              <div className="workspace flex min-h-0 flex-1 overflow-hidden">
                <Group orientation="horizontal" className="h-full w-full">
                  <Panel defaultSize={inspector ? "74%" : "100%"} minSize="55%">
                    <section className="editor flex h-full min-h-0 flex-col overflow-hidden bg-bg-0">
                      {beatCandidate?.id === p.id && (
                        <div
                          className="beat-candidate flex flex-wrap items-center justify-between gap-2 border-b border-accent/30 bg-accent-soft px-3.5 py-2 text-[12px]"
                          role="status"
                        >
                          <span className="text-text-1">
                            检测结果：{beatCandidate.grid.beats.length} 拍 ·{" "}
                            {Math.round(beatCandidate.grid.bpm)} BPM（当前{" "}
                            {p.grid.beats.length} 拍）
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="primary"
                              size="xs"
                              onClick={() => {
                                if (
                                  JSON.stringify(p.grid) !== beatCandidate.base
                                ) {
                                  setNotice("网格已修改，请重新检测后再应用");
                                  return;
                                }
                                edit((q) => {
                                  const meters = meterRegions(q);
                                  q.grid = {
                                    ...beatCandidate.grid,
                                    meterRegions: meters,
                                  };
                                  rebuildMeterGrid(q);
                                });
                                setBeatCandidate(null);
                                setAnalysis("已应用检测结果");
                              }}
                            >
                              应用检测结果
                            </Button>
                            <Button
                              variant="default"
                              size="xs"
                              onClick={() => {
                                setBeatCandidate(null);
                                setAnalysis("手动编辑");
                              }}
                            >
                              保留当前网格
                            </Button>
                          </div>
                        </div>
                      )}

                      <Timeline
                        peaks={peaks}
                        keyLabel={key ? `${key.tonic} ${key.mode}` : undefined}
                        meterLabel={`${meterAt(p, active?.start ?? cursor.current).numerator}/4`}
                        analysis={analysis}
                        detecting={detecting}
                        onAnalyzeBeats={() => void analyzeBeats(p.id)}
                        onSeek={seek}
                        onInput={begin}
                        onContext={context}
                      />
                    </section>
                  </Panel>

                  {inspector && (
                    <>
                      <Separator className="w-[3px] bg-border" />
                      <Panel defaultSize="26%" minSize="20%" maxSize="36%">
                        <InspectorPanel
                          project={p}
                          active={active}
                          harmony={harmony}
                          selectedCount={selected.length}
                          cursorTime={cursor.current}
                          sectionLabel={section?.label}
                          draft={draft}
                          inputError={inputError}
                          inputRef={input}
                          triangle={triangle}
                          inversion={inversion}
                          shortcuts={help}
                          onSeek={seek}
                          onDraftChange={(v) => {
                            setDraft(v);
                            setInputError("");
                          }}
                          onInputFocus={() => {
                            if (draft === null) {
                              editId.current = active?.id ?? null;
                              draftTime.current =
                                active?.start ?? cursor.current;
                            }
                          }}
                          onCommit={commit}
                          onCancelDraft={() => {
                            setDraft(null);
                            setInputError("");
                          }}
                          onUpdateSymbol={updateSymbol}
                          onAudition={(n) =>
                            void transport.audition(n).catch(fail)
                          }
                          onWrapCardSymbol={(checked) => {
                            if (!active) return;
                            edit((q) => {
                              const chord = q.chords.find((c) => c.id === active.id);
                              if (chord) chord.wrapCardSymbol = checked;
                            });
                          }}
                          onToggleOverride={(checked) => {
                            if (!active || !harmony) return;
                            edit((q) => {
                              q.chords.find(
                                (c) => c.id === active.id,
                              )!.analysisOverride = checked
                                ? { roman: harmony.roman, func: harmony.func }
                                : undefined;
                            });
                          }}
                          onChangeOverrideRoman={(roman) => {
                            if (!active) return;
                            edit((q) => {
                              q.chords.find(
                                (c) => c.id === active.id,
                              )!.analysisOverride!.roman = roman;
                            });
                          }}
                          onChangeOverrideFunc={(func: HarmonicAnalysis["func"]) => {
                            if (!active) return;
                            edit((q) => {
                              q.chords.find(
                                (c) => c.id === active.id,
                              )!.analysisOverride!.func = func;
                            });
                          }}
                          onChangeInversion={setInversion}
                          onChangeTriangle={setTriangle}
                        />
                      </Panel>
                    </>
                  )}
                </Group>
              </div>
            )}

            <StatusBar
              snap={snap}
              overlay={overlay}
              chordCount={p.chords.length}
              saved={saved}
              onChangeSnap={(next) => useStore.setState({ snap: next })}
              onToggleOverlay={() => {
                transport.overlay = !overlay;
                setOverlay(!overlay);
              }}
              onUndo={undo}
              onRedo={redo}
              onOpenHelp={() => setHelpOpen(true)}
            />
          </>
        )
      )}

      {/* Floating Toast Notification */}
      {(busy || notice || error) && (
        <div
          className={cn(
            "notification fixed bottom-10 right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-[12px] shadow-popover backdrop-blur-md",
            notice || error
              ? "border-red-500/40 bg-bg-1/95 text-red-400"
              : "border-border-strong bg-bg-1/95 text-text-1",
          )}
          role="status"
        >
          <span>{busy || notice || error}</span>
          {!busy && (
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => {
                setNotice("");
                useStore.setState({ error: "" });
              }}
              className="rounded p-0.5 text-text-3 hover:bg-bg-2 hover:text-text-1"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* HeroUI Blurred Keyboard Shortcuts Modal */}
      <Modal
        isOpen={helpOpen}
        onOpenChange={setHelpOpen}
        backdrop="blur"
        size="md"
        classNames={{
          base: "bg-bg-1 border border-border-strong text-text-1",
        }}
      >
        <ModalContent>
          {(onClose) => (
            <>
              <ModalHeader className="flex flex-col gap-0.5 pb-1">
                <span className="text-[15px] font-semibold">键盘即工作流</span>
                <span className="text-[12px] font-normal text-text-3">
                  编辑时间线时使用以下快捷键。文本输入框内保持正常输入。
                </span>
              </ModalHeader>
              <ModalBody className="py-2">
                <div className="max-h-[55vh] space-y-1.5 overflow-y-auto rounded-xl border border-border bg-bg-0/60 p-3">
                  {help.map(([k, d]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-3 py-0.5 text-[12px]"
                    >
                      <HeroKbd className="text-[10.5px]">{k}</HeroKbd>
                      <span className="text-text-2">{d}</span>
                    </div>
                  ))}
                </div>
              </ModalBody>
              <ModalFooter className="pt-2">
                <HeroButton color="primary" size="sm" onPress={onClose}>
                  完成
                </HeroButton>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </main>
  );
}
