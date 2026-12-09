// Minimal DXF (R12 ASCII) writer: layers, lines, polylines, 3D faces and text. Opens in AutoCAD,
// BricsCAD, Rhino, Revit and QGIS.
export class DXF {
  constructor() { this.layers = new Map(); this.ents = []; }
  layer(name, color = 7) { if (!this.layers.has(name)) this.layers.set(name, color); return name; }
  line(a, b, layer = '0') { this.layer(layer); this.ents.push(['LINE', layer, `10\n${a[0]}\n20\n${a[1]}\n30\n${a[2] || 0}\n11\n${b[0]}\n21\n${b[1]}\n31\n${b[2] || 0}`]); }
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
  text(x, y, s, h = 1, layer = '0', rot = 0, align = 0) {
    this.layer(layer);
    const t = String(s).replace(/[\r\n]+/g, ' ');
    this.ents.push(['TEXT', layer, `10\n${r(x)}\n20\n${r(y)}\n30\n0\n40\n${h}\n1\n${t}\n50\n${rot}${align ? `\n72\n${align}\n11\n${r(x)}\n21\n${r(y)}\n31\n0` : ''}`]);
  }
  toString() {
    let s = '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n';
    s += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${this.layers.size + 1}\n0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS\n`;
    for (const [n, c] of this.layers) if (n !== '0') s += `0\nLAYER\n2\n${n}\n70\n0\n62\n${c}\n6\nCONTINUOUS\n`;
    s += '0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';
    for (const [type, layer, body] of this.ents) s += `0\n${type}\n8\n${layer}\n${body}\n`;
    s += '0\nENDSEC\n0\nEOF\n';
    return s;
  }
}
const r = (v) => Math.round(v * 1000) / 1000;
