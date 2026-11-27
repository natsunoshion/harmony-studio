import React, { useMemo, useState } from "react";
import { Button, Chip, Input, Tab, Tabs } from "@heroui/react";
import {
  AudioWaveform,
  FolderOpen,
  LayoutGrid,
  List,
  Music2,
  Plus,
  Search,
  Upload,
  ArrowUpRight,
} from "lucide-react";
import {
  analyze,
  functionColors,
  keyAt,
  type Project,
} from "@harmony/core";
import { timecode } from "../audio";
import { ThemePicker } from "../theme";
import { cn } from "../lib/cn";
import { isTauri } from "@tauri-apps/api/core";

export function LibraryView({
  projects,
  onOpenProject,
  onOpenArchive,
  onImportAudio,
}: {
  projects: Project[];
  onOpenProject: (id: string) => void;
  onOpenArchive: () => void;
  onImportAudio: () => void;
}) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");

  // Pre-compute harmonic ribbon segments once per projects list (avoids 3,700+ analyze() calls per render!)
  const strips = useMemo(() => {
    const map = new Map<string, Array<{ id: string; width: string; color: string }>>();
    for (const project of projects) {
      const dur = Math.max(0.1, project.meta.durationSec);
      map.set(
        project.id,
        project.chords.slice(0, 80).map((c) => ({
          id: c.id,
          width: `${((c.end - c.start) / dur) * 100}%`,
          color: functionColors[analyze(c, keyAt(project, c.start)).func],
        })),
      );
    }
    return map;
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.meta.title.toLowerCase().includes(q) ||
        (p.meta.artist ?? "").toLowerCase().includes(q),
    );
  }, [projects, query]);

  return (
    <div className="studio-warm-canvas flex h-full flex-col text-text-1">
      {/* Native 40px macOS Unified Titlebar — dead-center aligned with trafficLightPosition y=20 */}
      <header
        data-tauri-drag-region
        className={cn(
          "studio-gradient-header flex h-10 shrink-0 items-center justify-between border-b border-border px-3 select-none",
          isTauri() && "pl-[80px]",
        )}
      >
        <div data-tauri-drag-region className="flex flex-1 items-center gap-2">
          <div
            data-tauri-drag-region
            className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-[#CC5A36] to-[#E28A5B] text-white shadow-sm"
          >
            <AudioWaveform className="h-3.5 w-3.5" />
          </div>
          <h1
            data-tauri-drag-region
            className="font-serif text-[14px] font-semibold tracking-tight text-text-1"
          >
            Harmony Studio
          </h1>
          <span
            data-tauri-drag-region
            className="font-mono text-[11px] text-text-3"
          >
            0.1.0
          </span>
        </div>

        <div className="flex items-center gap-2">
          <ThemePicker compact />
          <div className="mx-0.5 h-3.5 w-px bg-border" />
          <Button
            size="sm"
            variant="flat"
            className="h-6 min-h-6 px-2.5 text-[12px]"
            startContent={<FolderOpen className="h-3.5 w-3.5" />}
            onPress={onOpenArchive}
          >
            打开工程
          </Button>
          <Button
            size="sm"
            color="primary"
            variant="solid"
            className="h-6 min-h-6 px-2.5 text-[12px]"
            startContent={<Upload className="h-3.5 w-3.5" />}
            onPress={onImportAudio}
          >
            导入音频
          </Button>
        </div>
      </header>

      {/* Main Content (zero backdrop-blur on cards for buttery 120fps WKWebView scrolling) */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1200px] px-7 py-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                YOUR LIBRARY
              </div>
              <h2 className="font-serif text-[26px] font-semibold tracking-tight text-text-1">
                音乐，从和声开始。
              </h2>
            </div>

            <div className="flex items-center gap-2.5">
              <Input
                size="sm"
                variant="bordered"
                radius="lg"
                isClearable
                value={query}
                onValueChange={setQuery}
                placeholder="搜索曲目或艺人…"
                startContent={<Search className="h-3.5 w-3.5 text-text-3" />}
                className="w-56"
                classNames={{
                  inputWrapper: "h-8 bg-bg-1 border-border",
                }}
              />

              <Tabs
                size="sm"
                radius="lg"
                aria-label="视图切换"
                selectedKey={view}
                onSelectionChange={(k) => setView(k as "grid" | "list")}
                classNames={{
                  tabList: "bg-bg-1 border border-border p-0.5 gap-0.5",
                  tab: "h-7 px-2",
                }}
              >
                <Tab key="grid" title={<LayoutGrid className="h-3.5 w-3.5" />} />
                <Tab key="list" title={<List className="h-3.5 w-3.5" />} />
              </Tabs>

              <Chip size="sm" variant="flat" className="font-mono text-[11.5px]">
                {projects.length} 个项目
              </Chip>
            </div>
          </div>

          {!projects.length ? (
            <button
              type="button"
              onClick={onImportAudio}
              className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border-strong bg-bg-1/80 px-6 py-16 text-center transition-colors hover:border-accent"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#CC5A36]/20 to-[#D9822B]/20 text-accent ring-1 ring-accent/30">
                <Plus className="h-6 w-6" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-text-1">
                  拖入音频文件开始分析
                </div>
                <div className="mt-1 font-mono text-[12px] text-text-3">
                  mp3 · wav · flac · m4a · .harmony
                </div>
              </div>
            </button>
          ) : view === "grid" ? (
            <div className="project-list grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((project) => {
                const key = project.keyRegions[0];
                const cover = project.videoSettings.coverImage;
                const ribbon = strips.get(project.id) ?? [];
                return (
                  <button
                    key={project.id}
                    type="button"
                    data-project-id={project.id}
                    onClick={() => onOpenProject(project.id)}
                    className="project-row group flex flex-col overflow-hidden rounded-xl border border-border bg-bg-1 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md"
                  >
                    <div className="relative h-28 w-full overflow-hidden bg-bg-2">
                      {cover ? (
                        <img
                          src={cover}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#CC5A36]/14 via-[#D48C28]/10 to-[#EFE8DC]/50 dark:from-[#E07A58]/15 dark:via-[#D48C28]/10 dark:to-[#2C2723]/60">
                          <Music2 className="h-8 w-8 text-accent/45" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/45 to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 flex h-2 bg-black/35">
                        {ribbon.map((seg) => (
                          <i
                            key={seg.id}
                            style={{ width: seg.width, background: seg.color }}
                            className="block h-full shrink-0"
                          />
                        ))}
                      </div>
                      <span className="absolute right-2.5 top-2.5 rounded-md bg-black/65 px-2 py-0.5 font-mono text-[11px] text-white">
                        {timecode(project.meta.durationSec)}
                      </span>
                    </div>

                    <div className="flex w-full flex-1 flex-col justify-between gap-2.5 p-3.5">
                      <div className="min-w-0">
                        <div className="truncate font-serif text-[15px] font-semibold text-text-1">
                          {project.meta.title}
                        </div>
                        <div className="mt-0.5 truncate text-[12px] text-text-3">
                          {project.meta.artist || "未知艺人"}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[11.5px] font-medium text-accent">
                            {key.tonic} {key.mode}
                          </span>
                          <span className="font-mono text-[11.5px] text-text-3">
                            {project.chords.length} 和弦
                          </span>
                        </div>
                        <span className="text-[12px] font-medium text-text-3 transition group-hover:text-accent">
                          打开 →
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="project-list overflow-hidden rounded-xl border border-border bg-bg-1 divide-y divide-border/60 shadow-sm">
              {filtered.map((project) => {
                const key = project.keyRegions[0];
                const ribbon = strips.get(project.id) ?? [];
                return (
                  <button
                    key={project.id}
                    type="button"
                    data-project-id={project.id}
                    onClick={() => onOpenProject(project.id)}
                    className="project-row group grid w-full grid-cols-[minmax(180px,1.5fr)_minmax(140px,1fr)_104px_88px_64px] items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-bg-2/70"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-serif text-[14.5px] font-semibold text-text-1">
                        {project.meta.title}
                      </div>
                      <div className="truncate text-[12px] text-text-3">
                        {project.meta.artist || "未知艺人"}
                      </div>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-bg-2">
                      {ribbon.map((seg) => (
                        <i
                          key={seg.id}
                          style={{ width: seg.width, background: seg.color }}
                          className="block h-full shrink-0"
                        />
                      ))}
                    </div>
                    <span className="rounded-md bg-accent-soft px-2 py-0.5 text-center text-[11.5px] font-medium text-accent">
                      {key.tonic} {key.mode}
                    </span>
                    <span className="font-mono text-[12px] tabular-nums text-text-2">
                      {timecode(project.meta.durationSec)}
                    </span>
                    <span className="text-right text-[12px] text-text-3 group-hover:text-accent">
                      打开 →
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
