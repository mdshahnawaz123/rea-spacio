import { regionArea, union } from './poly.js';
// Explicit concept assumptions in AED. No market data or AI inference.
export const FEASIBILITY_DEFAULTS = { wall_pct: 3, parking_gfa_pct: 100,
  build_cost: 4500, basement_cost: 2200, surface_parking_cost:250, sale_price: 12000, land_cost: 0,
  soft_pct: 12, contingency_pct: 10 };
export const FEASIBILITY_FIELDS = [
  ['wall_pct', 'External wall allowance', '% of gross', 0.5],
  ['parking_gfa_pct', 'Above-ground parking in GFA', '%', 1],
  ['build_cost', 'Above-ground construction', 'AED/m² gross', 100],
  ['basement_cost', 'Basement construction', 'AED/m²', 100],
  ['surface_parking_cost', 'Surface parking paving allowance', 'AED/m² bays and aisles', 50],
  ['sale_price', 'Sale value', 'AED/m² NIA', 100],
  ['land_cost', 'Land cost', 'AED', 100000],
  ['soft_pct', 'Soft costs', '% construction', 1],
  ['contingency_pct', 'Contingency', '% construction', 1],
];
export function feasibility(project, D) {
  const f = { ...FEASIBILITY_DEFAULTS, ...project.feasibility };
  const basementArea = Number.isFinite(D.parking.basements) ?
    D.parking.basements * regionArea(D.parking.layout.region) : null;
  const surfaceParkingArea=regionArea(union([...(D.parking.surface?.bays||[]),...(D.parking.surface?.aisles||[]),...(D.parking.surface?.accessAisles||[])]));
  const surfaceParkingCost=surfaceParkingArea*f.surface_parking_cost;
  const landscapeCost = D.landscape?.cost || 0; // on the user's landscape rates; 0 when there is no landscape
  const construction = basementArea === null ? null : D.gross * f.build_cost + basementArea * f.basement_cost + surfaceParkingCost + landscapeCost;
  const totalCost = construction === null ? null : construction * (1 + (f.soft_pct + f.contingency_pct) / 100) + f.land_cost;
  const revenueArea = D.masses.flatMap(x=>x.floorData||[{use:x.m.use,nia:x.nia}]).filter(x=>x.use!=='parking').reduce((t,x)=>t+x.nia,0);
  const revenue = revenueArea * f.sale_price;
  const profit = totalCost === null ? null : revenue - totalCost;
  return { basementArea, surfaceParkingArea, surfaceParkingCost, landscapeCost, construction, totalCost, revenue, profit,
    margin: revenue && profit !== null ? 100 * profit / revenue : null,
    breakEven: revenueArea && totalCost !== null ? totalCost / revenueArea : null };
}
