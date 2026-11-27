import { expect, it } from "vitest";
import { scoreViewport, type Project } from "./index";
it("holds the brace at the same x and at vertical center despite asymmetric crop bounds", () => {
  const settings = {
    scoreSheets: [{ id: "page", aspect: 0.7 }],
    scoreCues: [
      {
        id: "a",
        sheetId: "page",
        left: 3,
        right: 95,
        top: 10,
        bottom: 25,
        anchorX: 5,
        anchorY: 20,
      },
      {
        id: "b",
        sheetId: "page",
        left: 4,
        right: 96,
        top: 40,
        bottom: 61,
        anchorX: 6,
        anchorY: 48,
      },
    ],
  } as Project["videoSettings"];
  const views = settings.scoreCues.map((c) => scoreViewport(settings, c));
  expect(views[0].height).toBe(views[1].height);
  expect(views[0].width).toBe(views[1].width);
  const positions = views.map((v, i) => ({
    x: (settings.scoreCues[i].anchorX! - v.x) / v.width,
    y: (settings.scoreCues[i].anchorY! / 0.7 - v.y) / v.height,
  }));
  expect(positions[0].x).toBeCloseTo(positions[1].x, 10);
  for (const pos of positions) expect(pos.y).toBeCloseTo(0.5, 10);
  for (let i = 0; i < views.length; i++) {
    const c = settings.scoreCues[i],
      v = views[i];
    expect(v.y).toBeLessThanOrEqual(c.top / 0.7);
    expect(v.y + v.height + 1e-8).toBeGreaterThanOrEqual(c.bottom / 0.7);
  }
});
