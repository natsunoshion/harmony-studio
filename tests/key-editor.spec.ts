import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("key changes are visible, scoped, saved and undoable", async ({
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
          name: "Key editor test.wav",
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
    meta: { ...imported.meta, title: "Key editor test" },
    keyRegions: [{ id: "original", start: 0, tonic: "C", mode: "minor" }],
    chords: [
      { id: "chord", start: 0, end: 25, symbol: "Dbm9/Ab", source: "auto" },
    ],
  };
  const url = `http://127.0.0.1:8765/projects/${p.id}`;
  await request.put(url, { data: p });
  await page.goto("/");
  await page.locator(`[data-project-id="${p.id}"]`).click();
  await page.locator(".chord-list tbody tr").first().click();
  const back = await page
    .getByRole("button", { name: "← 项目库", exact: true })
    .boundingBox();
  expect(back!.x).toBeLessThan(30);
  await page.locator(".tonality-editor summary").click();
  await page.getByLabel("转调开始秒数").fill("10");
  await page.getByLabel("Key tonic").selectOption("C#");
  await page.getByLabel("Key mode").selectOption("minor");
  await page.getByRole("button", { name: "应用调性", exact: true }).click();
  await expect(page.locator(".tonality-editor .key-region-list")).toContainText(
    "C# 小调",
  );
  await expect
    .poll(async () => (await (await request.get(url)).json()).keyRegions.length)
    .toBe(2);
  let saved = await (await request.get(url)).json();
  expect(saved.chords.map((c: any) => [c.start, c.end, c.symbol])).toEqual([
    [0, 10, "Dbm9/Ab"],
    [10, 25, "C#m9/G#"],
  ]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.locator(".tonality-editor .key-region-list > div"),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(
    page.locator(".tonality-editor .key-region-list > div"),
  ).toHaveCount(2);
  await page.reload();
  await page.locator(`[data-project-id="${p.id}"]`).click();
  await page.locator(".tonality-editor summary").click();
  await expect(page.locator(".tonality-editor .key-region-list")).toContainText(
    "C# 小调",
  );
  await page.locator(".meter-editor > summary").click();
  await page.getByLabel("变拍开始小节").fill("3");
  await page.getByLabel("每小节拍数").fill("4");
  await page.getByRole("button", { name: "应用拍号", exact: true }).click();
  await expect(page.locator(".meter-editor")).toContainText("第 3 小节 · 4/4");
  await expect
    .poll(
      async () =>
        (await (await request.get(url)).json()).grid.meterRegions?.length,
    )
    .toBe(2);
  const changed = await (await request.get(url)).json();
  expect(changed.grid.beats).toEqual(seed.grid.beats);
  expect(changed.grid.downbeats[3]).toBe(
    seed.grid.beats[seed.grid.beats.indexOf(seed.grid.downbeats[2]) + 4],
  );
  await page
    .getByRole("button", { name: "第 3 小节 · 4/4", exact: true })
    .click();
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await expect(page.locator(".standard-header")).toContainText("4/4");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.locator(".meter-editor .key-region-list > div"),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(
    page.locator(".meter-editor .key-region-list > div"),
  ).toHaveCount(2);
  const beforeTempo = await (await request.get(url)).json();
  await page.locator(".tempo-editor > summary").click();
  await page.getByLabel("速度开始小节").fill("3");
  await page.getByLabel("速度结束小节").fill("4");
  await page.getByLabel("区间 BPM", { exact: true }).fill("120");
  await page.getByRole("button", { name: "应用区间速度", exact: true }).click();
  const beatIndex = changed.grid.beats.indexOf(changed.grid.downbeats[2]);
  await expect
    .poll(async () => {
      const p = await (await request.get(url)).json();
      return p.grid.beats[beatIndex + 1] - p.grid.beats[beatIndex];
    })
    .toBeCloseTo(0.5, 8);
  const afterTempo = await (await request.get(url)).json();
  expect(afterTempo.chords).toEqual(beforeTempo.chords);
  expect(afterTempo.grid.downbeats[2]).toBe(changed.grid.downbeats[2]);
  await page.reload();
  await page.locator(`[data-project-id="${p.id}"]`).click();
  expect((await (await request.get(url)).json()).grid.beats).toEqual(
    afterTempo.grid.beats,
  );
});
