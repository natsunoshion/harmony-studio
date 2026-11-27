import React from "react";
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Tab,
  Tabs,
} from "@heroui/react";
import {
  ArrowLeft,
  ChevronDown,
  Download,
  FolderOpen,
  PanelRight,
  Pause,
  Play,
  Repeat,
  Save,
  SkipBack,
  SkipForward,
  Sliders,
  Video,
} from "lucide-react";
import type { Project } from "@harmony/core";
import { TempoReadout } from "../TempoEditor";
import { Select } from "./ui";
import { cn } from "../lib/cn";
import { isTauri } from "@tauri-apps/api/core";

export function TopBar({
  project,
  saved,
  mode,
  playing,
  speed,
  loop,
  inspector,
  clockRef,
  getCursorTime,
  onBackToLibrary,
  onSeekStart,
  onTogglePlay,
  onNextChord,
  onOpenTempoEditor,
  onSaveProject,
  onExportArchive,
  onOpenArchive,
  onChangeSpeed,
  onToggleLoop,
  onSwitchMode,
  onToggleInspector,
}: {
  project: Project;
  saved: string;
  mode: "edit" | "video";
  playing: boolean;
  speed: number;
  loop: boolean;
  inspector: boolean;
  clockRef: React.RefObject<HTMLElement>;
  getCursorTime: () => number;
  onBackToLibrary: () => void;
  onSeekStart: () => void;
  onTogglePlay: () => void;
  onNextChord: () => void;
  onOpenTempoEditor: () => void;
  onSaveProject: () => void;
  onExportArchive: () => void;
  onOpenArchive: () => void;
  onChangeSpeed: (v: number) => void;
  onToggleLoop: () => void;
  onSwitchMode: (mode: "edit" | "video") => void;
  onToggleInspector: () => void;
}) {
  const unsaved = saved === "正在保存…" || saved === "保存失败";

  return (
    <header
      data-tauri-drag-region
      className={cn(
        "topbar studio-gradient-header flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border px-3 select-none",
        isTauri() && "pl-[80px]",
      )}
    >
      {/* Left: Back + Song Meta (drag-region on flex container so empty topbar area drags window!) */}
      <div
        data-tauri-drag-region
        className="flex min-w-0 flex-1 items-center gap-2.5"
      >
        <Button
          size="sm"
          variant="light"
          className="h-7 min-w-0 px-2 text-[12.5px] text-text-2"
          startContent={<ArrowLeft className="h-3.5 w-3.5" />}
          onPress={onBackToLibrary}
        >
          项目库
        </Button>

        <div data-tauri-drag-region className="h-4 w-px bg-border" />

        <div data-tauri-drag-region className="min-w-0 flex-1 leading-tight">
          <div data-tauri-drag-region className="flex items-center gap-1.5">
            {unsaved && (
              <span
                className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                aria-label="未保存"
                title="有未保存的修改"
              />
            )}
            <strong
              data-tauri-drag-region
              title={project.meta.title}
              className="truncate font-serif text-[14.5px] font-semibold text-text-1"
            >
              {project.meta.title}
            </strong>
          </div>
          <div
            data-tauri-drag-region
            className="truncate text-[11.5px] text-text-3"
          >
            {project.meta.artist || "Untitled artist"}
          </div>
        </div>
      </div>

      {/* Center: Hardware-style Transport LCD Capsule */}
      <div className="transport flex shrink-0 items-center gap-1 rounded-xl border border-border-strong/60 bg-bg-0/90 px-1.5 py-1 shadow-inner">
        <Button
          isIconOnly
          size="sm"
          variant="light"
          aria-label="Go to beginning"
          onPress={onSeekStart}
          className="h-6 w-6 min-w-6 text-text-2"
        >
          <SkipBack className="h-3.5 w-3.5" />
        </Button>

        <Button
          isIconOnly
          size="sm"
          color="primary"
          variant={playing ? "shadow" : "flat"}
          className="play h-7 w-9 min-w-9"
          aria-keyshortcuts="Space"
          title="播放 / 暂停（空格）"
          aria-label={playing ? "Pause" : "Play"}
          onPress={onTogglePlay}
        >
          {playing ? (
            <Pause className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
          )}
        </Button>

        <Button
          isIconOnly
          size="sm"
          variant="light"
          aria-label="Go to next chord"
          onPress={onNextChord}
          className="h-6 w-6 min-w-6 text-text-2"
        >
          <SkipForward className="h-3.5 w-3.5" />
        </Button>

        <div className="mx-1 h-4 w-px bg-border" />

        <strong
          ref={clockRef}
          className="w-[68px] text-center font-mono text-[12px] font-semibold tabular-nums tracking-tight text-text-1"
        >
          00:00.00
        </strong>

        <div className="mx-0.5 h-4 w-px bg-border" />

        <Button
          size="sm"
          variant="light"
          className="bpm h-6 min-w-0 gap-1 px-2 font-mono text-[11px] tabular-nums text-text-2"
          title="当前位置网格速度；点击修改区间速度"
          onPress={onOpenTempoEditor}
        >
          <TempoReadout project={project} getTime={getCursorTime} />
          <span className="font-sans text-[10px] text-text-3">BPM</span>
        </Button>
      </div>

      {/* Right: Project Dropdown, Speed, Loop, HeroUI Animated Tabs, Inspector */}
      <div
        data-tauri-drag-region
        className="flex flex-1 items-center justify-end gap-1.5"
      >
        <Dropdown>
          <DropdownTrigger>
            <Button
              size="sm"
              variant="light"
              className="h-7 min-w-0 px-2 text-[12px] text-text-2"
              endContent={<ChevronDown className="h-3 w-3 text-text-3" />}
            >
              工程
            </Button>
          </DropdownTrigger>
          <DropdownMenu aria-label="工程菜单">
            <DropdownItem
              key="save"
              shortcut="⌘S"
              startContent={<Save className="h-3.5 w-3.5" />}
              onPress={onSaveProject}
            >
              保存工程
            </DropdownItem>
            <DropdownItem
              key="export"
              startContent={<Download className="h-3.5 w-3.5" />}
              onPress={onExportArchive}
            >
              导出工程
            </DropdownItem>
            <DropdownItem
              key="open"
              startContent={<FolderOpen className="h-3.5 w-3.5" />}
              onPress={onOpenArchive}
            >
              打开工程
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>

        <Select
          compact
          disabled={mode === "video"}
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => onChangeSpeed(Number(e.target.value))}
          className="h-7 w-[66px] font-mono text-[11.5px]"
        >
          {[0.5, 0.75, 1].map((n) => (
            <option key={n} value={n}>
              ×{n.toFixed(n === 1 ? 1 : 2)}
            </option>
          ))}
        </Select>

        <Button
          size="sm"
          variant={loop ? "flat" : "light"}
          color={loop ? "primary" : "default"}
          isDisabled={mode === "video"}
          aria-label="Toggle loop"
          data-active={loop}
          onPress={onToggleLoop}
          className="h-7 min-w-0 px-2 text-[11.5px]"
          startContent={<Repeat className="h-3.5 w-3.5" />}
        >
          Loop
        </Button>

        {/* HeroUI Animated Sliding Pill Mode Switcher — exact h-7 center alignment */}
        <Tabs
          size="sm"
          radius="md"
          color="primary"
          aria-label="工作模式"
          selectedKey={mode}
          onSelectionChange={(k) => onSwitchMode(k as "edit" | "video")}
          className="flex items-center"
          classNames={{
            base: "flex items-center",
            tabList: "h-7 items-center bg-bg-0 border border-border p-0.5 gap-0.5",
            tab: "h-6 px-2.5 text-[12px]",
            panel: "hidden",
          }}
        >
          <Tab
            key="edit"
            title={
              <span className="inline-flex items-center gap-1">
                <Sliders className="h-3 w-3" />
                Edit
              </span>
            }
          />
          <Tab
            key="video"
            title={
              <span className="inline-flex items-center gap-1">
                <Video className="h-3 w-3" />
                Video
              </span>
            }
          />
        </Tabs>

        <Button
          isIconOnly
          size="sm"
          variant={inspector ? "flat" : "light"}
          color={inspector ? "primary" : "default"}
          aria-label="Toggle inspector"
          onPress={onToggleInspector}
          className="h-7 w-7 min-w-7"
          title="显示 / 隐藏右侧面板"
        >
          <PanelRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </header>
  );
}
