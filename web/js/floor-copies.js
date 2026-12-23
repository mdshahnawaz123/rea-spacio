// A floor with chosen room layouts is a copy of the planned floor. What other parts know about the planned floor (the homes
// wall to wall, the automatic plan behind hand edits) is kept by object, so the copy remembers which floor it came from.
const from = new WeakMap();
export const noteCopy = (copy, floor) => { from.set(copy, floor); return copy; };
/** The planned floor itself, without chosen room layouts. */
export const plainFloor = (L) => { while (from.has(L)) L = from.get(L); return L; };
