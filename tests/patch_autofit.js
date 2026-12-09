const fs = require('fs');
const path = 'C:/3EH/rea_spacio/web/css/spacio.css';
let css = fs.readFileSync(path, 'utf8');

const autoFit = `
/* Top Bar Auto-Fit Compact Spacing */
.spacio-top-bar {
  overflow: hidden !important;
}

.top-left-section {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  flex: 1 1 auto !important;
  min-width: 0 !important;
  overflow: hidden !important;
}

.top-right-section {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  flex-shrink: 0 !important;
  margin-left: 8px !important;
}

.project-pill {
  max-width: 140px !important;
  flex-shrink: 1 !important;
}

.pname-input {
  max-width: 100px !important;
}

.pinned-metrics-row {
  display: flex !important;
  align-items: center !important;
  gap: 3px !important;
  flex-shrink: 1 !important;
}

.metric-pill {
  padding: 2px 6px !important;
  font-size: 11px !important;
  white-space: nowrap !important;
}

.search-location-box {
  width: 160px !important;
  min-width: 140px !important;
  flex-shrink: 0 !important;
}

.search-location-box input {
  width: 90px !important;
}

.alts-container {
  display: flex !important;
  align-items: center !important;
  gap: 3px !important;
  flex-shrink: 0 !important;
}

.alts-container .alt {
  padding: 3px 8px !important;
  height: 26px !important;
  font-size: 11px !important;
}
`;

if (!css.includes('Top Bar Auto-Fit Compact Spacing')) {
  css += '\n' + autoFit;
  fs.writeFileSync(path, css, 'utf8');
  console.log('Appended autoFit rule to spacio.css');
}
