const fs = require('fs');
const path = 'C:/3EH/rea_spacio/web/css/spacio.css';
let css = fs.readFileSync(path, 'utf8');

const rule = `
/* Presentation Mode: Clean full-bleed architectural showcase */
body.spacio-presentation-mode .spacio-dark-dock,
body.spacio-presentation-mode #top-transform-toolbar,
body.spacio-presentation-mode #bottom-dock-container,
body.spacio-presentation-mode .bottom-dock-container,
body.spacio-presentation-mode .cad-annotations-overlay,
body.spacio-presentation-mode #right-ribbon,
body.spacio-presentation-mode .spacio-right-ribbon,
body.spacio-presentation-mode #welcome-modal,
body.spacio-presentation-mode .welcome-card,
body.spacio-presentation-mode #plot-callout-tooltip,
body.spacio-presentation-mode .building-bottom-ribbon,
body.spacio-presentation-mode .floating-drawer {
  display: none !important;
}
`;

if (!css.includes('body.spacio-presentation-mode')) {
  css += '\n' + rule;
  fs.writeFileSync(path, css, 'utf8');
  console.log('Added presentation mode rule to spacio.css');
}
