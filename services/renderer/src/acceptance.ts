import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { projectSchema, energySchema } from "@harmony/core";
import { demoProject } from "../../../packages/video/src/demo";
import { renderFrame, renderVideo, repository } from "./engine";
const api = "http://127.0.0.1:8765";
const response = async (r: Response) => {
  if (!r.ok) throw new Error(await r.text());
  return r.json();
};
const audio = await readFile(
  join(repository, ".cache/fixtures/Harmony Study.wav"),
);
const data = new FormData();
data.append(
  "file",
  new Blob([audio], { type: "audio/wav" }),
  "Harmony Video Study.wav",
);
const imported = projectSchema.parse(
  await response(
    await fetch(api + "/projects/import", { method: "POST", body: data }),
  ),
);
const project = projectSchema.parse({
  ...demoProject,
  id: imported.id,
  meta: { ...imported.meta, title: "和声练习", artist: "Harmony Studio" },
});
await response(
  await fetch(`${api}/projects/${project.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(project),
  }),
);
const energy = energySchema.parse(
  await response(
    await fetch(`${api}/projects/${project.id}/energy`, { method: "POST" }),
  ),
);
const input = {
  project,
  energy,
  audioUrl: `http://127.0.0.1:8766/media/${project.id}`,
};
const out = join(repository, "docs/acceptance/m2a");
await mkdir(out, { recursive: true });
await writeFile(join(out, "project.json"), JSON.stringify(project, null, 2));
for (const [name, frame] of [
  ["chord-transition", 128],
  ["secondary-dominant", 282],
  ["modulation", 1010],
  ["section-start", 498],
  ["normal-playback", 790],
] as const) {
  console.log("Rendering", name);
  await renderFrame(input, frame, join(out, name + ".png"));
}
console.log("Rendering 20 seconds at 1080p60");
let last = -1;
await renderVideo(input, join(out, "harmony-20s.mp4"), {
  range: [0, 1199],
  onStage: console.log,
  onProgress: (p) => {
    const percent = Math.floor(p * 20) * 5;
    if (percent !== last) {
      console.log(percent + "%");
      last = percent;
    }
  },
});
const probe = JSON.parse(
  execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      join(out, "harmony-20s.mp4"),
    ],
    { encoding: "utf8" },
  ),
);
await writeFile(join(out, "ffprobe.json"), JSON.stringify(probe, null, 2));
const video = probe.streams.find((s: any) => s.codec_type === "video"),
  sound = probe.streams.find((s: any) => s.codec_type === "audio");
if (
  video.width !== 1920 ||
  video.height !== 1080 ||
  video.r_frame_rate !== "60/1" ||
  video.codec_name !== "h264" ||
  video.pix_fmt !== "yuv420p" ||
  video.profile !== "High" ||
  sound?.codec_name !== "aac" ||
  sound.sample_rate !== "48000" ||
  Math.abs(Number(probe.format.duration) - 20) > 0.05
)
  throw new Error("Output verification failed");
console.log("Verified 20s H.264 High / 1920x1080 / 60fps / AAC 48kHz");
