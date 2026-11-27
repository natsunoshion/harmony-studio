import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { demoProject } from "../../../packages/video/src/demo";
import { projectSchema } from "@harmony/core";
import { renderFrame, renderVideo, repository } from "./engine";
const out = join(repository, "docs/experiments/photo-keyboard");
await mkdir(out, { recursive: true });
for (const style of ["classic", "photo"] as const) {
  const project = projectSchema.parse({
    ...demoProject,
    videoSettings: {
      ...demoProject.videoSettings,
      pianoStyle: style,
      previewQuality: "full",
    },
  });
  const input = { project, energy: null, audioUrl: "" };
  await renderFrame(input, 282, join(out, style + ".png"));
  if (style === "photo")
    await renderVideo(input, join(out, "photo-keyboard-6s.mp4"), {
      range: [0, 359],
      onStage: console.log,
    });
}
console.log(out);
