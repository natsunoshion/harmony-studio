import { analyze, keyAt, type Project } from "@harmony/core";

// Display groups retain original events, so analysis and annotations keep their timing.
export function progressionBlocks(project: Project) {
  const groups: {
    chord: Project["chords"][number];
    ids: string[];
    roman: string;
    key: string;
  }[] = [];
  for (const chord of [...project.chords].sort((a, b) => a.start - b.start)) {
    const key = keyAt(project, chord.start);
    const signature = `${key.tonic}:${key.mode}`;
    const previous = groups.at(-1);
    if (
      previous &&
      previous.chord.symbol === chord.symbol &&
      previous.key === signature &&
      Math.abs(previous.chord.end - chord.start) < 0.001
    ) {
      previous.chord.end = chord.end;
      previous.ids.push(chord.id);
    } else {
      groups.push({
        chord: { ...chord },
        ids: [chord.id],
        roman: analyze(chord, key).roman,
        key: signature,
      });
    }
  }
  return groups.map((group) => {
    const labelWidth = Math.max(
      80,
      group.chord.symbol.length * 28,
      group.roman.length * 18,
    );
    const width = Math.max(1, (group.chord.end - group.chord.start) * 130 - 6);
    return { ...group, x: group.chord.start * 130, width, labelWidth };
  });
}
export function progressionPosition(
  _blocks: ReturnType<typeof progressionBlocks>,
  time: number,
) {
  return time * 130;
}
