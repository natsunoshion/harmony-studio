import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("detection requires apply; beat dragging saves one reversible change and preserves audio and chords", async ({
  page,
  request,
}) => {
  const seed = JSON.parse(
    await readFile("docs/experiments/standard-harmony/project.json", "utf8"),
  );
  const imported = await (
    await request.post("http://127.0.0.1:8765/projects/import", {
      multipart: {
        file: {
          name: "Beat edit test.wav",
          mimeType: "audio/wav",
          buffer: await readFile(
            "docs/experiments/standard-harmony/audio-30s.wav",
          ),
        },
      },
    })
  ).json();
  const p = {
    ...seed,
    id: imported.id,
    meta: { ...imported.meta, title: "Beat edit test" },
  };
  p.grid.meterRegions = [
    { bar: 1, numerator: 3, denominator: 4 },
    { bar: 5, numerator: 4, denominator: 4 },
  ];
  const url = `http://127.0.0.1:8765/projects/${p.id}`;
  await request.put(url, { data: p });
  const detected = {
    ...seed.grid,
    beats: seed.grid.beats.map((b: number) => b + 0.15),
    downbeats: seed.grid.downbeats.map((b: number) => b + 0.15),
  };
  await page.route("**/analyze", (r) =>
    r.fulfill({ json: { status: "started" } }),
  );
  await page.route("**/events", (r) =>
    r.fulfill({
      contentType: "text/event-stream",
      body: `data: ${JSON.stringify({ status: "complete", progress: 1, partialResult: detected })}\n\n`,
    }),
  );
  await page.goto("/");
  await page.locator(`[data-project-id="${p.id}"]`).click();
  await page.getByRole("button", { name: "重新检测节拍" }).click();
  await expect(
    page.getByRole("button", { name: "应用检测结果" }),
  ).toBeVisible();
  await page.waitForTimeout(700);
  expect((await (await request.get(url)).json()).grid).toEqual(p.grid);
  await page.getByRole("button", { name: "保留当前网格" }).click();
  await page.getByLabel("节拍拖动方式").selectOption("ripple");
  const box = (await page.locator(".canvas-stack").boundingBox())!;
  const index = 4,
    x = box.x + 72 + p.grid.beats[index] * 95,
    y = box.y + 18;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 19, y, { steps: 5 });
  expect((await (await request.get(url)).json()).grid).toEqual(p.grid);
  await page.mouse.up();
  await expect
    .poll(async () => (await (await request.get(url)).json()).grid.beats[index])
    .toBeCloseTo(p.grid.beats[index] + 0.2, 1);
  const moved = await (await request.get(url)).json();
  expect(moved.chords).toEqual(p.chords);
  expect(moved.meta.audioFile).toBe(p.meta.audioFile);
  expect(moved.grid.meterRegions).toEqual(p.grid.meterRegions);
  expect(moved.gridHistory).toHaveLength(1);
  for (let i = 0; i < p.grid.beats.length; i++)
    expect(moved.grid.beats[i]).toBeCloseTo(
      p.grid.beats[i] +
        (i >= index ? moved.grid.beats[index] - p.grid.beats[index] : 0),
      5,
    );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await (await request.get(url)).json()).grid.beats[index])
    .toBe(p.grid.beats[index]);
  await page.getByRole("button", { name: "重新检测节拍" }).click();
  await page.getByRole("button", { name: "应用检测结果" }).click();
  await expect
    .poll(async () => (await (await request.get(url)).json()).grid.beats[0])
    .toBe(detected.beats[0]);
  expect((await (await request.get(url)).json()).grid.meterRegions).toEqual(
    p.grid.meterRegions,
  );
  await page.reload();
  await page.locator(`[data-project-id="${p.id}"]`).click();
  await page.locator(".meter-editor > summary").click();
  await page.locator(".grid-history summary").click();
  await page.locator(".grid-history button").first().click();
  await expect
    .poll(async () => (await (await request.get(url)).json()).grid.beats[0])
    .toBe(p.grid.beats[0]);
});
