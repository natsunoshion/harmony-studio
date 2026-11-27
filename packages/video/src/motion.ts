import { Easing, interpolate, spring } from "remotion";
export const easeOutExpo = Easing.bezier(0.16, 1, 0.3, 1);
export const easeInCubic = Easing.bezier(0.32, 0, 0.67, 0);
export const easeInOutQuart = Easing.bezier(0.76, 0, 0.24, 1);
export const springSoft = { damping: 26, stiffness: 180, mass: 1 };
export const frames = (count: number, fps: number) => (count * fps) / 60;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const phase = (age: number, duration: number, easing = easeOutExpo) =>
  easing(clamp(age / duration));
export const soft = (frame: number, fps: number) =>
  Math.min(
    1.04,
    spring({ frame: Math.max(0, frame), fps, config: springSoft }),
  );
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function mixColor(a: string, b: string, t: number) {
  const parse = (s: string) =>
    [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  return (
    "#" +
    parse(a)
      .map((c, i) =>
        Math.round(mix(c, parse(b)[i], clamp(t)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
