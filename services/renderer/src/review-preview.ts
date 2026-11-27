import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { renderFrame, renderVideo, repository } from "./engine";
import { projectSchema } from "@harmony/core";
const out = join(repository, "docs/experiments/ginsekai-full");
const project = projectSchema.parse(
  JSON.parse(await readFile(join(out, "project.json"), "utf8")),
);
const energy = await (
  await fetch(`http://127.0.0.1:8765/projects/${project.id}/energy`)
).json();
const input = {
  project,
  energy,
  audioUrl: `http://127.0.0.1:8766/media/${project.id}`,
};
for (const seconds of [40, 47])
  await renderFrame(input, seconds * 60, join(out, `corrected-${seconds}.png`));
if (!process.argv.includes("--still")) {
  let last = -1;
  await renderVideo(input, join(out, "corrected-38-56s.mp4"), {
    range: [38 * 60, 56 * 60 - 1],
    onProgress: (p) => {
      const percent = Math.floor(p * 10) * 10;
      if (percent !== last) {
        console.log(percent + "%");
        last = percent;
      }
    },
  });
}
