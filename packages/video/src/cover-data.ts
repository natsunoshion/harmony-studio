import { analyze, keyAt, type Project } from "@harmony/core";

const NUMERALS = ["vii", "iii", "vi", "iv", "ii", "v", "i"];
const DEGREE: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7 };

/** "♭VImaj9(add♯11)" -> "♭VI", "V⁷/V" -> "V/V"; null when the chord has no Roman numeral. */
export function coreNumeral(roman: string) {
  const parse = (part: string) => {
    const m = /^([♭♯b#]?)([ivIV]+)/.exec(part);
    if (!m) return null;
    const lower = m[2].toLowerCase();
    const numeral = NUMERALS.find((n) => lower.startsWith(n));
    if (!numeral) return null;
    const body = m[2].slice(0, numeral.length);
    return m[1].replace("b", "♭").replace("#", "♯") + body;
  };
  const [head, target] = roman.split("/");
  const main = parse(head);
  if (!main) return null;
  const of = target ? parse(target) : null;
  return of ? `${main}/${of}` : main;
}

function numeralSequence(project: Project) {
  const seq: string[] = [];
  for (const c of [...project.chords].sort((a, b) => a.start - b.start)) {
    const n = coreNumeral(analyze(c, keyAt(project, c.start)).roman);
    if (n && n !== seq.at(-1)) seq.push(n);
  }
  return seq;
}

/** The most repeated 4–6 chord stretch of the song, as core Roman numerals. */
export function signatureProgression(project: Project): string[] {
  const seq = numeralSequence(project);
  if (seq.length <= 6) return seq;
  let best: string[] = seq.slice(0, 6);
  let bestScore = 0;
  for (const len of [6, 5, 4]) {
    const counts = new Map<string, number>();
    for (let i = 0; i + len <= seq.length; i++) {
      const key = seq.slice(i, i + len).join(" ");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    for (const [key, count] of counts) {
      const score = count * (1 + len / 10);
      if (count > 1 && score > bestScore) {
        bestScore = score;
        best = key.split(" ");
      }
    }
  }
  return best;
}

const keyName = (tonic: string, mode: "major" | "minor") =>
  tonic.replace("b", "♭").replace("#", "♯") + (mode === "minor" ? "m" : "");

/** Distinct keys in order of appearance, e.g. ["E♭", "Cm", "B♭"]. */
export function keyRoute(project: Project): string[] {
  const route: string[] = [];
  for (const k of [...project.keyRegions].sort((a, b) => a.start - b.start)) {
    const name = keyName(k.tonic, k.mode);
    if (name !== route.at(-1)) route.push(name);
  }
  return route;
}

export function motifText(project: Project) {
  const motif = project.videoSettings.cover.motif;
  if (motif === "none") return "";
  if (motif === "keys") {
    const route = keyRoute(project);
    return route.length > 1 ? route.join("  →  ") : "";
  }
  return signatureProgression(project).join("  –  ");
}

/** Short hook lines the user can drop into the headline with one click. */
export function headlineIdeas(project: Project): string[] {
  const ideas: string[] = [];
  const route = keyRoute(project);
  if (route.length > 2) ideas.push(`${route.length - 1} 次转调`);
  else if (route.length === 2) ideas.push(`${route[0]} → ${route[1]} 的转调`);
  const prog = signatureProgression(project);
  const digits = prog.every((n) => !n.includes("/") && !/[♭♯]/.test(n))
    ? prog.map((n) => DEGREE[n.toLowerCase()]).join("")
    : "";
  if (digits.length >= 4) ideas.push(`如何玩转 ${digits}？`);
  if (prog.length >= 3) ideas.push(prog.join("–"));
  const borrowed = project.chords.filter((c) => /^[♭♯]/.test(analyze(c, keyAt(project, c.start)).roman)).length;
  if (borrowed >= 3) ideas.push("借用和弦的魔法");
  return [...new Set(ideas)].slice(0, 4);
}
