const fs = require('fs');
const { execSync } = require('child_process');

const files = fs.readdirSync('tests').filter(f => f.endsWith('.mjs') && f !== 'vendor-loader.mjs');
console.log('Total .mjs suites to run:', files.length);

let passed = 0, failed = 0;
const failures = [];

for (const file of files) {
  try {
    execSync(`node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/${file}`, { stdio: 'pipe' });
    passed++;
  } catch (err) {
    failed++;
    failures.push({ file, err: err.stderr?.toString() || err.stdout?.toString() || err.message });
  }
}

console.log(`\n========================================`);
console.log(`Baseline JS Results: ${passed} passed, ${failed} failed out of ${files.length}`);
console.log(`========================================`);
for (const f of failures) {
  console.log(`\n--- FAIL: ${f.file} ---`);
  console.log(f.err);
}

if (failed > 0) {
  process.exit(1);
}
