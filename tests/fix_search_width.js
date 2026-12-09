const fs = require('fs');
const path = 'C:/3EH/rea_spacio/web/css/spacio.css';
let css = fs.readFileSync(path, 'utf8');

css = css.replace(
  /\.search-location-box\s*\{[\s\S]*?flex-shrink:\s*\d+[\s\S]*?\}/g,
  `.search-location-box {
  display: flex !important;
  align-items: center !important;
  background: #f8fafc !important;
  border-radius: 8px !important;
  border: 1px solid #e2e8f0 !important;
  padding: 2px 4px 2px 8px !important;
  height: 30px !important;
  width: 175px !important;
  min-width: 175px !important;
  box-sizing: border-box !important;
  flex-shrink: 0 !important;
}`
);

fs.writeFileSync(path, css, 'utf8');
console.log('Fixed search-location-box flex-shrink and width');
