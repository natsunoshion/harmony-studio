import { describe, it, expect } from "vitest";
import { demoProject } from "./demo";
import { frameState, chordFrame, voiceLeading } from "./timing";
import { energyAt } from "@harmony/core";
describe("frame-accurate harmony", () => {
  it.each([30, 60])(
    "quantizes boundaries at %i fps with a one-frame lead",
    (fps) => {
      const p = structuredClone(demoProject);
      p.videoSettings.visualOffsetFrames = -1;
      expect(frameState(p, chordFrame(4, fps, -1) - 1, fps).chord?.symbol).toBe(
        "Am7",
      );
      expect(frameState(p, chordFrame(4, fps, -1), fps).chord?.symbol).toBe(
        "D7",
      );
      expect(frameState(p, chordFrame(6, fps, -1), fps).chord?.symbol).toBe(
        "G",
      );
    },
  );
  it("does not anticipate by seconds instead of frames", () => {
    expect(chordFrame(2, 60, -1)).toBe(119);
    expect(chordFrame(2, 30, -1)).toBe(59);
  });
  it("shows no harmony in gaps", () => {
    const p = structuredClone(demoProject);
    p.chords = p.chords.filter((c) => c.start !== 4);
    expect(frameState(p, 300, 60).analysis.func).toBe("none");
  });
  it("keeps common tones and minimizes total voice movement", () => {
    const pairs = voiceLeading([48, 52, 55], [48, 53, 57]);
    expect(pairs).toEqual([
      [48, 48],
      [52, 53],
      [55, 57],
    ]);
    expect(voiceLeading([48, 52, 55, 59], [48, 53, 57]).length).toBe(3);
  });
  it("samples energy deterministically and tolerates missing caches", () => {
    expect(energyAt(null, 2)).toEqual({ low: 0, full: 0 });
    expect(energyAt({ fps: 60, low: [0, 1], full: [1, 0] }, 1 / 120)).toEqual({
      low: 0.5,
      full: 0.5,
    });
  });
});
