import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
test("standard layout imports a score, persists commentary and keeps paper transparent", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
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
          name: "Standard layout test.wav",
          mimeType: "audio/wav",
          buffer: await readFile(
            resolve("docs/experiments/standard-harmony/audio-30s.wav"),
          ),
        },
      },
    })
  ).json();
  const project = {
    ...seed,
    id: imported.id,
    meta: { ...imported.meta, title: "Standard layout test" },
    videoSettings: { ...seed.videoSettings, scoreSheets: [], scoreCues: [] },
    annotations: [],
  };
  await request.put(`http://127.0.0.1:8765/projects/${project.id}`, {
    data: project,
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.locator(`[data-project-id="${project.id}"]`).click();
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await expect(page.getByLabel("视频布局")).toHaveValue("standard");
  await page.getByRole("tab", { name: "封面与出处" }).click();
  await page
    .getByLabel("导入乐谱")
    .setInputFiles("/Users/lollikit/Downloads/銀世界.pdf");
  await expect(page.locator("[data-score-cue]")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator("[data-piano-style=photo]")).toHaveCount(0);
  await page.getByRole("tab", { name: "和声解释", exact: true }).click();
  await page
    .getByLabel("和声解释", { exact: true })
    .fill("主和弦的色彩与旋律相呼应。");
  await expect(page.locator(".standard-commentary-feed")).toContainText(
    "主和弦的色彩与旋律相呼应。",
  );
  await expect
    .poll(async () => {
      const p = await (
        await request.get(`http://127.0.0.1:8765/projects/${project.id}`)
      ).json();
      return p.annotations[0]?.text;
    })
    .toBe("主和弦的色彩与旋律相呼应。");
  const stored = await (
    await request.get(`http://127.0.0.1:8765/projects/${project.id}`)
  ).json();
  expect(stored.videoSettings.scoreSheets).toHaveLength(4);
  expect(stored.videoSettings.scoreCues).toHaveLength(22);
  await page.getByRole("tab", { name: "封面与出处" }).click();
  await page.getByLabel("小琴键", { exact: true }).check();
  await expect(page.locator("[data-piano-style=photo]")).toBeVisible();
  await page.getByLabel("小琴键", { exact: true }).uncheck();
  await page.screenshot({
    path: resolve("docs/experiments/standard-harmony/editor.png"),
  });
  expect(errors).toEqual([]);
});
