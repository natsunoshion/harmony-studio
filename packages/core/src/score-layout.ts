import type { Project } from "./schema";
type Settings = Project["videoSettings"];
/** One scale and brace anchor for every row; crop bounds still hide other systems. */
export function scoreViewport(
  settings: Settings,
  cue: Settings["scoreCues"][number],
) {
  const rows = settings.scoreCues.flatMap((c) => {
    const sheet = settings.scoreSheets.find((s) => s.id === c.sheetId);
    if (!sheet) return [];
    return [
      {
        c,
        aspect: sheet.aspect,
        x: c.anchorX ?? c.left,
        y: (c.anchorY ?? (c.top + c.bottom) / 2) / sheet.aspect,
      },
    ];
  });
  const current = rows.find((r) => r.c.id === cue.id)!;
  const left = Math.max(...rows.map((r) => r.x - r.c.left), 1);
  const right = Math.max(...rows.map((r) => r.c.right - r.x), 1);
  const halfHeight = Math.max(
    ...rows.map((r) =>
      Math.max(r.y - r.c.top / r.aspect, r.c.bottom / r.aspect - r.y),
    ),
    1,
  );
  return {
    x: current.x - left,
    y: current.y - halfHeight,
    width: left + right,
    height: halfHeight * 2,
  };
}
