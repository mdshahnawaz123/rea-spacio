// Export: every format on one screen, one plain line each, Revit first. app.js does the work (bindExport); this file only writes the screen.
import { H } from './util.js';
import { tr } from './i18n.js';

/** key, title, line, cost: 1 = one credit on the web version, 0 = free, 'pair' = one credit when Revit is connected. id: the button's old name. */
export const EXPORTS = [
  ['revit', 'Into Revit', 'Three ways. The direct link makes real Revit walls, floors, doors and rooms; it needs our free add-in on a Windows PC.', [
    ['send-revit', 'Send to Revit', 'Straight into the open Revit project, through the free add-in REA for Revit.', 'pair'],
    ['ifc', 'IFC model', 'Open or link it in Revit, Archicad and other BIM programs. {ifc}', 1, 'btn-export-ifc'],
    ['revit', 'File for the Revit add-in', 'The same design as a file, for a PC that is not online. The add-in reads it.', 1],
  ]],
  ['plans', 'Drawings', '', [
    ['sheets', 'Drawing sheets (PDF, SVG, DXF)', 'A3 sheets with plans, sections and elevations. Look at them first, then download.', 0, 'btn-export-sheets'],
    ['drawings-dxf', 'DXF 2D plans', 'All drawing sheets as lines on named layers, for AutoCAD or as a link under a Revit plan.', 1],
  ]],
  ['tables', 'Tables', '', [
    ['xlsx', 'Excel', 'Areas, floors, homes, checks and study results.', 1, 'btn-export-xlsx'],
    ['datasheet', 'Planning data sheet (CSV)', 'Plot, areas, FAR, height, homes by type and parking.', 1],
    ['costplan', 'Cost plan (CSV)', 'Quantities by building element, priced where you entered a price.', 1],
  ]],
  ['models', '3D models', '', [
    ['dxf', 'DXF 3D model', 'The volumes as 3D faces, by layer. Not for plans: use DXF 2D plans.', 1, 'btn-export-dxf'],
    ['3dm', 'Rhino (.3dm)', 'Closed solids on layers by use, with floor outlines and plot.', 1, 'btn-export-3dm'],
    ['obj', 'OBJ', 'A mesh for SketchUp, Blender and rendering programs.', 1, 'btn-export-obj'],
    ['bim', 'dotBIM (.bim)', 'An open mesh format with element data.', 1, 'btn-export-dotbim'],
    ['d5-sync', 'D5 Render (.glb)', 'For D5 Render, with separate materials; can stay in step.', 0, 'btnD5Sync'],
  ]],
  ['show', 'Pictures and clients', '', [
    ['png', 'Large picture (PNG)', 'This view, 2560 x 1600, with sun and shadows.', 1],
    ['client-board-html', 'Options page for the client (.html)', 'One file with all designs that opens in any browser.', 1, 'btnClientBoardHtml'],
  ]],
  ['other', 'ArchiTwin Hub and backup', '', [
    ['twin-publish', 'Publish to ArchiTwin Hub', 'Sends this design to your ArchiTwin Hub.', 0, 'btnTwinPublish'],
    ['concept', 'Concept package for ArchiTwin Hub', 'This design as a checked file (.concept.json).', 1],
    ['json', 'Project file (backup)', 'The whole project with all designs, to keep or to open again here.', 0, 'btn-export-json'],
  ]],
];
export const exportCost = (k) => EXPORTS.flatMap((g) => g[3]).find((r) => r[0] === k)?.[3] ?? 1;

export function exportScreen({ design, ifc, name }) {
  return `<p class="ex-sub">${H(tr('export.of', 'The design in view: {n}', { n: design || '–' }))}</p>${EXPORTS.map(([g, title, line, list]) => `<section class="ex-group ex-${g}"><h3>${H(tr(`export.g_${g}`, title))}</h3>${line ? `<p>${H(tr(`export.g_${g}_d`, line))}</p>` : ''}
    ${list.map(([k, t, d, cost, id]) => { const kk = k.replace(/-/g, '_'); return `<button type="button" class="ex-row" data-x="${k}"${id ? ` id="${id}"` : ''}${cost === 1 ? ' data-cost="1"' : cost === 'pair' ? ' data-cost="pair"' : ''}><b>${H(tr(`export.x_${kk}`, t))}</b><span${k === 'ifc' ? ' id="ifcExportSummary"' : ''}>${H(tr(`export.x_${kk}_d`, d, { ifc }))}</span></button>`; }).join('')}</section>`).join('')}
    <section class="ex-group"><h3>${H(tr('export.team', 'Your name'))}</h3><p>${H(tr('export.you', 'Colleagues in this project see you as {n}.', { n: name }))} <button type="button" class="btn sm" id="myName">${H(tr('export.change_name', 'Change name'))}</button></p></section>`;
}
