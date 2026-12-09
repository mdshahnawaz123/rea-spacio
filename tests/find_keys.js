const fs = require('fs');
const lines = fs.readFileSync('web/js/app.js', 'utf8').split('\n');
lines.forEach((l, i) => {
  if (l.includes('localStorage') && (l.includes('key') || l.includes('gemini') || l.includes('claude') || l.includes('spacio_ai'))) {
    console.log(i + 1, l.trim());
  }
});
