import { describe, expect, it } from "vitest";
import { placeNotes, rowIndexAt } from "./board-layout";

const note = (id: string, anchor: number, text: string) => ({
  id,
  text,
  anchor,
  start: anchor,
  end: anchor + 1,
  color: "#fff",
});

describe("board layout", () => {
  it("finds the row containing a time", () => {
    const rows = [
      { start: 0, end: 5 },
      { start: 5, end: 9 },
      { start: 9, end: 12 },
    ];
    expect(rowIndexAt(rows, 0)).toBe(0);
    expect(rowIndexAt(rows, 5)).toBe(1);
    expect(rowIndexAt(rows, 11.9)).toBe(2);
  });

  it("keeps notes inside the row without overlapping", () => {
    const toX = (t: number) => t * 100;
    const placed = placeNotes(
      [
        note("a", 0, "很长的一段和声解释文字，用来测试换行与宽度分配是否合理"),
        note("b", 1, "紧挨着的第二条"),
        note("c", 11.5, "靠近行尾的解说也不能超出边界"),
      ],
      1200,
      toX,
      24,
    );
    for (const lane of [0, 1]) {
      const inLane = placed.filter((n) => n.lane === lane);
      for (let i = 0; i < inLane.length; i++) {
        expect(inLane[i].x).toBeGreaterThanOrEqual(0);
        expect(inLane[i].x + inLane[i].width).toBeLessThanOrEqual(1200 + 0.001);
        if (i) expect(inLane[i].x).toBeGreaterThanOrEqual(inLane[i - 1].x + inLane[i - 1].width);
      }
    }
    expect(placed[0].x).toBe(0);
  });

  it("lifts a crowded note to the upper lane instead of squeezing it", () => {
    const toX = (t: number) => t * 100;
    const long = "很长的一段和声解释文字，用来测试换行与宽度分配是否合理";
    const placed = placeNotes([note("a", 0, long), note("b", 2, "紧挨着的第二条")], 1200, toX, 24);
    const [a, b] = placed;
    expect(a.lane).toBe(1);
    expect(a.width).toBeGreaterThan(600);
    expect(b.lane).toBe(0);
    expect(b.x).toBe(200);
    for (const low of placed.filter((n) => n.lane === 0))
      for (const up of placed.filter((n) => n.lane === 1))
        expect(up.ax < low.x || up.ax > low.x + low.width).toBe(true);
  });
});
