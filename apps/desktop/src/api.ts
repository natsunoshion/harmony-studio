import { z } from "zod";
import { projectSchema, type Project } from "@harmony/core";
export const API = "http://127.0.0.1:8765";
export async function request(path: string, init?: RequestInit) {
  const r = await fetch(API + path, init);
  if (!r.ok) {
    let message = await r.text();
    try {
      message = JSON.parse(message).detail;
    } catch {}
    throw new Error(
      typeof message === "string" ? message : JSON.stringify(message),
    );
  }
  return r.json();
}
export const listProjects = async () =>
  z.array(projectSchema).parse(await request("/projects"));
export const loadProject = async (id: string) =>
  projectSchema.parse(await request(`/projects/${id}`));
export const saveProject = async (p: Project) =>
  request(`/projects/${p.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(projectSchema.parse(p)),
  });
export const importAudio = async (file: File) => {
  const data = new FormData();
  data.append("file", file);
  return projectSchema.parse(
    await request("/projects/import", { method: "POST", body: data }),
  );
};
export const peaksSchema = z.object({
  sampleRate: z.number(),
  levels: z.array(
    z.object({
      samplesPerPeak: z.number(),
      min: z.array(z.number()),
      max: z.array(z.number()),
    }),
  ),
});
export type Peaks = z.infer<typeof peaksSchema>;
export const getPeaks = async (id: string) =>
  peaksSchema.parse(await request(`/projects/${id}/peaks`, { method: "POST" }));
