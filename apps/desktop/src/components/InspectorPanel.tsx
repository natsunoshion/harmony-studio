import React from "react";
import { Button, Card, CardBody, Chip, Kbd, Switch } from "@heroui/react";
import { Volume2 } from "lucide-react";
import { Chord } from "tonal";
import {
  barBeatLabel,
  chordQuality,
  cardSymbolLines,
  wrapsCardSymbol,
  functionColors,
  functionNames,
  hasAddedTone,
  toggleAddedTone,
  toggleChordQuality,
  type ChordEvent,
  type HarmonicAnalysis,
  type Project,
} from "@harmony/core";
import { ChordSymbol, PianoKeys, RomanNumeral } from "@harmony/ui";
import { MeterEditor } from "../MeterEditor";
import { TempoEditor } from "../TempoEditor";
import { KeyEditor } from "../KeyEditor";
import { Input, PanelLabel, Select } from "./ui";

const roots = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const spelledRoots = [
  "Cb",
  "C",
  "C#",
  "Db",
  "D",
  "D#",
  "Eb",
  "E",
  "E#",
  "Fb",
  "F",
  "F#",
  "Gb",
  "G",
  "G#",
  "Ab",
  "A",
  "A#",
  "Bb",
  "B",
  "B#",
];

const qualities = [
  "",
  "m",
  "7",
  "maj7",
  "m7",
  "dim",
  "m7b5",
  "dim7",
  "aug",
  "sus2",
  "sus4",
];

const extensions = ["9", "11", "13", "b9", "#9", "#11", "b13"];

export function InspectorPanel({
  project,
  active,
  harmony,
  selectedCount,
  cursorTime,
  sectionLabel,
  draft,
  inputError,
  inputRef,
  triangle,
  inversion,
  shortcuts,
  onSeek,
  onDraftChange,
  onInputFocus,
  onCommit,
  onCancelDraft,
  onUpdateSymbol,
  onAudition,
  onToggleOverride,
  onWrapCardSymbol,
  onChangeOverrideRoman,
  onChangeOverrideFunc,
  onChangeInversion,
  onChangeTriangle,
}: {
  project: Project;
  active: ChordEvent | undefined;
  harmony: HarmonicAnalysis | null;
  selectedCount: number;
  cursorTime: number;
  sectionLabel: string | undefined;
  draft: string | null;
  inputError: string;
  inputRef: React.RefObject<HTMLInputElement>;
  triangle: boolean;
  inversion: "figured" | "slash";
  shortcuts: string[][];
  onSeek: (t: number) => void;
  onDraftChange: (v: string) => void;
  onInputFocus: () => void;
  onCommit: (advance: boolean) => void;
  onCancelDraft: () => void;
  onUpdateSymbol: (symbol: string) => void;
  onAudition: (noteOrChord: string) => void;
  onWrapCardSymbol: (checked: boolean) => void;
  onToggleOverride: (checked: boolean) => void;
  onChangeOverrideRoman: (roman: string) => void;
  onChangeOverrideFunc: (func: HarmonicAnalysis["func"]) => void;
  onChangeInversion: (inv: "figured" | "slash") => void;
  onChangeTriangle: (tri: boolean) => void;
}) {
  const parsed = active ? Chord.tokenize(active.symbol) : ["C", ""];
  const parts = active?.symbol.split("/") ?? ["C"];
  const suffix = parts[0].replace(/^[A-G][b#]?/, "");

  return (
    <aside className="inspector flex h-full w-full flex-col overflow-hidden bg-bg-1 text-text-1">
      {/* Inspector Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3.5">
        <span className="font-serif text-[14px] font-semibold tracking-tight text-text-1">
          和弦详情
        </span>
        <Chip size="sm" variant="flat" color={active ? "primary" : "default"} className="h-5 font-mono text-[10.5px]">
          {selectedCount > 1
            ? `${selectedCount} selected`
            : active
              ? "CHORD"
              : "PROJECT"}
        </Chip>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {/* Project Grid / Key Accordions */}
        <div className="space-y-1.5">
          <MeterEditor time={active?.start ?? cursorTime} onSeek={onSeek} />
          <TempoEditor />
          <KeyEditor time={active?.start ?? cursorTime} onSeek={onSeek} />
        </div>

        {/* HeroUI Chord Hero Card */}
        {active && harmony ? (
          <Card
            shadow="sm"
            className="relative overflow-hidden border border-border-strong/70"
            style={{
              background: `radial-gradient(ellipse at 50% 0%, ${functionColors[harmony.func]}30 0%, var(--bg-0) 78%)`,
            }}
          >
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px]"
              style={{
                background: `linear-gradient(90deg, transparent, ${functionColors[harmony.func]}, transparent)`,
              }}
            />
            <CardBody className="items-center gap-2 py-4 text-center">
              <div className="flex justify-center text-text-1 drop-shadow-sm">
                <ChordSymbol
                  symbol={active.symbol}
                  size="xl"
                  triangle={triangle}
                />
              </div>
              <div
                className="inline-flex items-center gap-2"
                style={{ color: functionColors[harmony.func] }}
              >
                <RomanNumeral value={harmony.roman} />
                <Chip
                  size="sm"
                  variant="flat"
                  className="h-5 text-[10.5px] font-semibold"
                  style={{
                    color: functionColors[harmony.func],
                    background: `${functionColors[harmony.func]}22`,
                  }}
                >
                  {functionNames[harmony.func]}
                </Chip>
              </div>
            </CardBody>
          </Card>
        ) : (
          <Card shadow="none" className="border border-border bg-bg-0/50">
            <CardBody className="gap-1.5 p-3.5">
              <h3 className="font-serif text-[14px] font-semibold text-text-1">
                和弦与调性
              </h3>
              <p className="text-[12.5px] leading-relaxed text-text-2">
                选择一个和弦开始编辑，或在当前位置直接键入和弦名称。
              </p>
            </CardBody>
          </Card>
        )}

        {/* Chord Input */}
        <div className="space-y-1.5">
          <PanelLabel right="↵ 确认 · Tab 下一格">和弦输入</PanelLabel>
          <Input
            ref={inputRef}
            aria-label="Chord input"
            invalid={!!inputError}
            list="chord-suggestions"
            value={draft ?? active?.symbol ?? ""}
            placeholder="Am7, D7, G/B…"
            className="h-8 font-mono text-[13px]"
            onFocus={onInputFocus}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                onCommit(e.key === "Tab");
              }
              if (e.key === "Escape") {
                onCancelDraft();
                inputRef.current?.blur();
              }
            }}
          />
          <datalist id="chord-suggestions">
            {roots.flatMap((r) =>
              ["", "m", "7", "maj7", "m7", "dim", "sus4"].map((q) => (
                <option key={r + q} value={r + q} />
              )),
            )}
          </datalist>
          {inputError && (
            <p className="text-[11px] text-red-400">{inputError}</p>
          )}
        </div>

        {/* Chord Editing Matrix */}
        {active && harmony ? (
          <>
            <div className="space-y-1.5">
              <PanelLabel>根音</PanelLabel>
              <div className="grid grid-cols-6 gap-1">
                {roots.map((r) => {
                  const isActive = parsed[0] === r;
                  return (
                    <Button
                      key={r}
                      size="sm"
                      radius="md"
                      variant={isActive ? "shadow" : "flat"}
                      color={isActive ? "primary" : "default"}
                      data-active={isActive}
                      onPress={() =>
                        onUpdateSymbol(
                          r + suffix + (parts[1] ? "/" + parts[1] : ""),
                        )
                      }
                      className="h-7 min-w-0 px-0 text-[11.5px] font-medium"
                    >
                      {r.replaceAll("b", "♭").replaceAll("#", "♯")}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <PanelLabel>性质</PanelLabel>
              <div className="grid grid-cols-4 gap-1">
                {qualities.map((q) => {
                  const isActive = chordQuality(active.symbol) === q;
                  return (
                    <Button
                      key={q}
                      size="sm"
                      radius="md"
                      variant={isActive ? "shadow" : "flat"}
                      color={isActive ? "primary" : "default"}
                      data-active={isActive}
                      onPress={() =>
                        onUpdateSymbol(toggleChordQuality(active.symbol, q))
                      }
                      className="h-7 min-w-0 px-0 text-[11px] font-medium"
                    >
                      {q === "" ? "maj" : q === "m7b5" ? "ø7" : q}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <PanelLabel>添加音</PanelLabel>
              <div className="flex flex-wrap gap-1">
                {extensions.map((ext) => {
                  const isActive = hasAddedTone(active.symbol, ext);
                  return (
                    <Button
                      key={ext}
                      size="sm"
                      radius="md"
                      variant={isActive ? "solid" : "flat"}
                      color={isActive ? "primary" : "default"}
                      data-active={isActive}
                      onPress={() =>
                        onUpdateSymbol(toggleAddedTone(active.symbol, ext))
                      }
                      className="h-6 min-w-[34px] px-2 font-mono text-[11px]"
                    >
                      {ext.replace("b", "♭").replace("#", "♯")}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-text-2">低音</span>
                <Select
                  compact
                  aria-label="Bass"
                  value={parts[1] ?? ""}
                  onChange={(e) =>
                    onUpdateSymbol(
                      parts[0] + (e.target.value ? "/" + e.target.value : ""),
                    )
                  }
                  wrapperClassName="w-full"
                >
                  <option value="">同根音</option>
                  {spelledRoots.map((r) => (
                    <option key={r} value={r}>
                      {r.replaceAll("b", "♭").replaceAll("#", "♯")}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-text-2">
                  根音拼写
                </span>
                <Select
                  compact
                  aria-label="根音拼写"
                  value={parsed[0]}
                  onChange={(e) =>
                    onUpdateSymbol(
                      e.target.value +
                        suffix +
                        (parts[1] ? "/" + parts[1] : ""),
                    )
                  }
                  wrapperClassName="w-full"
                >
                  {[...new Set([...spelledRoots, parsed[0]])].map((r) => (
                    <option key={r} value={r}>
                      {r.replaceAll("b", "♭").replaceAll("#", "♯")}
                    </option>
                  ))}
                </Select>
              </label>
            </div>

            {/* Mini Piano & Audition */}
            <Card shadow="none" className="border border-border bg-bg-0/50">
              <CardBody className="gap-2 p-2">
                <PianoKeys
                  notes={harmony.notes}
                  color={functionColors[harmony.func]}
                  bass={parts[1] ?? parsed[0]}
                  onPlay={onAudition}
                />
                <Button
                  size="sm"
                  variant="flat"
                  color="primary"
                  className="h-7 w-full justify-between"
                  onPress={() => onAudition(active.symbol)}
                >
                  <span className="inline-flex items-center gap-1.5 text-[12px]">
                    <Volume2 className="h-3.5 w-3.5" />
                    试听和弦
                  </span>
                  <Kbd className="text-[10px]">A</Kbd>
                </Button>
              </CardBody>
            </Card>

            {/* Analysis Block */}
            <Card shadow="none" className="border border-border bg-bg-0/40">
              <CardBody className="gap-2 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-text-2">
                    和声分析
                  </span>
                  <Switch
                    size="sm"
                    isSelected={!!active.analysisOverride}
                    onValueChange={onToggleOverride}
                  >
                    <span className="text-[11px] text-text-2">手动覆盖</span>
                  </Switch>
                </div>

                {cardSymbolLines(active.symbol) && (
                  <Switch size="sm" isSelected={wrapsCardSymbol(project.id, active)} onValueChange={onWrapCardSymbol}>
                    和弦卡片换行
                  </Switch>
                )}

                {active.analysisOverride ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <Input
                      compact
                      aria-label="Roman override"
                      value={harmony.roman}
                      onChange={(e) => onChangeOverrideRoman(e.target.value)}
                    />
                    <Select
                      compact
                      value={harmony.func}
                      onChange={(e) =>
                        onChangeOverrideFunc(
                          e.target.value as HarmonicAnalysis["func"],
                        )
                      }
                      wrapperClassName="w-full"
                    >
                      {Object.keys(functionNames).map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </Select>
                  </div>
                ) : (
                  <p className="text-[11.5px] text-text-1">
                    {harmony.notes
                      .map((n) => n.replace("b", "♭").replace("#", "♯"))
                      .join(" · ")}
                    <span className="ml-1.5 text-[10.5px] text-text-3">
                      自动推导
                    </span>
                  </p>
                )}

                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border/60 pt-2 text-[11px]">
                  <dt className="text-text-3">时间</dt>
                  <dd className="text-right font-mono text-text-2">
                    {barBeatLabel(project, active.start)} —{" "}
                    {barBeatLabel(project, active.end)}
                  </dd>
                  <dt className="text-text-3">来源</dt>
                  <dd className="text-right text-text-2">
                    {active.source === "manual"
                      ? "手动"
                      : active.confidence === undefined
                        ? "自动识别"
                        : `自动 ${Math.round(active.confidence * 100)}%`}
                  </dd>
                </dl>
              </CardBody>
            </Card>
          </>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[11px] text-text-3">
              {sectionLabel ?? "尚未创建段落"} · 在 Section 轨道拖动创建
            </p>
            <Card shadow="none" className="border border-border bg-bg-0/40">
              <CardBody className="gap-1.5 p-2.5">
                {shortcuts.slice(0, 7).map(([k, d]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <Kbd className="text-[10px]">{k}</Kbd>
                    <span className="truncate text-text-2">{d}</span>
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>
        )}

        {/* Notation Settings */}
        <div className="space-y-2.5 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2 text-[11.5px] text-text-2">
            <span>转位记法</span>
            <Select
              compact
              value={inversion}
              onChange={(e) =>
                onChangeInversion(e.target.value as "figured" | "slash")
              }
            >
              <option value="figured">Figured bass</option>
              <option value="slash">Slash bass</option>
            </Select>
          </div>
          <div className="flex items-center justify-between text-[11.5px] text-text-2">
            <span>maj7 显示为 △7</span>
            <Switch
              size="sm"
              isSelected={triangle}
              onValueChange={onChangeTriangle}
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
