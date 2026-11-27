import { Chord, Note, Interval } from "tonal";

const modifierToken =
  /(?:add((?:b|#)?(?:2|4|6|9|11|13))|(?:no|omit)(3|5))/g;
const modifierTail =
  /(?:(?:add(?:b|#)?(?:2|4|6|9|11|13))|(?:(?:no|omit)(?:3|5)))+$/;

const intervalFor: Record<string, string> = {
  "2": "2M",
  "4": "4P",
  "6": "6M",
  "9": "9M",
  "11": "11P",
  "13": "13M",
  b9: "9m",
  "#9": "9A",
  "#11": "11A",
  b13: "13m",
};

/**
 * Real-world chord qualities missing from tonal's built-in dictionary:
 * - Suspended maj7 / 7 / 9 (maj7sus2, maj7sus4, maj9sus4, 7sus2, 9sus2)
 * - Parenthesized/lowercase minor-major & dim-major (m(maj7), m(maj9), dim(maj7), dimM7)
 * - Minor 6/9, maj7b5, augmaj7, half-diminished 11th (m11b5)
 */
const extraQualities: Record<
  string,
  { intervals: string[]; canonical?: string }
> = {
  maj7sus2: { intervals: ["1P", "2M", "5P", "7M"] },
  maj7sus4: { intervals: ["1P", "4P", "5P", "7M"] },
  maj9sus4: { intervals: ["1P", "4P", "5P", "7M", "9M"] },
  "7sus2": { intervals: ["1P", "2M", "5P", "7m"] },
  "9sus2": { intervals: ["1P", "2M", "5P", "7m", "9M"] },
  mmaj7: { intervals: ["1P", "3m", "5P", "7M"], canonical: "mMaj7" },
  mmaj9: { intervals: ["1P", "3m", "5P", "7M", "9M"], canonical: "mMaj9" },
  mmaj11: {
    intervals: ["1P", "3m", "5P", "7M", "9M", "11P"],
    canonical: "mMaj11",
  },
  mmaj13: {
    intervals: ["1P", "3m", "5P", "7M", "9M", "11P", "13M"],
    canonical: "mMaj13",
  },
  dimmaj7: { intervals: ["1P", "3m", "5d", "7M"], canonical: "dimMaj7" },
  dimM7: { intervals: ["1P", "3m", "5d", "7M"], canonical: "dimMaj7" },
  dimMaj7: { intervals: ["1P", "3m", "5d", "7M"], canonical: "dimMaj7" },
  "m6/9": { intervals: ["1P", "3m", "5P", "6M", "9M"], canonical: "m6/9" },
  maj7b5: { intervals: ["1P", "3M", "5d", "7M"] },
  augmaj7: { intervals: ["1P", "3M", "5A", "7M"], canonical: "augmaj7" },
  m11b5: { intervals: ["1P", "3m", "5d", "7m", "9M", "11P"] },
};

/** Split trailing slash bass (e.g. "/Eb") while preserving internal "6/9". */
export function splitChordBass(symbol: string): [string, string | undefined] {
  const m = /^(.*?)\/([A-G][b#]*)$/.exec(symbol);
  if (!m) return [symbol, undefined];
  return [m[1], m[2]];
}

function hasInvalidSlash(head: string) {
  // Allow only the single "/" inside "6/9"
  return head.replace(/6\/9/g, "69").includes("/");
}

function parts(symbol: string) {
  const cleaned = symbol.replace(/\s+/g, "").replace(/[(),]/g, "");
  const [head, bass] = splitChordBass(cleaned);
  const tail = head.match(modifierTail)?.[0] ?? "";
  let base = head.slice(0, head.length - tail.length);
  const adds: string[] = [];
  const omits: string[] = [];
  for (const m of tail.matchAll(modifierToken)) {
    if (m[1]) adds.push(m[1]);
    else if (m[2]) omits.push(m[2]);
  }
  // Canonicalize alias qualities (e.g., Cmmaj7 -> CmMaj7, CdimM7 -> CdimMaj7)
  const rootMatch = /^([A-G][b#]*)(.*)$/.exec(base);
  if (rootMatch) {
    const extra = extraQualities[rootMatch[2]];
    if (extra?.canonical) base = rootMatch[1] + extra.canonical;
  }
  return { base, bass, adds, omits };
}

function lookupBase(base: string) {
  const builtin = Chord.get(base);
  if (!builtin.empty) return builtin;
  const m = /^([A-G][b#]*)(.*)$/.exec(base);
  if (!m) return Chord.get("invalid");
  const [, tonic, quality] = m;
  if (Note.get(tonic).empty) return Chord.get("invalid");
  const extra = extraQualities[quality];
  if (!extra) return Chord.get("invalid");
  const intervals = [...extra.intervals];
  return {
    ...Chord.get(tonic),
    empty: false,
    tonic,
    symbol: tonic + (extra.canonical ?? quality),
    type: extra.canonical ?? quality,
    aliases: [extra.canonical ?? quality],
    intervals,
    notes: intervals.map((i) => Note.transpose(tonic, i)),
  };
}

export function canonicalChord(symbol: string) {
  const cleaned = symbol.replace(/\s+/g, "").replace(/[(),]/g, "");
  const [head] = splitChordBass(cleaned);
  if (hasInvalidSlash(head)) return symbol;
  const { base, bass, adds, omits } = parts(symbol);
  const mods = [
    ...[...new Set(adds)].map((n) => "add" + n),
    ...[...new Set(omits)].map((n) => "no" + n),
  ];
  return (
    base +
    (mods.length ? "(" + mods.join(",") + ")" : "") +
    (bass ? "/" + bass : "")
  );
}

/** Explicit added & omitted tones do not imply any intervening extensions. */
export function getChord(symbol: string) {
  const cleaned = symbol.replace(/\s+/g, "").replace(/[(),]/g, "");
  const [head] = splitChordBass(cleaned);
  if (hasInvalidSlash(head)) return Chord.get("invalid");
  const { base, bass, adds, omits } = parts(symbol);
  if (bass && Note.get(bass).empty) return Chord.get("invalid");
  const chord = lookupBase(base);
  if (chord.empty || adds.some((a) => !intervalFor[a]))
    return Chord.get("invalid");
  if (!adds.length && !omits.length) {
    if (!bass) return chord;
    return {
      ...chord,
      symbol: canonicalChord(symbol),
    };
  }
  let intervals = [...chord.intervals];
  for (const a of adds) {
    const int = intervalFor[a],
      degree = Interval.get(int).num;
    intervals = intervals.filter((i) => Interval.get(i).num !== degree);
    intervals.push(int);
  }
  for (const o of omits) {
    const degree = Number(o);
    intervals = intervals.filter((i) => Interval.get(i).num !== degree);
  }
  intervals.sort((a, b) => Interval.get(a).num - Interval.get(b).num);
  return {
    ...chord,
    symbol: canonicalChord(symbol),
    intervals,
    notes: intervals.map((i) => Note.transpose(chord.tonic!, i)),
  };
}

export function toggleAddedTone(symbol: string, tone: string) {
  const { base, bass, adds, omits } = parts(symbol);
  const wanted = tone.replace(/^add/, "");
  if (!intervalFor[wanted]) throw Error("不支持的扩展音");
  const next = adds.includes(wanted)
    ? adds.filter((n) => n !== wanted)
    : [
        ...adds.filter(
          (n) => n.replace(/[b#]/, "") !== wanted.replace(/[b#]/, ""),
        ),
        wanted,
      ];
  return canonicalChord(
    base +
      next.map((n) => "add" + n).join("") +
      omits.map((n) => "no" + n).join("") +
      (bass ? "/" + bass : ""),
  );
}

export function hasAddedTone(symbol: string, tone: string) {
  return parts(symbol).adds.includes(tone.replace(/^add/, ""));
}

export function chordQuality(symbol: string) {
  return parts(symbol).base.replace(/^[A-G][b#]*/, "");
}

/** Toggle a selected quality back to its underlying triad; retain added/omitted tones and bass. */
export function toggleChordQuality(symbol: string, quality: string) {
  const { base, bass, adds, omits } = parts(symbol);
  const root = Chord.tokenize(base)[0];
  const previous = chordQuality(symbol);
  const underlying: Record<string, string> = {
    maj7: "",
    "7": "",
    m7: "m",
    m7b5: "dim",
    dim7: "dim",
  };
  const next = previous === quality ? (underlying[quality] ?? "") : quality;
  return canonicalChord(
    root +
      next +
      adds.map((n) => "add" + n).join("") +
      omits.map((n) => "no" + n).join("") +
      (bass ? "/" + bass : ""),
  );
}

export function chordExtensions(symbol: string) {
  const { base, adds, omits } = parts(symbol);
  const intervals = lookupBase(base).intervals;
  const natural = [
    ["9M", 9],
    ["11P", 11],
    ["13M", 13],
  ] as const;
  const number = Math.max(
    0,
    ...natural.filter(([i]) => intervals.includes(i)).map(([, n]) => n),
  );
  const altered = [
    ["9m", "♭9"],
    ["9A", "♯9"],
    ["11A", "♯11"],
    ["13m", "♭13"],
  ]
    .filter(([i]) => intervals.includes(i))
    .map(([, n]) => n);
  const detail = [
    ...altered,
    ...adds.map((n) => "add" + n.replace("b", "♭").replace("#", "♯")),
    ...omits.map((n) => "no" + n),
  ];
  return { number, detail: detail.length ? "(" + detail.join(",") + ")" : "" };
}
