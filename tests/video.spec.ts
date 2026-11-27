import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { demoProject } from "../packages/video/src/demo";
const API = "http://127.0.0.1:8765";
test("shared video preview, missing energy, seek, settings and export", async ({
  page,
  request,
}, info) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const audio = await readFile(resolve(".cache/fixtures/Harmony Study.wav"));
  const imported = await (
    await request.post(API + "/projects/import", {
      multipart: {
        file: {
          name: "Video Acceptance.wav",
          mimeType: "audio/wav",
          buffer: audio,
        },
      },
    })
  ).json();
  const project = {
    ...demoProject,
    id: imported.id,
    meta: { ...imported.meta, title: "和声练习", artist: "Harmony Studio" },
    videoSettings: { ...demoProject.videoSettings, previewQuality: "draft" },
  };
  expect(
    (
      await request.put(API + "/projects/" + project.id, { data: project })
    ).ok(),
  ).toBeTruthy();
  await page.goto("/");
  await page.locator(`[data-project-id="${project.id}"]`).click();
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await expect(page.getByText("未生成能量数据 · 呼吸动效已关闭")).toBeVisible();
  await expect(page.locator("[data-active-chord]")).toHaveAttribute(
    "data-active-chord",
    "C",
  );
  await page.getByRole("button", { name: "定位 D7 4 秒", exact: true }).click();
  await expect(page.locator("[data-active-chord]")).toHaveAttribute(
    "data-active-chord",
    "D7",
  );
  await page.getByLabel("预览质量").selectOption("full");
  await page.getByLabel("琴键样式").selectOption("photo");
  await expect(page.locator('[data-piano-style="photo"]')).toBeVisible();
  await expect(page.locator('[data-keylight-ready="true"]')).toBeVisible();
  await page.getByRole("button", { name: "生成呼吸动效" }).click();
  await expect(page.getByText("能量数据就绪")).toBeVisible();
  await page.getByRole("button", { name: "Go to beginning" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".transport .mono")).not.toHaveText("00:00.00");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "定位 D7 4 秒", exact: true }).click();
  await page.screenshot({
    path: `docs/acceptance/m2a/editor-video-${info.project.name}.png`,
    animations: "disabled",
  });
  await page.getByLabel("界面主题").selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({
    path: `docs/acceptance/m2a/editor-video-light-${info.project.name}.png`,
    animations: "disabled",
  });
  await page.getByLabel("只导出片段").check();
  await page.getByLabel("导出起点").fill("4");
  await page.getByLabel("导出终点").fill("5");
  await page.getByRole("button", { name: "导出 MP4", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "在 Finder 中显示" }),
  ).toBeVisible({ timeout: 150000 });
  const fileURL = await page
    .getByRole("link", { name: "下载视频" })
    .getAttribute("href");
  expect((await request.get(fileURL!)).status()).toBe(200);
  await page.getByLabel("琴键样式").selectOption("classic");
  await expect(page.locator('[data-piano-style="photo"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Chord input")).toBeVisible();
  expect(errors).toEqual([]);
});
