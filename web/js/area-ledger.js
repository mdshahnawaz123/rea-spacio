// The three areas people mix up: GFA (what the plot limit counts), total built-up area, and what can be sold.
// Definitions: Dubai Building Code, English, 2021 edition. GFA A.5.2.1 and Table A.3; built-up area A.5.2.2.
// The code does not define a sellable area, so that one is a stated concept assumption. Only what the design holds is
// added up: balconies count when they are part of the building, not when the 3D view merely suggests them.
import * as P from './poly.js';
import { buildingParts, detailsOf, floorUse } from './parametric.js';
import { hasFacadeSystem } from './facade-system.js';

export const CODE = 'Dubai Building Code 2021';

/** [outside the walls, of those at homes, cut back into the building: inside its floor plate, so GFA and net area hold them already] */
function balconyAreas(m) {
  if (hasFacadeSystem(m) ? false : !m.details || !detailsOf(m).balconies) return [0, 0, 0];
  let all = 0, homes = 0; const parts = buildingParts(m);
  for (const b of parts.balconies) { const a = b.w * b.d; all += a; if (floorUse(m, b.floor ?? 1) === 'residential') homes += a; }
  return [all, homes, parts.rails.reduce((t, r) => t + (r.recessed ? r.w * r.back : 0), 0)];
}

/** D: a design being computed (masses with floorData, gross, gfa, nia, parking). Areas in m². */
export function areaLedger(D) {
  let parking = 0, inside = 0, balconies = 0, homeBalconies = 0, recessed = 0;
  for (const x of D.masses || []) {
    for (const f of x.floorData || []) { if (f.use === 'parking') parking += x.area; else inside += f.nia; }
    const [all, homes, back] = balconyAreas(x.m); balconies += all; homeBalconies += homes; recessed += back;
  }
  const levels = D.parking?.basements, basement = !levels ? 0 : Number.isFinite(levels) ? levels * P.regionArea(D.parking.layout.region) : null;
  const gfa = (D.gross || 0) - parking;
  const bua = basement === null ? null : D.gross + basement + balconies;
  return {
    gfa, counted: D.gfa, parking, basement, basementLevels: Number.isFinite(levels) ? levels : null, balconies, bua, inside, homeBalconies, sellable: inside + homeBalconies, ...(recessed ? { recessed } : {}),
    sources: { gfa: `${CODE}, A.5.2.1 and Table A.3`, bua: `${CODE}, A.5.2.2`, sellable: 'Concept assumption: net area inside homes and other lettable space, plus private balconies. The code does not define it.' },
    notes: [
      'Lift shafts above the ground floor, ducts and plant rooms are not drawn separately, so they are still inside the GFA and built-up area; the code leaves shafts out of both.',
      ...(recessed ? [`Balconies cut into the building (${Math.round(recessed)} m²) stand inside the floor plate, so the GFA and the net area still count them; the code leaves balconies out of the GFA.`] : []),
      ...(balconies || recessed ? [] : ['No balconies are part of this design, so none are counted.']),
      ...(basement === null ? ['The parking does not fit, so the basement and the built-up area are not known.'] : []),
    ],
  };
}

// ---- A built-up area figure turned into GFA. Concept assumptions, shown to the person and replaceable by their own share.
export const BUA_ASSUMED = { net: 85, bay: 32, balcony: 8 }; // % of GFA inside homes, m² of covered parking per bay with its aisle, balconies in % of GFA
/**
 * Share of a total built-up area that is GFA. mix: [{ share, area, bays }] (homes by type); shops: % of GFA that is retail.
 * Built-up area = GFA + covered parking + balconies, with every bay covered. Villas keep their cars in the open.
 */
export function gfaShareOfBuiltUp({ mix = [], visitors = 0, shops = 0, shopArea = 0, villas = false }) {
  const q = BUA_ASSUMED, total = mix.reduce((t, k) => t + k.share, 0);
  let parking = 0;
  if (!villas && total > 0) {
    const size = mix.reduce((t, k) => t + k.share * k.area, 0) / total, bays = mix.reduce((t, k) => t + k.share * k.bays, 0) / total;
    if (size > 0) parking = (1 - shops / 100) * (q.net / 100 / size) * bays * (1 + visitors / 100) * q.bay;
    if (shopArea > 0) parking += (shops / 100 / shopArea) * q.bay;
  }
  return 1 / (1 + parking + q.balcony / 100);
}
