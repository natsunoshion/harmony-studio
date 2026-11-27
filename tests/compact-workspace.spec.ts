import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
test("light workspace and live score editing", async ({ page, request }) => {
  const seed = JSON.parse(
    await readFile(
      resolve("docs/experiments/standard-harmony/project.json"),
      "utf8",
    ),
  );
  const imported = await (
    await request.post("http://127.0.0.1:8765/projects/import", {
      multipart: {
        file: {
          name: "Compact workspace test.wav",
          mimeType: "audio/wav",
          buffer: await readFile(
            resolve("docs/experiments/standard-harmony/audio-30s.wav"),
          ),
        },
      },
    })
  ).json();
  const p = {
    ...seed,
    id: imported.id,
    meta: { ...imported.meta, title: "Compact workspace test" },
  };
  await request.put(`http://127.0.0.1:8765/projects/${p.id}`, { data: p });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator(`[data-project-id="${p.id}"]`).click();
  await page.locator(".chord-list tbody tr").nth(2).click();
  await expect(page.getByLabel("Chord input")).toHaveValue(p.chords[2].symbol);
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.getByLabel("谱段2开始", { exact: true }).fill("0.3");
  await expect(page.locator("[data-score-cue]")).toHaveAttribute(
    "data-score-cue",
    p.videoSettings.scoreCues[1].id,
  );
  await page.getByRole("button", { name: "第 1 行", exact: true }).click();
  await expect(page.locator("[data-score-cue]")).toHaveAttribute(
    "data-score-cue",
    p.videoSettings.scoreCues[0].id,
  );
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator("[data-score-cue]")).toHaveAttribute(
    "data-score-cue",
    p.videoSettings.scoreCues[1].id,
  );
  await expect(page.locator(".cue-table tr[data-selected=true]")).toContainText(
    "第 2 行",
  );
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page
    .getByRole("button", { name: "＋ 在播放位置新增", exact: true })
    .click();
  await expect(page.locator(".cue-table tbody tr")).toHaveCount(23);
  await expect
    .poll(
      async () =>
        (
          await (
            await request.get(`http://127.0.0.1:8765/projects/${p.id}`)
          ).json()
        ).videoSettings.scoreCues.length,
    )
    .toBe(23);
  await page.setViewportSize({ width: 1100, height: 760 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
