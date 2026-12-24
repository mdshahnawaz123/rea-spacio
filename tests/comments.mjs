// T-058: Model-pinned comments unit tests + strict zero-leak export isolation checks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const C = await import('../web/js/comments.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign, designHash } = await import('../web/js/metrics.js');
const { toIFC, toDXF3D, toOBJ, toDotBIM } = await import('../web/js/exports.js');
const { buildInteractiveOptionBoardHTML } = await import('../web/js/client-board-html.js');
const { buildOptionBoard } = await import('../web/js/option-board.js');
const { buildTwinPublishBundle } = await import('../web/js/twin-publish.js');
const { buildConceptPackage } = await import('../web/js/concept-package.js');

// 1. Display name strips email
assert.equal(C.sanitizeDisplayName('alice@example.com'), 'alice');
assert.equal(C.sanitizeDisplayName('Sara Al Mansoor'), 'Sara Al Mansoor');

// 2. Project without comments vs with comments keeps every figure & hash identical
const p = newProject('T-058 Comments Test');
p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
const mass = { id: 'b1', name: 'Tower 1', use: 'residential', base: 0, floors: 6, ftf: 3.4, shapes: [{ outer: [[10, 10], [40, 10], [40, 30], [10, 30]], holes: [] }] };
p.alternatives = [{ id: 'a1', name: 'Option 1', masses: [mass] }];
p.activeAlt = 'a1';

const D_before = computeDesign(p, p.alternatives[0]);
const hash_before = designHash(p, p.alternatives[0]);

const CANARY = 'CANARY_SECRET_COMMENT_T058_XYZ';
const c1 = C.addComment(p, {
  altId: 'a1',
  mass,
  worldAt: [25, 20, 10],
  text: CANARY,
  by: 'Nadia',
});
assert.equal(c1.mass, 'b1');
assert.deepEqual(C.commentWorldPos(c1, p.alternatives[0]), [25, 20, 10]);

// Moving the building moves the pin with it
mass.shapes = [{ outer: [[20, 15], [50, 15], [50, 35], [20, 35]], holes: [] }];
assert.deepEqual(C.commentWorldPos(c1, p.alternatives[0]), [35, 25, 10], 'pin moves with building');

// Move back for figure comparison
mass.shapes = [{ outer: [[10, 10], [40, 10], [40, 30], [10, 30]], holes: [] }];

// Replies, done toggle, filtering
C.addReply(p, c1.id, { text: 'CANARY_REPLY_T058', by: 'Omar' });
assert.equal(c1.replies.length, 1);
C.toggleCommentDone(p, c1.id);
assert.equal(c1.done, true);
assert.equal(C.filterComments(p, { altId: 'a1', status: 'open' }).length, 0);
assert.equal(C.filterComments(p, { altId: 'a1', status: 'done' }).length, 1);

// Figures & analysis hash completely unchanged by comments
const D_after = computeDesign(p, p.alternatives[0]);
const hash_after = designHash(p, p.alternatives[0]);
assert.equal(D_after.gfa, D_before.gfa);
assert.equal(D_after.nia, D_before.nia);
assert.equal(D_after.units, D_before.units);
assert.equal(D_after.far, D_before.far);
assert.equal(hash_after, hash_before, 'comments must not invalidate analysis hash');

// 3. Zero-leak canary check across ALL exports & client outputs
const outputs = {
  ifc: toIFC(p, D_after, 'Option 1'),
  dxf: toDXF3D(p, D_after),
  obj: toOBJ(p, D_after),
  dotbim: toDotBIM(p, D_after),
  clientBoardHtml: buildInteractiveOptionBoardHTML(p, [{ alt: p.alternatives[0], D: D_after }]),
  optionBoard: JSON.stringify(buildOptionBoard(p, [{ alt: p.alternatives[0], D: D_after }])),
  twinBundle: JSON.stringify(buildTwinPublishBundle(p, D_after, p.alternatives[0])),
  conceptPkg: JSON.stringify(await buildConceptPackage(p, p.alternatives[0])),
};
for (const [kind, text] of Object.entries(outputs)) {
  assert.equal(text.includes(CANARY), false, `comment leaked into ${kind}`);
  assert.equal(text.includes('CANARY_REPLY_T058'), false, `reply leaked into ${kind}`);
}

// 4. Deleting the building marks comment as "building removed" while keeping it in list
p.alternatives[0].masses = [];
assert.equal(C.isBuildingRemoved(c1, p.alternatives[0]), true);
assert.equal(C.commentWorldPos(c1, p.alternatives[0]), null);
assert.equal(C.listComments(p).length, 1);

// 5. Limits enforced (300 comments, 30 replies, 1000 chars)
const pLim = newProject('Limits');
for (let i = 0; i < 300; i++) C.addComment(pLim, { altId: 'a1', worldAt: [i, 0, 0], text: `Note ${i}`, by: 'A' });
assert.throws(() => C.addComment(pLim, { altId: 'a1', worldAt: [0, 0, 0], text: 'Over limit', by: 'A' }), /limit/i);
for (let i = 0; i < 30; i++) C.addReply(pLim, pLim.comments[0].id, { text: `R${i}`, by: 'B' });
assert.throws(() => C.addReply(pLim, pLim.comments[0].id, { text: 'Over reply', by: 'B' }), /limit/i);
assert.ok(C.commentIssue({ ...pLim.comments[0], text: 'x'.repeat(1001) }));

console.log('comments tests: PASS (incl. 8 export zero-leak canary checks)');
