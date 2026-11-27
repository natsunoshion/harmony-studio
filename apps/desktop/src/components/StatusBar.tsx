import React from "react";
import {
  CheckCircle2,
  HelpCircle,
  Loader2,
  Redo2,
  Undo2,
  Volume2,
} from "lucide-react";
import type { Snap } from "@harmony/core";
import { ThemePicker } from "../theme";
import { Button, Select } from "./ui";

export function StatusBar({
  snap,
  overlay,
  chordCount,
  saved,
  onChangeSnap,
  onToggleOverlay,
  onUndo,
  onRedo,
  onOpenHelp,
}: {
  snap: Snap;
  overlay: boolean;
  chordCount: number;
  saved: string;
  onChangeSnap: (snap: Snap) => void;
  onToggleOverlay: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenHelp: () => void;
}) {
  return (
    <footer className="statusbar flex h-9 shrink-0 items-center justify-between gap-3 border-t border-border bg-bg-1 px-3.5 text-[13px] text-text-2 select-none">
      <div className="flex items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-text-3">
          <span>吸附</span>
          <Select
            compact
            aria-label="Snap"
            value={snap}
            onChange={(e) => onChangeSnap(e.target.value as Snap)}
            className="h-5.5 text-[11px]"
          >
            {(["Bar", "Beat", "½ Beat", "Off"] as const).map((v) => (
              <option key={v} value={v}>
                {{ Bar: "小节", Beat: "每拍", "½ Beat": "半拍", Off: "自由" }[v]}
              </option>
            ))}
          </Select>
        </label>

        <div className="h-3.5 w-px bg-border" />

        <Button
          variant="ghost"
          size="xs"
          active={overlay}
          onClick={onToggleOverlay}
        >
          <Volume2 className="h-3 w-3" />
          试听叠加 {overlay ? "On" : "Off"}
        </Button>

        <div className="h-3.5 w-px bg-border" />

        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="xs" onClick={onUndo} title="撤销 (⌘Z)">
            <Undo2 className="h-3 w-3" />
            Undo
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={onRedo}
            title="重做 (⌘⇧Z)"
          >
            <Redo2 className="h-3 w-3" />
            Redo
          </Button>
        </div>

        <div className="h-3.5 w-px bg-border" />

        <span className="font-mono text-[11px] text-text-3">
          {chordCount} chords
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        <ThemePicker />

        <div className="h-3.5 w-px bg-border" />

        <span className="save-status inline-flex items-center gap-1 text-[11px] text-text-3">
          {saved === "正在保存…" ? (
            <Loader2 className="h-3 w-3 animate-spin text-amber-400" />
          ) : (
            <CheckCircle2 className="h-3 w-3 text-emerald-500/80" />
          )}
          {saved}
        </span>

        <Button variant="ghost" size="xs" onClick={onOpenHelp}>
          <HelpCircle className="h-3 w-3" />
          快捷键 ?
        </Button>
      </div>
    </footer>
  );
}
