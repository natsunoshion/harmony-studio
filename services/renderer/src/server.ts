import http from "node:http";
import {
  readFile,
  writeFile,
  mkdir,
  rename,
  copyFile,
  stat,
  unlink,
} from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { resolve, join, dirname } from "node:path";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { projectSchema, energySchema, type Project } from "@harmony/core";
import { renderVideo, renderCover, makeCancelSignal, repository } from "./engine";
const root = resolve(
  process.env.HARMONY_PROJECTS_DIR ?? join(homedir(), "Music/HarmonyStudio"),
);
const port = Number(process.env.HARMONY_RENDER_PORT ?? 8766);
const origins = new Set([
  "http://127.0.0.1:1420",
  "http://localhost:1420",
  "tauri://localhost",
  "http://tauri.localhost",
  "http://127.0.0.1:3001",
  "http://localhost:3001",
]);
type Job = {
  id: string;
  projectId: string;
  status: "queued" | "rendering" | "complete" | "error" | "cancelled";
  progress: number;
  stage: string;
  started: number;
  etaSec: number | null;
  output?: string;
  error?: string;
  cancel?: () => void;
};
const jobs = new Map<string, Job>();
let busy = false;
const defaultExportDir = join(homedir(), "Downloads");
const bodySchema = z.object({
  project: projectSchema,
  range: z.tuple([z.number().nonnegative(), z.number().positive()]).optional(),
  outputDir: z.string().trim().optional(),
  outputPath: z.string().trim().optional(),
});
async function pickMacSavePath(
  defaultName: string,
  ext = ".mp4",
  prompt = "选择视频导出位置",
): Promise<string | null> {
  if (process.platform !== "darwin") return null;
  const safeName = (defaultName || `harmony${ext}`)
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/"/g, "");
  const finalName = safeName.toLowerCase().endsWith(ext)
    ? safeName
    : `${safeName}${ext}`;
  const script = `POSIX path of (choose file name with prompt "${prompt}" default name "${finalName}" default location (POSIX file "${defaultExportDir}"))`;
  try {
    const { stdout } = await execFileAsync("osascript", ["-e", script]);
    const picked = stdout.trim();
    if (!picked) return null;
    return picked.toLowerCase().endsWith(ext) ? picked : `${picked}${ext}`;
  } catch (e: unknown) {
    // User clicked Cancel (AppleScript error -128)
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("-128") || msg.includes("User canceled")) return null;
    throw e;
  }
}

let liftBinPromise: Promise<string> | undefined;
function ensureSubjectLift() {
  if (process.platform !== "darwin") {
    return Promise.reject(new Error("自动抠图仅支持 macOS 14+"));
  }
  const src = resolve(repository, "services/renderer/tools/subject-lift.swift");
  const binDir = resolve(repository, ".cache/cover");
  const bin = join(binDir, "subject-lift");
  liftBinPromise ??= (async () => {
    await mkdir(binDir, { recursive: true });
    let rebuild = !existsSync(bin);
    if (!rebuild) {
      const [sStat, bStat] = await Promise.all([stat(src), stat(bin)]);
      if (sStat.mtimeMs > bStat.mtimeMs) rebuild = true;
    }
    if (rebuild) await execFileAsync("swiftc", ["-O", src, "-o", bin]);
    return bin;
  })().catch((e) => {
    liftBinPromise = undefined;
    throw e;
  });
  return liftBinPromise;
}

async function liftSubject(dataUrl: string): Promise<string> {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error("请先上传 PNG、JPEG 或 WebP 封面图");
  const bin = await ensureSubjectLift();
  const id = randomUUID();
  const inPath = join(tmpdir(), `harmony-in-${id}.${m[1] === "jpeg" ? "jpg" : m[1]}`);
  const outPath = join(tmpdir(), `harmony-out-${id}.png`);
  try {
    await writeFile(inPath, Buffer.from(m[2], "base64"));
    await execFileAsync(bin, [inPath, outPath]);
    const out = await readFile(outPath);
    return `data:image/png;base64,${out.toString("base64")}`;
  } catch (e: unknown) {
    const code = (e as { code?: number }).code;
    if (code === 3) throw new Error("未在封面中识别到可抠出的主体，可手动上传透明 PNG");
    throw e;
  } finally {
    await unlink(inPath).catch(() => {});
    await unlink(outPath).catch(() => {});
  }
}
function resolveExportDir(custom?: string) {
  if (!custom) return defaultExportDir;
  if (custom === "~") return homedir();
  if (custom.startsWith("~/")) return join(homedir(), custom.slice(2));
  return resolve(custom);
}
function uniqueOutputPath(dir: string, baseName: string) {
  const safe = (baseName || "harmony-video")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim();
  let candidate = join(dir, `${safe}.mp4`);
  let n = 2;
  while (existsSync(candidate)) {
    candidate = join(dir, `${safe}-${n}.mp4`);
    n++;
  }
  return candidate;
}
const json = (res: http.ServerResponse, data: unknown, status = 200) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
};
const publicJob = (job: Job) => {
  const { cancel, ...data } = job;
  return data;
};
function projectFolder(id: string) {
  return join(root, z.string().uuid().parse(id));
}
async function body(req: http.IncomingMessage) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    throw new Error("Expected application/json");
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > 64 * 1024 * 1024)
      throw new Error("Project too large");
  }
  return JSON.parse(data);
}
async function run(
  job: Job,
  project: Project,
  range?: [number, number],
  outputDir?: string,
  outputPath?: string,
) {
  const dir = projectFolder(project.id);
  const partial = join(tmpdir(), `harmony-${job.id}.partial.mp4`);
  const rangeTag = range
    ? `${Math.round(range[0])}s-${Math.round(range[1])}s`
    : `${project.videoSettings.resolution}-${project.videoSettings.fps}fps`;
  const baseName = `${project.meta.title || "harmony"}-${rangeTag}`;
  const targetDir = outputPath
    ? dirname(resolve(outputPath))
    : resolveExportDir(outputDir);
  const cancellation = makeCancelSignal();
  job.cancel = () => {
    job.status = "cancelled";
    job.stage = "已取消";
    cancellation.cancel();
  };
  try {
    await mkdir(targetDir, { recursive: true });
    const output = outputPath
      ? resolve(outputPath)
      : uniqueOutputPath(targetDir, baseName);
    const snapshot = structuredClone(project);
    snapshot.videoSettings.previewQuality = "full";
    let energy = null;
    try {
      energy = energySchema.parse(
        JSON.parse(await readFile(join(dir, "cache/energy.json"), "utf8")),
      );
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    const fps = project.videoSettings.fps;
    job.status = "rendering";
    await renderVideo(
      {
        project: snapshot,
        energy,
        audioUrl: `http://127.0.0.1:${port}/media/${project.id}`,
      },
      partial,
      {
        range: range
          ? [
              Math.round(range[0] * fps),
              Math.min(
                Math.ceil(project.meta.durationSec * fps) - 1,
                Math.round(range[1] * fps) - 1,
              ),
            ]
          : undefined,
        cancelSignal: cancellation.cancelSignal,
        onStage: (stage) => {
          job.stage = stage;
        },
        onProgress: (progress) => {
          job.progress = progress;
          job.etaSec =
            progress > 0.01
              ? Math.max(
                  0,
                  Math.round(
                    ((Date.now() - job.started) / 1000 / progress) *
                      (1 - progress),
                  ),
                )
              : null;
        },
      },
    );
    if ((job.status as string) === "cancelled") {
      await unlink(partial).catch(() => {});
      return;
    }
    try {
      await rename(partial, output);
    } catch {
      await copyFile(partial, output);
      await unlink(partial).catch(() => {});
    }
    job.output = output;
    job.status = "complete";
    job.stage = "导出完成";
    job.progress = 1;
    job.etaSec = 0;
  } catch (e) {
    await unlink(partial).catch(() => {});
    if ((job.status as string) !== "cancelled") {
      job.status = "error";
      job.stage = "导出失败";
      job.error = e instanceof Error ? e.message : String(e);
    }
  } finally {
    delete job.cancel;
    busy = false;
  }
}
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && !origins.has(origin)) {
    json(res, { error: "Origin not allowed" }, 403);
    return;
  }
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  const path = url.pathname;
  try {
    if (path === "/health") {
      json(res, { status: "ok", busy });
      return;
    }
    if (path === "/pick-save-path" && req.method === "POST") {
      const payload = (await body(req)) as {
        defaultName?: string;
        ext?: string;
        prompt?: string;
      };
      const ext = payload.ext === ".png" ? ".png" : ".mp4";
      const picked = await pickMacSavePath(
        payload.defaultName ?? `harmony${ext}`,
        ext,
        payload.prompt ?? (ext === ".png" ? "选择封面导出位置" : "选择视频导出位置"),
      );
      json(res, { path: picked });
      return;
    }
    if (path === "/cover/cutout" && req.method === "POST") {
      const payload = z.object({ image: z.string() }).parse(await body(req));
      const subject = await liftSubject(payload.image);
      json(res, { subject });
      return;
    }
    if (path === "/cover/render" && req.method === "POST") {
      const payload = z
        .object({ project: projectSchema, outputPath: z.string().trim().min(1) })
        .parse(await body(req));
      const output = resolve(payload.outputPath);
      await mkdir(dirname(output), { recursive: true });
      await renderCover(payload.project, output);
      json(res, { output });
      return;
    }
    if (path === "/renders" && req.method === "POST") {
      if (busy) {
        json(res, { error: "已有导出任务，请等待完成或取消" }, 409);
        return;
      }
      const { project, range, outputDir, outputPath } = bodySchema.parse(
        await body(req),
      );
      if (
        project.videoSettings.aspect !== "16:9" ||
        project.videoSettings.theme !== "Midnight"
      )
        throw new Error("M2a supports 16:9 Midnight only");
      if (!project.chords.length) throw new Error("请先录入和弦再导出");
      if (
        range &&
        (range[1] <= range[0] ||
          range[1] > project.meta.durationSec ||
          Math.round(range[1] * project.videoSettings.fps) <=
            Math.round(range[0] * project.videoSettings.fps))
      )
        throw new Error("Invalid export range");
      const dir = projectFolder(project.id);
      await stat(join(dir, "cache/playback.wav"));
      const saved = projectSchema.parse(
        JSON.parse(await readFile(join(dir, "project.json"), "utf8")),
      );
      if (
        saved.meta.audioFile !== project.meta.audioFile ||
        Math.abs(saved.meta.durationSec - project.meta.durationSec) > 0.001
      )
        throw new Error("Audio metadata mismatch");
      busy = true;
      const id = randomUUID(),
        job: Job = {
          id,
          projectId: project.id,
          status: "queued",
          stage: "正在排队",
          progress: 0,
          started: Date.now(),
          etaSec: null,
        };
      jobs.set(id, job);
      json(res, publicJob(job), 202);
      void run(job, project, range, outputDir, outputPath);
      return;
    }
    const match = /^\/renders\/([a-f0-9-]+)(?:\/(cancel|reveal|file))?$/.exec(
      path,
    );
    if (match) {
      const job = jobs.get(match[1]);
      if (!job) {
        json(res, { error: "Export task not found" }, 404);
        return;
      }
      if (!match[2] && req.method === "GET") {
        json(res, publicJob(job));
        return;
      }
      if (match[2] === "cancel" && req.method === "POST") {
        job.cancel?.();
        json(res, publicJob(job));
        return;
      }
      if (match[2] === "reveal" && req.method === "POST") {
        if (!job.output || job.status !== "complete")
          throw new Error("Export not complete");
        if (process.platform !== "darwin")
          throw new Error("Finder is available on macOS");
        const child = spawn("open", ["-R", job.output], { stdio: "ignore" });
        child.on("error", () => {});
        json(res, { revealed: true });
        return;
      }
      if (match[2] === "file" && req.method === "GET" && job.output) {
        const size = (await stat(job.output)).size;
        res.writeHead(200, {
          "Content-Type": "video/mp4",
          "Content-Length": size,
          "Content-Disposition": 'attachment; filename="harmony-analysis.mp4"',
        });
        createReadStream(job.output).pipe(res);
        return;
      }
    }
    const media = /^\/media\/([a-f0-9-]+)$/.exec(path);
    if (media && req.method === "GET") {
      const file = join(projectFolder(media[1]), "cache/playback.wav"),
        size = (await stat(file)).size;
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", "audio/wav");
      if (range) {
        const start = Number(range[1]),
          end = range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
        if (start > end || start >= size) {
          res.writeHead(416, { "Content-Range": `bytes */${size}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Content-Length": end - start + 1,
        });
        createReadStream(file, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { "Content-Length": size });
        createReadStream(file).pipe(res);
      }
      return;
    }
    json(res, { error: "Not found" }, 404);
  } catch (e) {
    json(res, { error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log(`Harmony renderer listening on http://127.0.0.1:${port}`),
);
function shutdown() {
  for (const job of jobs.values()) job.cancel?.();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
