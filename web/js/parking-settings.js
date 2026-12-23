import { allocationSettings } from './parking-allocation.js';

export const surfaceSettingKeys=['bay_w','bay_l','aisle_w','layout_angle','layout_style','boundary_setback','accessible_bays','ev_bays','accessible_width','accessible_aisle'];

export function surfaceSettings(defaults,overrides) {
  if(overrides==null)return defaults;
  if(typeof overrides!=='object'||Array.isArray(overrides)||Object.keys(overrides).some(k=>!surfaceSettingKeys.includes(k)))throw new Error('Unknown surface-area setting.');
  const p={...defaults,...overrides};
  if(!['legacy','joined','optimized','island','grid'].includes(p.layout_style)||[p.bay_w,p.bay_l,p.aisle_w].some(v=>!Number.isFinite(v)||v<1||v>20)||!Number.isFinite(p.boundary_setback)||p.boundary_setback<0||p.boundary_setback>20||p.layout_angle!=null&&(!Number.isFinite(p.layout_angle)||Math.abs(p.layout_angle)>360))throw new Error('Use bay/aisle dimensions 1–20 m, inset 0–20 m and angle −360 to 360°.');
  allocationSettings(p);
  return p;
}
