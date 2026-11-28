import {
  getChord,
  chordExtensions,
  chordQuality,
  splitChordBass,
} from "./chords";
import { Note, Scale } from "tonal";
import {
  normalizeSymbol,
  type ChordEvent,
  type KeyRegion,
  type HarmonicAnalysis,
} from "./schema";
const pc = (n: string) => Note.chroma(n) ?? 0;
const mod = (n: number) => (n + 120) % 12;
const major = [0, 2, 4, 5, 7, 9, 11],
  minor = [0, 2, 3, 5, 7, 8, 10];
const numerals = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
const minNumerals = ["i", "ii°", "♭III", "iv", "v", "♭VI", "♭VII"];
export function diatonicChord(
  key: KeyRegion,
  degree: number,
  seventh = false,
  secondary = false,
): string {
  const notes = Scale.get(`${key.tonic} ${key.mode}`).notes;
  const root = notes[(degree - 1) % 7];
  if (secondary) return Note.transpose(root, "5P") + "7";
  const qualities =
    key.mode === "major"
      ? seventh
        ? ["maj7", "m7", "m7", "maj7", "7", "m7", "m7b5"]
        : ["", "m", "m", "", "", "m", "dim"]
      : seventh
        ? ["m7", "m7b5", "maj7", "m7", "m7", "maj7", "7"]
        : ["m", "dim", "", "m", "m", "", ""];
  return root + qualities[degree - 1];
}
export function analyze(
  input: ChordEvent | string,
  key: KeyRegion,
  inversion: "figured" | "slash" = "figured",
): HarmonicAnalysis {
  const event = typeof input === "string" ? undefined : input;
  const symbol = normalizeSymbol(
    typeof input === "string" ? input : input.symbol,
  );
  if (symbol === "N")
    return { roman: "—", func: "none", notes: [], ...event?.analysisOverride };
  const [base, bass] = splitChordBass(symbol);
  const chord = getChord(base);
  const root = chord.tonic!;
  const notes = chord.notes;
  const relative = mod(pc(root) - pc(key.tonic));
  const intervals = notes.map((n) => mod(pc(n) - pc(root)));
  const dim = intervals.includes(3) && intervals.includes(6),
    half = dim && intervals.includes(10),
    aug = intervals.includes(4) && intervals.includes(8);
  const min = intervals.includes(3) && !intervals.includes(4),
    dom = intervals.includes(4) && intervals.includes(10);
  const seventh =
    intervals.includes(10) ||
    intervals.includes(11) ||
    (dim && intervals.includes(9));
  const extensions = chordExtensions(base);
  const extensionNumber = extensions.number || 7;
  const suffix = half
    ? "7"
    : seventh
      ? intervals.includes(11)
        ? "maj" + extensionNumber
        : String(extensionNumber)
      : "";
  const qualify = (s: string) => {
    const raw = min || dim ? s.toLowerCase() : s.toUpperCase();
    return raw + (half ? "ø" : dim ? "°" : aug ? "+" : "") + suffix;
  };
  const degrees = key.mode === "major" ? major : minor;
  const romans = key.mode === "major" ? numerals : minNumerals;
  const degree = degrees.indexOf(relative);
  const scale = Scale.get(`${key.tonic} ${key.mode}`).notes.map(pc);
  let roman = "";
  let func: HarmonicAnalysis["func"] = "chromatic";
  if (degree >= 0 && notes.every((n) => scale.includes(pc(n)))) {
    roman = qualify(romans[degree].replace("°", ""));
    func = (
      key.mode === "major"
        ? ["T", "S", "T", "S", "D", "T", "D"]
        : ["T", "S", "T", "S", "D", "S", "D"]
    )[degree] as HarmonicAnalysis["func"];
  } else if (
    key.mode === "minor" &&
    ((relative === 7 && (dom || (!min && !dim && intervals.includes(4)))) ||
      (relative === 11 && dim))
  ) {
    roman = relative === 7 ? "V" + suffix : "vii" + (half ? "ø" : "°") + suffix;
    func = "D";
  } else {
    const target = degrees.findIndex(
      (n, i) =>
        !(key.mode === "major" && i === 0) &&
        !romans[i].includes("°") &&
        ((!min &&
          !dim &&
          !aug &&
          intervals.includes(4) &&
          (!seventh || dom) &&
          !(key.mode === "major" && relative === 0 && !dom) &&
          mod(relative - n) === 7) ||
          (dim && !half && mod(relative - n) === 11)),
    );
    if (target >= 0) {
      roman = (dim ? "vii°" + suffix : "V" + suffix) + "/" + romans[target];
      func = "secondary";
    } else {
      const parallel = Scale.get(
        `${key.tonic} ${key.mode === "major" ? "minor" : "major"}`,
      ).notes.map(pc);
      if (notes.every((n) => parallel.includes(pc(n)))) func = "borrowed";
      const letters = ["C", "D", "E", "F", "G", "A", "B"];
      const letterStep =
        (letters.indexOf(root[0]) - letters.indexOf(key.tonic[0]) + 7) % 7;
      const chromatic = [
        "I",
        "♭II",
        "II",
        "♭III",
        "III",
        "IV",
        letterStep === 4 ? "♭V" : "♯IV",
        "V",
        "♭VI",
        "VI",
        "♭VII",
        "VII",
      ];
      roman = qualify(chromatic[relative]);
      if (func === "chromatic" && dom) {
        const target = degrees.findIndex((n) => mod(relative - n) === 1);
        if (target >= 0) roman = "subV7/" + romans[target];
      }
    }
  }
  if (bass && pc(bass) !== pc(root)) {
    const idx = notes.map(pc).indexOf(pc(bass));
    if (inversion === "figured" && idx > 0) {
      const figure = seventh
        ? ["", "⁶₅", "⁴₃", "⁴₂"][idx]
        : ["", "⁶", "⁶₄"][idx];
      if (figure)
        roman = roman.replace(
          /^(.*?)(maj7|7)?(\/.*)?$/,
          (_, head, _seven, target) =>
            head +
            (/[0-9]$/.test(head) ? "\u2009" : "") +
            figure +
            (target ?? ""),
        );
      else roman += "/" + bass;
    } else roman += "/" + bass.replaceAll("b", "♭").replaceAll("#", "♯");
  }
  // Append quality details after figured-bass replacement so a suspended
  // seventh still receives the correct inversion figure.
  const quality = chordQuality(base);
  const suspension = quality.match(/sus([24])?/);
  const suspended = suspension ? "sus" + (suspension[1] ?? "4") : "";
  const naturalSixth = getChord(root + quality).intervals.includes("6M");
  const sixthDetails =
    !seventh && naturalSixth
      ? [
          ...(extensions.detail.includes("add6") ? [] : ["add6"]),
          ...(extensions.number === 9 && !extensions.detail.includes("add9")
            ? ["add9"]
            : []),
        ]
      : [];
  const detailParts = [
    ...sixthDetails,
    ...(extensions.detail ? extensions.detail.slice(1, -1).split(",") : []),
  ];
  const detail =
    suspended + (detailParts.length ? "(" + detailParts.join(",") + ")" : "");
  if (detail) {
    const slash = roman.indexOf("/");
    roman =
      slash < 0
        ? roman + detail
        : roman.slice(0, slash) + detail + roman.slice(slash);
  }
  return { roman, func, notes, ...event?.analysisOverride };
}
