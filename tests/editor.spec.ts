import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs/promises";
const API = "http://127.0.0.1:8765";
test("keyboard chorus, autosave, undo, roll edit, playback and library", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const audio = await fs.readFile(
    path.resolve(".cache/fixtures/Harmony Study.wav"),
  );
  const response = await request.post(API + "/projects/import", {
    multipart: {
      file: { name: "Harmony Study.wav", mimeType: "audio/wav", buffer: audio },
    },
  });
  expect(response.ok()).toBeTruthy();
  const project = await response.json();
  await page.goto("/");
  await page.locator(`[data-project-id="${project.id}"]`).click();
  await expect(page.getByLabel("Chord input")).toBeVisible();
  // Focus the timeline once, then enter a sixteen-bar chorus entirely by keyboard.
  await page.locator(".canvas-stack").click({ position: { x: 73, y: 90 } });
  const started = Date.now();
  for (let i = 0; i < 4; i++) {
    for (const n of ["1", "6", "4", "5"]) {
      await page.keyboard.press(n);
      await page.keyboard.press("Tab");
    }
  }
  await expect(page.getByText("16 chords", { exact: true })).toBeVisible();
  expect(Date.now() - started).toBeLessThan(300000);
  await page.keyboard.press("Meta+z");
  await expect(page.getByText("15 chords", { exact: true })).toBeVisible();
  await page.keyboard.press("Meta+Shift+z");
  await expect(page.getByText("16 chords", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Go to beginning" }).click();
  await page.locator(".canvas-stack").click({ position: { x: 80, y: 165 } });
  await page.keyboard.press("Enter");
  await page.getByLabel("Chord input").fill("D7");
  await page.keyboard.press("Enter");
  await expect(page.locator(".function-tag")).toHaveText("Secondary dominant");
  await expect
    .poll(async () => {
      const list = await (await request.get(API + "/projects")).json();
      return list.find((p: any) => p.id === project.id)?.chords[0]?.symbol;
    })
    .toBe("D7");
  await page.getByLabel("Chord input").fill("invalid");
  await page.keyboard.press("Enter");
  await expect(page.locator(".error-text")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Snap", { exact: true }).selectOption("Beat");
  await page.locator(".canvas-stack").click({ position: { x: 80, y: 165 } });
  const rect = await page.locator(".canvas-stack").boundingBox();
  await page.mouse.move(rect!.x + 260, rect!.y + 166);
  await page.mouse.down();
  await page.mouse.move(rect!.x + 357, rect!.y + 166, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const data = await (
        await request.get(API + "/projects/" + project.id)
      ).json();
      return data.chords[0].end;
    })
    .toBe(3);
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Meta+c");
  await page.keyboard.press("Meta+d");
  await expect(page.getByText("16 chords", { exact: true })).toBeVisible();
  await page.keyboard.press("Meta+z");
  await page.getByRole("button", { name: "适合整曲" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".transport .mono")).not.toHaveText("00:00.00");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.locator(".canvas-stack").click({ position: { x: 80, y: 166 } });
  await expect(page.locator(".save-status")).toHaveText("已自动保存");
  await page.screenshot({
    animations: "disabled",
    path: `docs/screenshots/m1-editor-${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByLabel("界面主题").selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({
    animations: "disabled",
    path: `docs/screenshots/m1-light-${info.project.name}.png`,
  });
  await page.getByLabel("界面主题").selectOption("midnight");
  await page.screenshot({
    animations: "disabled",
    path: `docs/screenshots/m1-midnight-${info.project.name}.png`,
  });
  await page.getByLabel("界面主题").selectOption("soft");
  await page.setViewportSize({ width: 1100, height: 700 });
  await expect(page.getByLabel("Chord input")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1100,
  );
  await page.screenshot({
    animations: "disabled",
    path: `docs/screenshots/m1-compact-${info.project.name}.png`,
  });
  await page.getByRole("button", { name: "← Library" }).click();
  await expect(
    page.getByRole("heading", { name: "Harmony Studio" }),
  ).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: `docs/screenshots/m1-library-${info.project.name}.png`,
  });
  await page.getByLabel("界面主题").selectOption("light");
  await page.reload();
  await expect(page.getByLabel("界面主题")).toHaveValue("light");
  await page.getByLabel("界面主题").selectOption("soft");
  expect(errors).toEqual([]);
});
