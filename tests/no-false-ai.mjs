// Nothing may claim an AI answer, a grade or "0 fails" that was not worked out: these texts were once shown with AI switched off.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const app = fs.readFileSync(new URL('../web/js/app.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../web/app.html', import.meta.url), 'utf8');
for (const bad of ['A+ Optimal', '(96/100)', '(84/100)', '· 0 Fails', 'engineeringBonus', '>0 Code Fails', 'AI Feasibility Audit complete', 'AI Architectural Render complete', '0 code failures']) assert.ok(!app.includes(bad), `"${bad}" is back`);
for (const k of ['check.title', 'redraw.built_in', 'pic.filter']) assert.ok(app.includes(k), `${k}: the answer without AI says so`);
console.log('no-false-ai: ok');
