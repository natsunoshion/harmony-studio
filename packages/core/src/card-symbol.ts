import type { ChordEvent } from "./schema";

// Preserve the approved engraving for existing 銀世界 projects.
const ginsekaiWrappedEvents = new Set([
  "64644066-3a70-4a91-9ff7-f01516853ee7",
  "auto51",
  "1f7aa8e6-b8a4-445a-9cb7-bd13a9fb7136",
]);

export function cardSymbolLines(symbol: string): [string, string] | undefined {
  const match = /^(.+?)(\/[A-G][b#]*|\(add[^()]+\))$/.exec(symbol);
  if (match) return [match[1], match[2]];
}

export function wrapsCardSymbol(projectId: string, chord: ChordEvent) {
  return chord.wrapCardSymbol ??
    (projectId === "1dc1fecb-acd5-4f53-9a17-4af7c821f45e" && ginsekaiWrappedEvents.has(chord.id));
}
