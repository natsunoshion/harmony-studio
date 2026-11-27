import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("beat snapping and subpixel chords stay selectable, deletable and undoable", async ({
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
          name: "Chord drag test.wav",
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
    meta: { ...imported.meta, title: "Chord drag test" },
    grid: {
      beats: Array.from({ length: 60 }, (_, i) => i * 0.5),
      downbeats: Array.from({ length: 20 }, (_, i) => i * 1.5),
      bpm: 120,
      beatsPerBar: 3,
    },
    chords: [
      { id: "first", start: 0, end: 1.5, symbol: "C", source: "manual" },
      { id: "tiny", start: 1.5, end: 1.51, symbol: "Dm7", source: "manual" },
      { id: "next", start: 1.51, end: 3, symbol: "G7", source: "manual" },
    ],
  };
  const url = `http://127.0.0.1:8765/projects/${p.id}`;
  await request.put(url, { data: p });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.locator(`[data-project-id="${p.id}"]`).click();
  await expect(page.getByLabel("和弦吸附", { exact: true })).toHaveValue(
    "Beat",
  );
  const box = (await page.locator(".canvas-stack").boundingBox())!;
  await page.mouse.click(box.x + 72 + 1.505 * 95, box.y + 165);
  await page.waitForTimeout(600);
  expect((await (await request.get(url)).json()).chords).toEqual(p.chords);
  // Move the first chord's right edge to beat 3, inside the same bar.
  await page.mouse.move(box.x + 72 + 1.5 * 95 - 2, box.y + 165);
  await page.mouse.down();
  await page.mouse.move(box.x + 72 + 1 * 95, box.y + 165, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await (await request.get(url)).json()).chords[0].end)
    .toBe(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await (await request.get(url)).json()).chords[0].end)
    .toBe(1.5);
  await page
    .getByRole("button", { name: "删除和弦 tiny", exact: true })
    .click();
  await expect
    .poll(async () => (await (await request.get(url)).json()).chords.length)
    .toBe(2);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "删除和弦 tiny", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
