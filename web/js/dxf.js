// Minimal DXF (R12 ASCII) writer: layers, lines, polylines, 3D faces and text. Opens in AutoCAD,
// BricsCAD, Rhino, Revit and QGIS.
// R12 files are read byte by byte in the reader's own code page, so every character past plain ASCII is written as the
// CAD escape \U+XXXX, which CAD programs turn back into the character. Dashes, dots between words and the times sign
// have a plain spelling and use it, so those labels read right in any reader.
const PLAIN = { '–': '-', '—': '-', '−': '-', '·': '-', '×': 'x', '’': "'", '‘': "'", '“': '"', '”': '"', '≤': '<=', '≥': '>=', '±': '%%p', '\u00a0': ' ' };
export const dxfText = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[–—−·×’‘“”≤≥±\u00a0]/g, (c) => PLAIN[c]).replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
export class DXF {
  constructor() { this.layers = new Map(); this.ents = []; }
  layer(name, color = 7) { if (!this.layers.has(name)) this.layers.set(name, color); return name; }
  line(a, b, layer = '0') { this.layer(layer); this.ents.push(['LINE', layer, `10\n${r(a[0])}\n20\n${r(a[1])}\n30\n${r(a[2] || 0)}\n11\n${r(b[0])}\n21\n${r(b[1])}\n31\n${r(b[2] || 0)}`]); }
  circle(x, y, rad, layer = '0', z = 0) { this.layer(layer); this.ents.push(['CIRCLE', layer, `10\n${r(x)}\n20\n${r(y)}\n30\n${r(z)}\n40\n${r(rad)}`]); }
  poly(pts, closed, layer = '0', z = 0) {
    if (pts.length < 2) return;
    this.layer(layer);
    let s = `66\n1\n10\n0\n20\n0\n30\n${z}\n70\n${closed ? 1 : 0}`;
    for (const p of pts) s += `\n0\nVERTEX\n8\n${layer}\n10\n${r(p[0])}\n20\n${r(p[1])}\n30\n${z}`;
    s += `\n0\nSEQEND\n8\n${layer}`;
    this.ents.push(['POLYLINE', layer, s]);
  }
  face(a, b, c, d, layer = '0') {
    this.layer(layer); d = d || c;
    const v = (q, i) => `1${i}\n${r(q[0])}\n2${i}\n${r(q[1])}\n3${i}\n${r(q[2])}`;
    this.ents.push(['3DFACE', layer, [v(a, 0), v(b, 1), v(c, 2), v(d, 3)].join('\n')]);
  }
  /** align: 0 left, 1 centre, 2 right; valign: 0 baseline, 2 middle. */
  text(x, y, s, h = 1, layer = '0', rot = 0, align = 0, valign = 0) {
    this.layer(layer);
    const t = dxfText(s);
    this.ents.push(['TEXT', layer, `10\n${r(x)}\n20\n${r(y)}\n30\n0\n40\n${h}\n1\n${t}\n50\n${rot}\n7\nSTANDARD${align || valign ? `\n72\n${align}\n11\n${r(x)}\n21\n${r(y)}\n31\n0\n73\n${valign}` : ''}`]);
  }
  toString() {
    let s = '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$DWGCODEPAGE\n3\nANSI_1252\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n';
    s += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${this.layers.size + 1}\n0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS\n`;
    for (const [n, c] of this.layers) if (n !== '0') s += `0\nLAYER\n2\n${n}\n70\n0\n62\n${c}\n6\nCONTINUOUS\n`;
    // a text style on a font that has the square, accents and Arabic letters
    s += '0\nENDTAB\n0\nTABLE\n2\nSTYLE\n70\n1\n0\nSTYLE\n2\nSTANDARD\n70\n0\n40\n0\n41\n1\n50\n0\n71\n0\n42\n1\n3\narial.ttf\n4\n\n';
    s += '0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';
    for (const [type, layer, body] of this.ents) s += `0\n${type}\n8\n${layer}\n${body}\n`;
    s += '0\nENDSEC\n0\nEOF\n';
    return s;
  }
}
const r = (v) => Math.round(v * 1000) / 1000;
