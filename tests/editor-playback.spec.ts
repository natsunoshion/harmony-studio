import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
test("editor space playback produces audio and follows score cues", async ({
  page,
  request,
}) => {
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
          name: "Editor playback test.wav",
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
    meta: { ...imported.meta, title: "Editor playback test" },
  };
  await request.put(`http://127.0.0.1:8765/projects/${project.id}`, {
    data: project,
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.locator(`[data-project-id="${project.id}"]`).click();
  await page.locator(".chord-list tbody tr").nth(1).click();
  await page.getByLabel("Chord input").focus();
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Chord input")).toHaveValue(
    project.chords[1].symbol + " ",
  );
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator(".canvas-stack").focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  const audio = await page.evaluate(async () => {
    const resource = performance
      .getEntriesByType("resource")
      .find((e) => new URL(e.name).pathname === "/src/audio.ts");
    if (!resource) throw new Error("Audio module not loaded");
    const { transport: t } = await import(/* @vite-ignore */ resource.name);
    const analyser = t.context.createAnalyser();
    t.source.connect(analyser);
    await new Promise((r) => setTimeout(r, 800));
    const samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    t.source.disconnect(analyser);
    return {
      peak: Math.max(...samples.map(Math.abs)),
      time: t.time,
      state: t.context.state,
    };
  });
  expect(audio.peak).toBeGreaterThan(0.001);
  expect(audio.time).toBeGreaterThan(project.chords[1].start);
  expect(audio.state).toBe("running");
  await page.keyboard.down("Space");
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  const saved = await (
    await request.get(`http://127.0.0.1:8765/projects/${project.id}`)
  ).json();
  expect(saved.chords).toEqual(project.chords);
  await expect(page.locator("[data-editor-score-cue]")).toHaveAttribute(
    "data-editor-score-cue",
    project.videoSettings.scoreCues[0].id,
  );
  await page.getByRole("button", { name: "下一谱行", exact: true }).click();
  await expect(page.locator("[data-editor-score-cue]")).toHaveAttribute(
    "data-editor-score-cue",
    project.videoSettings.scoreCues[1].id,
  );
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.getByRole("tab", { name: "和声解释", exact: true }).click();
  await page.getByLabel("和声解释", { exact: true }).fill("test");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("和声解释", { exact: true })).toHaveValue(
    "test ",
  );
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "调整同步", exact: true }).click();
  await page
    .getByLabel("要同步的谱行")
    .selectOption(project.videoSettings.scoreCues[1].id);
  await page.getByLabel("编辑谱行开始秒数").fill("12.3");
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.getByRole("tab", { name: "乐谱翻行", exact: true }).click();
  await expect(page.getByLabel("谱段2开始", { exact: true })).toHaveValue(
    "12.3",
  );
  await expect
    .poll(async () => {
      const saved = await (
        await request.get(`http://127.0.0.1:8765/projects/${project.id}`)
      ).json();
      return saved.videoSettings.scoreCues.find(
        (c: { id: string }) => c.id === project.videoSettings.scoreCues[1].id,
      ).start;
    })
    .toBe(12.3);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Chord input").focus();
  await page.getByLabel("Chord input").fill("Gmaj7");
  await expect(page.getByLabel("Chord input")).toHaveValue("Gmaj7");
  await page.getByLabel("Chord input").press("Enter");
  await expect(page.getByLabel("Chord input")).toHaveValue("Gmaj7");
  await page.getByRole("button", { name: "11", exact: true }).click();
  await expect(page.getByLabel("Chord input")).toHaveValue("Gmaj7(add11)");
  await page.getByRole("button", { name: "♯11", exact: true }).click();
  await expect(page.getByLabel("Chord input")).toHaveValue("Gmaj7(add#11)");
  await page.getByLabel("Chord input").focus();
  await page.getByLabel("Chord input").fill("Gmaj7 (add11)");
  await page.getByLabel("Chord input").press("Enter");
  await expect(page.getByLabel("Chord input")).toHaveValue("Gmaj7(add11)");
  await expect
    .poll(async () => {
      const saved = await (
        await request.get(`http://127.0.0.1:8765/projects/${project.id}`)
      ).json();
      return saved.chords.some(
        (c: { symbol: string }) => c.symbol === "Gmaj7(add11)",
      );
    })
    .toBe(true);
  await expect(page.getByLabel("节拍拖动方式")).toHaveValue("stretch");
  await page.getByRole("button", { name: "maj7", exact: true }).click();
  await expect(page.getByLabel("Chord input")).toHaveValue("G(add11)");
  await page.getByRole("button", { name: "maj7", exact: true }).click();
  await expect(page.getByLabel("Chord input")).toHaveValue("Gmaj7(add11)");
  await page.getByLabel("根音拼写", { exact: true }).selectOption("Fb");
  await expect(page.getByLabel("Chord input")).toHaveValue("Fbmaj7(add11)");
  await page.getByLabel("Bass", { exact: true }).selectOption("Cb");
  await expect(page.getByLabel("Chord input")).toHaveValue("Fbmaj7(add11)/Cb");
  await expect
    .poll(async () => {
      const saved = await (
        await request.get(`http://127.0.0.1:8765/projects/${project.id}`)
      ).json();
      return saved.chords.some(
        (c: { symbol: string }) => c.symbol === "Fbmaj7(add11)/Cb",
      );
    })
    .toBe(true);
  expect(errors).toEqual([]);
});
