import { z } from "zod";
export const energySchema = z
  .object({
    fps: z.literal(60),
    spectrumVersion: z.literal(1).optional(),
    spectrum: z.array(z.array(z.number().min(0).max(1)).length(48)).optional(),
    low: z.array(z.number().min(0).max(1)),
    full: z.array(z.number().min(0).max(1)),
  })
  .refine((e) => e.low.length === e.full.length, "Energy channels must align");
export type Energy = z.infer<typeof energySchema>;
export function energyAt(energy: Energy | null | undefined, time: number) {
  if (!energy || time < 0) return { low: 0, full: 0 };
  const index = time * energy.fps,
    lo = Math.floor(index),
    mix = index - lo;
  const value = (arr: number[]) => {
    if (lo >= arr.length) return 0;
    return (
      (arr[lo] ?? 0) * (1 - mix) +
      (arr[Math.min(lo + 1, arr.length - 1)] ?? 0) * mix
    );
  };
  return { low: value(energy.low), full: value(energy.full) };
}

export function spectrumAt(
  energy: Energy | null | undefined,
  time: number,
): number[] {
  const bins = energy?.spectrum;
  if (!bins || time < 0 || time * 60 >= bins.length) return Array(48).fill(0);
  const frame = time * 60,
    i = Math.floor(frame),
    f = frame - i;
  return bins[i].map(
    (v, b) =>
      v * (1 - f) + (bins[Math.min(i + 1, bins.length - 1)][b] ?? 0) * f,
  );
}
