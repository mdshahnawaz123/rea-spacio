/**
 * Plot editing: move, add and delete corners, edge length, road-edge angle and plots by dimensions.
 */
import assert from 'node:assert/strict';
import * as P from '../web/js/poly.js';
import {
  plotRing, edgeLength, movePlotCorner, addPlotCorner, deletePlotCorner, setPlotEdgeLength,
  frontEdgeAngle, plotFromDimensions, PLOT_SHAPES,
} from '../web/js/plot-edit.js';
import { buildable, edgeRoles } from '../web/js/sitecalc.js';

const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const rect = [[0, 0], [100, 0], [100, 80], [0, 80]];

// 1. Move a corner; refuse a fold or a vanishing plot
{
  const r = movePlotCorner(rect, 2, [120, 90]);
  assert.deepEqual(r[2], [120, 90]);
  assert.ok(P.ringArea(r) > 8000);
  assert.throws(() => movePlotCorner(rect, 1, [-20, 40]), /cross itself/);
  assert.throws(() => movePlotCorner(rect, 1, [0.2, 0]), /closer than 0.5 m/);
  assert.deepEqual(rect[2], [100, 80], 'input ring untouched');
}

// 2. Add a corner in the middle of an edge; a split road edge stays a road on both halves
{
  const { ring, frontEdges } = addPlotCorner(rect, 0, [0]);
  assert.equal(ring.length, 5);
  assert.deepEqual(ring[1], [50, 0]);
  assert.deepEqual(frontEdges, [0, 1]);
  const later = addPlotCorner(rect, 1, [0, 2]);
  assert.deepEqual(later.frontEdges, [0, 3], 'edges after the split move up by one');
  // pulling the new corner out makes a non-rectangular plot
  const bent = movePlotCorner(ring, 1, [50, -15]);
  assert.ok(P.ringArea(bent) > P.ringArea(rect));
}

// 3. Delete a corner; the merged edge keeps the road role
{
  const five = addPlotCorner(rect, 0, [0]).ring;            // corner 1 at (50, 0)
  const back = deletePlotCorner(five, 1, [0, 1]);
  assert.deepEqual(back.ring, rect);
  assert.deepEqual(back.frontEdges, [0]);
  const tri = deletePlotCorner(rect, 0, [0]);
  assert.equal(tri.ring.length, 3);
  assert.deepEqual(tri.frontEdges, [2], 'deleting corner 0 merges the last and first edges into the last');
  const other = deletePlotCorner(rect, 2, [0, 3]);
  assert.deepEqual(other.frontEdges, [0, 2]);
  assert.throws(() => deletePlotCorner(tri.ring, 0, []), /at least 3 corners/);
}

// 4. Edge length moves the end corner along the edge
{
  const r = setPlotEdgeLength(rect, 0, 120);
  assert.deepEqual(r[1], [120, 0]);
  assert.ok(near(edgeLength(r, 0), 120));
  assert.ok(near(edgeLength(setPlotEdgeLength(rect, 3, 50), 3), 50));
  assert.throws(() => setPlotEdgeLength(rect, 0, 0.1), /at least 0.5 m/);
}

// 5. Road-edge angle: buildings line up with the road, for clockwise plots too
{
  assert.equal(frontEdgeAngle(rect, [0]), 0);
  const ang = (30 * Math.PI) / 180;
  const rotated = rect.map((p) => P.rot(p, [0, 0], ang));
  assert.ok(near(frontEdgeAngle(rotated, [0]), ang, 1e-9));
  assert.ok(near(frontEdgeAngle([...rotated].reverse(), [2]), ang, 1e-9), 'same road edge stored clockwise');
  // the longest road edge wins; result stays within ±45°
  const a = frontEdgeAngle(rect, [1]);
  assert.ok(Math.abs(a) <= Math.PI / 4 + 1e-9);
  assert.equal(frontEdgeAngle([], [0]), 0);
}

// 6. Plots by dimensions: every shape is valid, counter-clockwise, with the road along edge 0
{
  const dims = { w: 110, d: 80, w2: 70, cw: 40, cd: 30, c: 20 };
  for (const [kind] of PLOT_SHAPES) {
    const r = plotFromDimensions(kind, dims);
    assert.ok(P.isSimple(r), kind);
    assert.ok(P.area2(r) > 0, `${kind} is counter-clockwise`);
    assert.deepEqual(r[0], [0, 0]);
    assert.ok(near(r[1][1], 0), `${kind} edge 0 is the road along the bottom`);
    const B = buildable({ plot: r, frontEdges: [0] }, { front: 6, side: 3, rear: 3 });
    assert.ok(P.regionArea(B) > 0, `${kind} has a buildable area`);
  }
  assert.equal(P.ringArea(plotFromDimensions('rectangle', dims)), 8800);
  assert.equal(P.ringArea(plotFromDimensions('l', dims)), 8800 - 40 * 30);
  assert.equal(P.ringArea(plotFromDimensions('u', dims)), 8800 - 40 * 30);
  assert.equal(P.ringArea(plotFromDimensions('corner', dims)), 8800 - 200);
  assert.equal(P.ringArea(plotFromDimensions('trapezoid', dims)), (110 + 70) / 2 * 80);
  assert.throws(() => plotFromDimensions('l', { ...dims, cw: 200 }), /smaller than the plot/);
  assert.throws(() => plotFromDimensions('rectangle', { w: 0, d: 80 }), /Width/);
  assert.throws(() => plotFromDimensions('star', dims), /supported/);
}

// 7. Edge roles still read correctly on an edited, non-rectangular plot
{
  const plot = plotFromDimensions('l', { w: 110, d: 80, cw: 40, cd: 30 });
  const { roles } = edgeRoles({ plot, frontEdges: [0] });
  assert.equal(roles[0], 'front');
  assert.ok(roles.includes('rear'));
  assert.deepEqual(plotRing([...plot].reverse()), plot, 'a clockwise copy comes back counter-clockwise');
}

console.log('plot-edit.mjs: ALL PASSED');
