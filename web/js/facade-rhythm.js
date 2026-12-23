// Windows of a building that has no facade of its own: the same rhythm the elevations draw (about 3 m bays,
// window 58% of the storey, sill at 22%, width from the window-to-wall ratio), so the model and the drawings agree.
export const RHYTHM = Object.freeze({ bay: 3, height: 0.58, sill: 0.22, widest: 0.86, minEdge: 2 });

/** One storey of one straight or curved facade edge: [{ distance, width, height, sill }] in metres; sill above the storey's base. */
export function rhythmWindows(length, storey, wwr) {
  if (!(length > RHYTHM.minEdge) || !(wwr > 0)) return [];
  const n = Math.max(1, Math.round(length / RHYTHM.bay)), bay = length / n, height = storey * RHYTHM.height;
  const width = Math.min(bay * RHYTHM.widest, (wwr * bay * storey) / height);
  if (width < 0.3) return [];
  return Array.from({ length: n }, (_, j) => ({ distance: (j + 0.5) * bay, width, height, sill: storey * RHYTHM.sill }));
}
