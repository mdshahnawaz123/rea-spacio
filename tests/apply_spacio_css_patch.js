const fs = require('fs');

const path = 'C:/3EH/rea_spacio/web/css/spacio.css';
let css = fs.readFileSync(path, 'utf8');

// 1. Prepend universal display: none rule if not present
if (!css.includes('Universal display: none honor')) {
  css = `/* Universal display: none honor */
[style*="display: none"],
[style*="display:none"] {
  display: none !important;
}

` + css;
}

// 2. Fix floating-drawer display
css = css.replace(
  /\/\* Floating Drawers \*\/\r?\n\.floating-drawer\s*\{[\s\S]*?animation:\s*drawerSlideIn[\s\S]*?\}/,
  `/* Floating Drawers */
.floating-drawer {
  position: absolute !important;
  top: 76px !important;
  left: 68px !important;
  background: #ffffff !important;
  border-radius: 12px !important;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.16) !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  z-index: 60 !important;
  max-height: calc(100vh - 100px) !important;
  overflow: hidden !important;
  display: flex;
  flex-direction: column !important;
  animation: drawerSlideIn 0.18s cubic-bezier(0.16, 1, 0.3, 1) !important;
}

.floating-drawer[style*="display: none"],
.floating-drawer[style*="display:none"] {
  display: none !important;
}

.floating-drawer[style*="display: flex"] {
  display: flex !important;
}`
);

// 3. Fix top-transform-toolbar display
css = css.replace(
  /\/\* Top CAD Transform Toolbar \*\/\r?\n\.top-transform-toolbar\s*\{[\s\S]*?border:\s*1px solid rgba\(255,\s*255,\s*255,\s*0\.15\) !important;\r?\n\}/,
  `/* Top CAD Transform Toolbar */
.top-transform-toolbar {
  position: absolute !important;
  top: 76px !important;
  left: 50% !important;
  transform: translateX(-50%) !important;
  background: rgba(17, 24, 39, 0.95) !important;
  backdrop-filter: blur(12px) !important;
  border-radius: 9999px !important;
  padding: 4px 10px !important;
  display: flex;
  align-items: center !important;
  gap: 3px !important;
  z-index: 50 !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35) !important;
  border: 1px solid rgba(255, 255, 255, 0.15) !important;
}

.top-transform-toolbar[style*="display: none"],
.top-transform-toolbar[style*="display:none"] {
  display: none !important;
}

.top-transform-toolbar[style*="display: flex"] {
  display: flex !important;
}`
);

// 4. Fix building-bottom-ribbon display
css = css.replace(
  /\/\* Bottom Building Proposal Action Ribbon \*\/\r?\n\.building-bottom-ribbon\s*\{[\s\S]*?pointer-events:\s*none !important;\r?\n\}/,
  `/* Bottom Building Proposal Action Ribbon */
.building-bottom-ribbon {
  position: absolute !important;
  bottom: 38px !important;
  left: 24px !important;
  right: 24px !important;
  display: flex;
  justify-content: space-between !important;
  align-items: center !important;
  z-index: 45 !important;
  pointer-events: none !important;
}

.building-bottom-ribbon[style*="display: none"],
.building-bottom-ribbon[style*="display:none"] {
  display: none !important;
}

.building-bottom-ribbon[style*="display: flex"] {
  display: flex !important;
}`
);

// 5. Fix master-scene-banner display
css = css.replace(
  /\/\* Master Scene Banner \*\/\r?\n\.master-scene-banner\s*\{[\s\S]*?box-shadow:\s*0 4px 16px rgba\(16,\s*185,\s*129,\s*0\.35\) !important;\r?\n\}/,
  `/* Master Scene Banner */
.master-scene-banner {
  position: absolute !important;
  top: 70px !important;
  left: 50% !important;
  transform: translateX(-50%) !important;
  background: #10b981 !important;
  color: #ffffff !important;
  padding: 6px 14px !important;
  border-radius: 20px !important;
  display: flex;
  align-items: center !important;
  gap: 12px !important;
  z-index: 55 !important;
  box-shadow: 0 4px 16px rgba(16, 185, 129, 0.35) !important;
}

.master-scene-banner[style*="display: none"],
.master-scene-banner[style*="display:none"] {
  display: none !important;
}

.master-scene-banner[style*="display: flex"] {
  display: flex !important;
}`
);

// 6. Responsive top bar styles
const responsiveRules = `
/* Top Bar Precision Sizing & Responsiveness */
.top-left-section {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  flex-shrink: 1 !important;
  min-width: 0 !important;
}

.top-right-section {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  flex-shrink: 0 !important;
}

.pinned-metrics-row {
  display: flex !important;
  align-items: center !important;
  gap: 4px !important;
  flex-shrink: 1 !important;
}

.search-location-box {
  display: flex !important;
  align-items: center !important;
  background: #f8fafc !important;
  border-radius: 8px !important;
  border: 1px solid #e2e8f0 !important;
  padding: 2px 4px 2px 8px !important;
  height: 30px !important;
  max-width: 170px !important;
  box-sizing: border-box !important;
  flex-shrink: 1 !important;
}

.search-location-box input {
  border: none !important;
  outline: none !important;
  font-size: 11px !important;
  color: #1e293b !important;
  width: 95px !important;
  background: transparent !important;
}

.btn-search {
  background: #2563eb !important;
  color: #fff !important;
  border: none !important;
  border-radius: 5px !important;
  padding: 3px 8px !important;
  font-size: 10.5px !important;
  font-weight: 600 !important;
  cursor: pointer !important;
}

.view-mode-pill {
  background: #2563eb !important;
  color: #fff !important;
  font-weight: 600 !important;
  font-size: 11px !important;
  padding: 5px 10px !important;
  border-radius: 6px !important;
  border: none !important;
  cursor: pointer !important;
  white-space: nowrap !important;
  flex-shrink: 0 !important;
  box-shadow: 0 2px 6px rgba(37, 99, 235, 0.25) !important;
}
`;

if (!css.includes('Top Bar Precision Sizing & Responsiveness')) {
  css += '\n' + responsiveRules;
}

fs.writeFileSync(path, css, 'utf8');
console.log('Successfully patched spacio.css');
