import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const api = process.env.HARMONY_TEST_API ?? "http://127.0.0.1:8765";
test("manual edits survive exporting and reopening a portable project", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120000);
  if (api !== "http://127.0.0.1:8765")
    await page.route("http://127.0.0.1:8765/**", (route) =>
      route.continue({
        url: route.request().url().replace("http://127.0.0.1:8765", api),
      }),
    );
  const seed = JSON.parse(
    await readFile(
      resolve("docs/experiments/standard-harmony/project.json"),
      "utf8",
    ),
  );
  const imported = await (
    await request.post(api + "/projects/import", {
      multipart: {
        file: {
          name: "Archive roundtrip test.wav",
          mimeType: "audio/wav",
          buffer: await readFile(
            resolve("docs/experiments/standard-harmony/audio-30s.wav"),
          ),
        },
      },
    })
  ).json();
  const title = "Archive roundtrip test " + imported.id;
  const project = {
    ...seed,
    id: imported.id,
    meta: { ...imported.meta, title },
    annotations: [],
  };
  await request.put(`${api}/projects/${project.id}`, { data: project });
  await page.goto("/");
  await page.locator(`[data-project-id="${project.id}"]`).click();
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.getByRole("tab", { name: "封面与出处" }).click();
  await page.getByLabel("曲目出处", { exact: true }).fill("测试游戏 — OST");
  project.videoSettings.sourceLabel = "测试游戏 — OST";
  await page.getByRole("tab", { name: "和声解释", exact: true }).click();
  await page
    .getByLabel("和声解释", { exact: true })
    .fill("测试保存：转调后的主和弦。");
  await expect(page.getByLabel("未保存", { exact: true })).toBeVisible();
  await page.keyboard.press("Meta+s");
  await expect(page.getByLabel("未保存", { exact: true })).toHaveCount(0);
  await page.locator(".project-menu summary").click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出工程", exact: true }).click();
  const download = await downloading;
  const archive = testInfo.outputPath("roundtrip.harmony");
  await download.saveAs(archive);
  await page.getByLabel("打开工程文件", { exact: true }).setInputFiles(archive);
  await expect(
    page.getByRole("button", { name: "Video", exact: true }),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await (await request.get(api + "/projects")).json()).filter(
          (p: any) => p.meta.title === title,
        ).length,
    )
    .toBe(2);
  const projects = await (await request.get(api + "/projects")).json();
  const restored = projects.find(
    (p: any) => p.meta.title === title && p.id !== project.id,
  );
  expect(restored.annotations[0].text).toBe("测试保存：转调后的主和弦。");
  expect(restored.chords).toEqual(project.chords);
  expect(restored.videoSettings).toEqual(project.videoSettings);
  expect(restored.keyRegions).toEqual(project.keyRegions);
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.getByRole("tab", { name: "和声解释", exact: true }).click();
  await expect(page.getByLabel("和声解释", { exact: true })).toHaveValue(
    "测试保存：转调后的主和弦。",
  );
  await page.locator(".project-menu summary").click();
  await page.screenshot({ path: testInfo.outputPath("project-menu.png") });
});
