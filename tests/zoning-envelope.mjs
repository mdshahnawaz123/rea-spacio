// T-049: 3D Legal Zoning Envelope & Sky-Exposure Plane unit tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject, uid } = await import('../web/js/model.js');
const { buildZoningEnvelope, checkZoningEnvelope, envelopeRegionAt } = await import('../web/js/zoning-envelope.js');
const { buildable } = await import('../web/js/sitecalc.js');
const P = await import('../web/js/poly.js');

const p = newProject('T-049 Zoning Envelope');
p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
p.brief.setback_front = 6; p.brief.setback_side = 4; p.brief.setback_rear = 6;
p.brief.max_height = 45;

// 1. Vertical prism envelope (no sky-exposure plane)
const env1 = buildZoningEnvelope(p.site, p.brief, { skyPlane: false });
assert.equal(env1.slices.length, 2);
assert.equal(env1.maxHeight, 45);
assert.ok(Math.abs(env1.baseArea - 92 * 68) < 1, `expected 6256 m² base, got ${env1.baseArea}`);
assert.ok(Math.abs(env1.maxVolume - 92 * 68 * 45) < 50);

// 2. Angular sky-exposure plane (45° starting at 15 m): at z = 25 m, inset = 10 m -> (92-20)*(68-20) = 72*48 = 3456 m²
const baseB = buildable(p.site, p.brief).region;
const reg25 = envelopeRegionAt(baseB, 25, p.brief, { skyPlane: true, skyPlaneBaseH: 15, skyPlaneAngle: 45 });
assert.ok(Math.abs(P.regionArea(reg25) - 72 * 48) < 2, `at z=25m 45° plane expected 3456 m², got ${P.regionArea(reg25)}`);

const env2 = buildZoningEnvelope(p.site, p.brief, { skyPlane: true, skyPlaneBaseH: 15, skyPlaneAngle: 45 });
assert.ok(env2.slices.length >= 4, 'sky-exposure plane must produce stepped slices');
assert.ok(env2.maxVolume < env1.maxVolume * 0.75, 'sky-exposure plane volume must be smaller than vertical prism');

// 3. Compliance checks: compliant box vs tall box vs sky-plane-violating perimeter box
const okBox = { id: uid(), name: 'Compliant Tower', use: 'residential', floors: 10, ftf: 3.2, base: 0, shapes: P.rect(35, 30, 65, 50) }; // 32 m tall, inset 31 m from sides
const tallBox = { id: uid(), name: 'Too Tall', use: 'residential', floors: 16, ftf: 3.2, base: 0, shapes: P.rect(35, 30, 65, 50) }; // 51.2 m > 45 m
const edgeBox = { id: uid(), name: 'Edge Block', use: 'residential', floors: 10, ftf: 3.2, base: 0, shapes: P.rect(5, 7, 25, 27) }; // inside 4m/6m setback, but pokes through 45° sky plane above 15 m!

assert.equal(checkZoningEnvelope([okBox], p.site, p.brief, { skyPlane: true, skyPlaneBaseH: 15, skyPlaneAngle: 45 }).compliant, true);

const chkTall = checkZoningEnvelope([tallBox], p.site, p.brief, { skyPlane: false });
assert.equal(chkTall.compliant, false);
assert.ok(Math.abs(chkTall.maxHeightOverM - 6.2) < 0.1);

const chkEdgeNoSky = checkZoningEnvelope([edgeBox], p.site, p.brief, { skyPlane: false });
assert.equal(chkEdgeNoSky.compliant, true, 'edgeBox is inside vertical setbacks');

const chkEdgeSky = checkZoningEnvelope([edgeBox], p.site, p.brief, { skyPlane: true, skyPlaneBaseH: 15, skyPlaneAngle: 45 });
assert.equal(chkEdgeSky.compliant, false, 'edgeBox must fail 45° sky-exposure plane above 15 m');
assert.ok(chkEdgeSky.violations[0].skyPlaneOut > 100);

console.log('zoning-envelope tests: PASS');
