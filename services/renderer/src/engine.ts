import { bundle } from "@remotion/bundler";
import {
  renderMedia,
  selectComposition,
  renderStill,
  makeCancelSignal,
} from "@remotion/renderer";
import {
  projectSchema,
  energySchema,
  type Project,
  type Energy,
} from "@harmony/core";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, readdirSync, statSync } from "node:fs";
import { cpus } from "node:os";
export const repository = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
// Prefer Remotion's native ARM64 chrome-headless-shell (20-30% faster & lower memory than full Google Chrome)
export const browserExecutable = process.env.HARMONY_CHROME_PATH ?? undefined;
// Remotion bundles the browser code separately from the live editor.
function bundleRevision() {
  return ["video", "ui", "core"].flatMap((pkg) => {
    const dir = resolve(repository, "packages", pkg, "src");
    return readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const path = resolve(entry.parentPath, entry.name);
        return path + ":" + statSync(path, { bigint: true }).mtimeNs;
      });
  }).sort().join("\n");
}
let revision: string | undefined;
let bundled: Promise<string> | undefined;
export function getBundle(onProgress?: (n: number) => void) {
  const current = bundleRevision();
  if (!bundled || current !== revision) {
    revision = current;
    bundled = bundle({
      entryPoint: resolve(repository, "packages/video/src/entry.tsx"),
      onProgress,
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          alias: {
            ...config.resolve?.alias,
            "@harmony/core": resolve(repository, "packages/core/src/index.ts"),
            "@harmony/ui": resolve(repository, "packages/ui/src/index.tsx"),
          },
        },
      }),
    }).catch((e) => {
      bundled = undefined;
      throw e;
    });
  }
  return bundled;
}
export type RenderInput = {
  project: Project;
  energy: Energy | null;
  audioUrl: string;
};
export function validateInput(value: RenderInput): RenderInput {
  return {
    project: projectSchema.parse(value.project),
    energy: value.energy ? energySchema.parse(value.energy) : null,
    audioUrl: value.audioUrl,
  };
}
export async function renderVideo(
  input: RenderInput,
  output: string,
  options: {
    range?: [number, number];
    cancelSignal?: ReturnType<typeof makeCancelSignal>["cancelSignal"];
    onProgress?: (progress: number) => void;
    onStage?: (stage: string) => void;
  } = {},
) {
  const props = validateInput(input);
  options.onStage?.("正在准备视频组件");
  const serveUrl = await getBundle();
  options.onStage?.("正在启动渲染器");
  const chromiumOptions = { gl: "angle" as const };
  const composition = await selectComposition({
    serveUrl,
    id: "Harmony-Midnight",
    inputProps: props,
    browserExecutable,
    chromiumOptions,
  });
  options.onStage?.("正在渲染视频");
  const optimalConcurrency = Math.max(
    2,
    Math.min(4, Math.floor(cpus().length / 2)),
  );
  await renderMedia({
    serveUrl,
    composition,
    inputProps: props,
    browserExecutable,
    chromiumOptions,
    outputLocation: output,
    codec: "h264",
    imageFormat: "jpeg",
    jpegQuality: 90,
    videoBitrate: "12M",
    pixelFormat: "yuv420p",
    colorSpace: "bt709",
    audioCodec: "aac",
    audioBitrate: "320k",
    sampleRate: 48000,
    enforceAudioTrack: true,
    hardwareAcceleration: "if-possible",
    concurrency: optimalConcurrency,
    frameRange: options.range,
    cancelSignal: options.cancelSignal,
    onProgress: ({ progress }) => options.onProgress?.(progress),
    ffmpegOverride: ({ args, type }) =>
      type === "pre-stitcher"
        ? args
        : [...args.slice(0, -1), "-movflags", "+faststart", args.at(-1)!],
  });
}
export async function renderFrame(
  input: RenderInput,
  frame: number,
  output: string,
) {
  const props = validateInput(input),
    serveUrl = await getBundle();
  const composition = await selectComposition({
    serveUrl,
    id: "Harmony-Midnight",
    inputProps: props,
    browserExecutable,
  });
  await renderStill({
    serveUrl,
    composition,
    inputProps: props,
    browserExecutable,
    output,
    frame,
    imageFormat: "png",
  });
}
export async function renderCover(project: Project, output: string) {
  const props = { project: projectSchema.parse(project) };
  const serveUrl = await getBundle();
  const composition = await selectComposition({
    serveUrl,
    id: "Harmony-Cover",
    inputProps: props,
    browserExecutable,
  });
  await renderStill({
    serveUrl,
    composition,
    inputProps: props,
    browserExecutable,
    output,
    imageFormat: "png",
  });
}
export { makeCancelSignal };
