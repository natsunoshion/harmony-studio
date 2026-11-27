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
    for (let i = 0; i < placed.length; i++) {
      expect(placed[i].x).toBeGreaterThanOrEqual(0);
      expect(placed[i].x + placed[i].width).toBeLessThanOrEqual(1200 + 0.001);
      if (i) expect(placed[i].x).toBeGreaterThanOrEqual(placed[i - 1].x + placed[i - 1].width);
    }
    expect(placed[0].x).toBe(0);
  });
});
