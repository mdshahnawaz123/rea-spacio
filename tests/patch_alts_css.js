const fs = require('fs');
const path = 'C:/3EH/rea_spacio/web/css/spacio.css';
let css = fs.readFileSync(path, 'utf8');

const extra = `
/* Hide legacy 2023 REA floating metric pins */
#metricPins {
  display: none !important;
}

/* Sketches / Alternatives Pill Selector */
.alts-container {
  display: flex !important;
  align-items: center !important;
  gap: 4px !important;
  margin-left: 4px !important;
}

.alts-container .alt {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  padding: 4px 10px !important;
  border-radius: 6px !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  background: #f1f5f9 !important;
  color: #334155 !important;
  border: 1px solid #e2e8f0 !important;
  cursor: pointer !important;
  white-space: nowrap !important;
  height: 28px !important;
  box-sizing: border-box !important;
}

.alts-container .alt.on {
  background: #0f172a !important;
  border-color: #0f172a !important;
  color: #ffffff !important;
}

.alts-container .alt .dot {
  width: 6px !important;
  height: 6px !important;
  border-radius: 50% !important;
  background: #10b981 !important;
}

.alts-container .alt .dot.bad {
  background: #ef4444 !important;
}

.alts-container #newAlt {
  display: flex !important;
  align-items: center !important;
  gap: 4px !important;
  padding: 4px 8px !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  background: transparent !important;
  color: #64748b !important;
  border: 1px dashed #cbd5e1 !important;
  border-radius: 6px !important;
  cursor: pointer !important;
  height: 28px !important;
  box-sizing: border-box !important;
  white-space: nowrap !important;
}

.alts-container #newAlt:hover {
  background: #f8fafc !important;
  color: #0f172a !important;
  border-color: #94a3b8 !important;
}
`;

if (!css.includes('#metricPins')) {
  css += '\n' + extra;
  fs.writeFileSync(path, css, 'utf8');
  console.log('Appended extra rules to spacio.css');
} else {
  console.log('Already has #metricPins rule');
}
