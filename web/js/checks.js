// Live code checks against the project's rule set and brief.
import * as P from './poly.js';
import { landscapeChecks } from './landscape.js';
import { structureScreen } from './structure.js';
import { accessibleRoutes } from './accessibility.js';
import { modulePlanUnits } from './module-fit.js';
import { BEDROOM_RULE, LEFTOVER_RULE, CHOSEN_RULE } from './check-words.js';
import { editIssues, reasonText } from './plan-edits.js';
import { planChecks, balconyCheck } from './plan-checks.js';
import { UNIT_TYPES, RULE_PRESETS } from './model.js';
import { parkingShares, dbcSideSetback } from './code-rules.js';
import { stairsNeeded, insideWalk, oneStairWalk } from './exits.js';

const fmt = (v, d = 1) => (v == null || !isFinite(v) ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));

/** Rounding only, metres: a figure shown as over the limit is never called met. */
const SLACK = 0.05;

export function runChecks(project, D) {
  const b = project.brief, r = project.rules;
  const out = [];
  const add = (group, rule, limit, value, ok, note = '') => out.push({ group, rule, limit, value, ok, status: ok === null ? 'na' : ok ? 'ok' : 'fail', note });
  const has = D.masses.length > 0;
  // two buildings often share a name: `where` says which one a row means, "Building (2)" for the second one
  const names = new Map(), times = {};
  for (const x of D.masses) { const n = x.m.name || 'Building'; times[n] = (times[n] || 0) + 1; names.set(x.m.id, times[n] > 1 ? `${n} (${times[n]})` : n); }
  const mark = (id, from) => { for (let i = from; i < out.length; i++) out[i].where = names.get(id); };
  // says which buildings the last row is about: the masses of `list` (each once), or ready-made words
  const about = (list) => { const c = out[out.length - 1]; if (c.status !== 'fail' || !list?.length) return; const n = [...new Set(list.map((x) => (typeof x === 'string' ? x : names.get((x.m || x).id))))]; c.where = n.length > 4 ? `${n.slice(0, 4).join(', ')} +${n.length - 4}` : n.join(', '); };
  for(const x of D.masses){const from=out.length;if(x.roofSpace){const r=x.roofSpace;add('Roof spaces',(x.m.name||'Building')+' headroom envelope',`clear height ≥ ${fmt(r.minimum,2)} m`,r.valid?`${fmt(r.area,1)} m² candidate area`:r.issue,r.valid,'Projected core reservations and declared vertical lining/floor allowances only; excluded from floor totals.');add('Roof spaces',(x.m.name||'Building')+' access and use','roof-level access and use reviewed','Not reviewed',null,'No detailed stairs, egress, habitable-room layout or authority measurement assessment.');}mark(x.m.id,from);}
  for(const x of D.masses){const from=out.length;if(x.roofSpace?.layout){const l=x.roofSpace.layout;add('Roof spaces',(x.m.name||'Building')+' concept room fit','rooms fit headroom and core reservations',l.valid?`${l.rooms.length} rooms · ${fmt(l.unusedArea,1)} m² unallocated`:l.issue,l.valid,'Geometric fit only; circulation may meet a projected core but detailed stair access and habitable use remain unverified.');}mark(x.m.id,from);}
  for(const x of D.masses){const from=out.length;if(x.roofSpace?.layout?.rooms.length){const l=x.roofSpace.layout;add('Roof spaces',(x.m.name||'Building')+' projected-core plan connection','each room door connects through the plan network to a projected core',`${l.connectedRooms}/${l.rooms.length} plan-connected`,l.disconnectedRooms===0,'Plan adjacency only; projected cores do not establish a stair landing, egress route, clearance or access approval.');}mark(x.m.id,from);}
  for(const x of D.masses){const from=out.length;if(x.floorData.length>1&&x.shaftContinuity&&!x.m.homePlan){const c=x.shaftContinuity;add('Vertical access',(x.m.name||'Building')+' continuous shaft reservation','each top core has a common footprint through all floors',`${c.continuousTopCores}/${c.topCores} top cores · ${fmt(c.area,2)} m² common`,c.topCores>0&&c.continuousTopCores===c.topCores,'Common plan intersection within this building only; overlap above 0.01 m² is a screening threshold, not usable stair/lift size. Shifted cores need designed transfers. Stacked buildings, landings, roof access and egress remain unverified.');}mark(x.m.id,from);}
  for(const x of D.masses){const from=out.length;if(x.stairs?.length){const bad=x.stairs.filter(s=>!s.valid);add('Vertical access',(x.m.name||'Building')+' concept dogleg stair fit','enabled stairs fit both floor reservations',`${x.stairs.length-bad.length}/${x.stairs.length} flights pairs fit`,bad.length===0,'Configured flight widths, landings, goings and maximum risers; 0.15 m concept walls/gap. '+bad.map(s=>`L${s.floor}: ${s.issue}`).join(' ')+' No overhead clearance, doors, handrails, structural, fire or accessible-route validation; roof extensions require explicit opt-in and reservation; no basement connection.');}mark(x.m.id,from);}
  for(const x of D.masses){const from=out.length;if(x.stairHeadroom){const h=x.stairHeadroom;add('Vertical access',(x.m.name||'Building')+' represented stair overhead clearance','concept screening target ≥ 2.10 m',h.minimum==null?'No overhead solid measured':`${fmt(h.minimum,2)} m minimum${h.roofIncluded?'':' · pitched roof excluded'}`,h.minimum!=null&&h.minimum<2.1-.001?false:null,h.scope+' Target is an implementation assumption, not a verified authority rule. A non-failing result remains review-required because unmodelled obstructions are not checked.');}mark(x.m.id,from);}
  if(D.unitProgram?.configured) {
    const u=D.unitProgram;
    add('Programme','Residential mix share bounds','all generated shares within configured bounds',u.total?`${u.outsideShare} type(s) outside bounds`:'no homes',u.total?u.outsideShare===0:null,'Concept programme target; geometry and integer counts can prevent a match.');
    add('Programme','Residential unit size bounds','all measured homes within configured type sizes',u.total?`${u.outsideSize} home(s) outside bounds`:'no homes',u.total?u.outsideSize===0:null,'Generated net areas after internal wall offsets, not authority-approved unit sizes.');
  }

  add('Planning', 'Floor area ratio', `≤ ${fmt(b.max_far, 2)}`, fmt(D.far, 2), has ? D.far <= b.max_far + 1e-6 : null);
  add('Planning', 'Site coverage', `≤ ${fmt(b.max_coverage, 0)}%`, `${fmt(D.coverage)}%`, has ? D.coverage <= b.max_coverage + 0.05 : null);
  add('Planning', 'Building height', `≤ ${fmt(b.max_height, 0)} m`, `${fmt(D.height)} m`, has ? D.height <= b.max_height + 1e-6 : null);
  about(D.masses.filter((x) => x.top > b.max_height + 1e-6));
  add('Planning', 'Storeys', `≤ ${b.max_floors}`, String(D.storeys), has ? D.storeys <= b.max_floors : null);
  about(D.masses.filter((x) => x.storeys > b.max_floors));
  const pct = b.target_gfa ? (100 * D.gfa) / b.target_gfa : 0;
  if (b.max_bua > 0) add('Planning', 'Total built-up area', `≤ ${fmt(b.max_bua, 0)} m²`, D.areas?.bua == null ? 'not known: the parking does not fit' : `${fmt(D.areas.bua, 0)} m²`, has ? D.areas?.bua != null && D.areas.bua <= b.max_bua * 1.005 : null, 'GFA with covered parking, basements and balconies (Dubai Building Code 2021, A.5.2.2).');
  add('Planning', 'Target GFA', `${fmt(b.target_gfa, 0)} m² ± 3%`, `${fmt(pct, 1)}%`, has ? Math.abs(pct - 100) <= 3 : null);

  // setbacks: how far a building stands over the line counts, not how much of it
  const line = has ? P.offset(D.buildable, 0.05) : [], over = has ? P.difference(D.footprintRegion, line).filter((q) => P.shapeArea(q) > 0.01) : [], outside = P.regionArea(over);
  const wide = P.regionArea(D.buildable || []) ? over.reduce((t, q) => Math.max(t, ...q.outer.map((pt) => (D.buildable || []).some((b) => P.inShape(pt, b)) ? 0 : Math.min(...(D.buildable || []).map((b) => P.ringDist(pt, b.outer))))), 0) : 0;
  add('Site', 'Setbacks', 'all buildings inside the setback line', over.length ? `${fmt(outside, outside < 1 ? 2 : 0)} m² outside${wide ? `, up to ${fmt(wide, 2)} m over the line` : ''}` : 'inside', has ? !over.length : null);
  if (over.length) about(D.masses.filter((x) => P.regionArea(P.difference(x.m.shapes, line)) > 0.01));
  // site exclusions / utility corridors
  if (project.site?.exclusions && project.site.exclusions.length) {
    const exclRegions = project.site.exclusions
      .map(e => ({ outer: P.ccw(e.plot || e), holes: e.holes || [] }))
      .filter(s => s.outer && s.outer.length >= 3);
    if (exclRegions.length) {
      const exclOverlap = has ? P.regionArea(P.intersect(D.footprintRegion, exclRegions)) : 0;
      add('Site', 'Utility & easement exclusions', 'zero building overlap with recorded corridors',
        exclOverlap < 0.05 ? 'clear' : `${fmt(exclOverlap, 0)} m2 overlap`,
        has ? exclOverlap < 0.05 : null,
        exclOverlap >= 0.05 ? 'Buildings encroach on recorded utility/easement exclusion corridor.' : '');
      about(D.masses.filter((x) => P.regionArea(P.intersect(x.m.shapes, exclRegions)) > 0.02));
    }
  }


  add('Authority', 'Authority and plot conditions review', 'record the applicable approval reference',
    project.compliance?.reference || 'Not reviewed', null, r.preset === 'ibc' ? 'Concept checks only. The building code as adopted by the city or state, local zoning and a fire and accessibility review remain required.' : 'Concept checks only. Dubai Building Code, plot conditions and fire/accessibility review remain required.');

  // what the chosen code asks for and this app does not decide: said, never passed over
  const ask = (group, rule, limit, value, note) => has && out.push({ group, rule, limit, value, ok: null, status: 'unverified', note });
  if (r.preset === 'ibc') ask('Authority', 'Construction type, allowable height and area', 'IBC chapter 5 (Tables 504.3, 504.4 and 506.2)', 'not checked', 'Also not checked under this code: ceiling height (1208.2), egress width (1005), common path of travel (1006.2.1), walls between homes and shops (508), openings near the plot line (705.8), and homes that must be accessible (1108). The construction type decides how many storeys, how much height and how much floor area are allowed, with or without a podium (510.2). This app does not ask for it. Check it before you rely on the number of floors.');
  if (r.preset === 'dbc') {
    ask('Authority', 'Other rules of the Dubai codes', 'Dubai Building Code 2021 and UAE fire code', 'not checked', 'Not checked by this app: clear height of 2.7 m in homes (Table B.4), windows of apartments (10% of the room, B.6.5.2.1), refuse chute and room (B.8.5), preferred bays for electric and shared cars (5%, B.7.2.6.2), bicycle parking (B.7.2.7), width of stairs that are not drawn, and the 2018 text of the fire code.');
    const least1 = Math.min(Number(b.setback_side) || 0, Number(b.setback_rear) || 0), tall = D.masses.filter((x) => least1 < dbcSideSetback(x.storeys) - 1e-6), most = tall.reduce((t, x) => Math.max(t, dbcSideSetback(x.storeys)), 0);
    if (tall.length) ask('Site', 'Side and back setback for this height', `${fmt(most, 2)} m (Dubai Building Code 2021, Table B.1)`, `${fmt(Number(b.setback_side) || 0, 2)} m side, ${fmt(Number(b.setback_rear) || 0, 2)} m back`, "The plot's affection plan comes first (B.4.2.3). Without a setback in it, the code asks for this distance from a neighbour.");
  }
  if (r.preset === 'dbc' || r.preset === 'ibc') {
    const high = D.masses.filter((x) => x.top > r.fire_lift_h && !x.m.wholeHome), none = high.filter((x) => !(x.floorData || []).some((f) => f.layout?.core?.fire));
    if (high.length) ask('Fire & escape', 'Fire-fighting lift', `above ${fmt(r.fire_lift_h)} m`, none.length ? 'none counted' : 'counted in the core, not drawn', `${r.preset === 'dbc' ? 'Dubai Building Code 2021, D.8.3.1.' : 'IBC 403.6.1: two lifts where an occupied floor is more than 120 ft up.'} Its size, lobby and position are not checked.`);
    const slim = D.masses.flatMap((x) => (x.stairs || []).map((q) => ({ x, w: q.width ?? q.settings?.width }))).filter((q) => q.w > 0), least = r.preset === 'dbc' ? 1.2 : 1.118;
    if (slim.length) { const w = Math.min(...slim.map((q) => q.w)); add('Fire & escape', 'Width of the drawn stairs', `≥ ${fmt(least, 2)} m`, `${fmt(w, 2)} m`, w >= least - 1e-6, r.preset === 'dbc' ? 'Dubai Building Code 2021, B.6.4.1.3.' : 'IBC 1011.2: 44 in; more with many people on a floor.'); about(slim.filter((q) => q.w < least - 1e-6).map((q) => q.x)); }
  }
  const code = parkingShares(r.preset, D.parking?.provided && Number.isFinite(D.parking.provided) ? D.parking.provided : D.parking?.required || 0);
  if (code) {
    const set = (D.parking?.layout?.allocation?.accessible || 0) * Math.max(1, Number.isFinite(D.parking?.basements) ? D.parking.basements : 1) + (D.parking?.surface?.allocation?.accessible || 0);
    if (set < code.accessible) ask('Parking', 'Bays for accessible parking', `${code.accessible} of ${code.bays} bays (${code.clause})`, `${set} set out`, `Set the number per level under Parking, "Accessible bays". A wide bay with its aisle takes the place of about one and a half usual bays.${code.more ? ` ${code.more}` : ''}`);
  }

  if (project.parking?.visitor_asked === false && D.units > 0) ask('Parking', 'Visitor parking for homes', 'your choice', 'not decided, none added', 'The Dubai Building Code 2021 lists no visitor bays for homes (Table B.13); the affection plan or the authority may ask for them. Choose under Money or Parking.');
  const PL = D.parking?.layout;
  if (D.parking?.basements > 0 && Number.isFinite(D.parking.basements) && !PL?.rampInfo && (PL?.rampWhole === false || PL?.rampJoined === false))
    ask('Parking', 'Room for the car ramp', 'a straight ramp of 32 m that ends at an aisle', PL.rampWhole === false ? 'the whole ramp does not fit where it stands' : 'no aisle at the foot of the ramp', 'The bays are counted as if a shorter, turned or steeper ramp or a car lift were possible. Have it designed before you rely on the number of bays.');

  // separation between volumes standing side by side
  let gap = null, overlap = 0;
  const meet = [], near = [], pair = (i, j) => `${names.get(M[i].m.id)} + ${names.get(M[j].m.id)}`;
  const M = D.masses;
  // the Dubai Building Code asks for less between low buildings (Table B.1): both setbacks added, while the rule-set value is untouched
  const byHeight = r.preset === 'dbc' && Math.abs(r.min_separation - RULE_PRESETS.dbc.min_separation) < 1e-6, apart = (p, q) => (byHeight ? dbcSideSetback(p.storeys) + dbcSideSetback(q.storeys) : r.min_separation);
  let tight = null;
  const isConnected = (a, c) => {
    // Explicit same-building relationships only:
    // 1. Explicit connection link between specific components (e.g. skybridge, podium connection)
    if (a.id && c.id && (a.connectedTo === c.id || c.connectedTo === a.id || a.connected_to === c.id || c.connected_to === a.id)) return true;
    // 2. Explicit shared building identifier for parts of the same building complex (e.g. tower and podium sharing buildingId)
    if (a.buildingId && c.buildingId && a.buildingId === c.buildingId) return true;
    // NOTE: Generic editing groups (groupId / alternative.buildingGroups) are temporary editor selection groups
    // and MUST NOT bypass physical separation or volume overlap checks.
    return false;
  };
  for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) {
    const a = M[i].m, c = M[j].m;
    if (Math.min(M[i].top, M[j].top) - Math.max(a.base, c.base) <= 0.05) continue;
    const connected = isConnected(a, c);
    const interArea = P.regionArea(P.intersect(a.shapes, c.shapes));
    if (!connected || interArea > 0.05) {
      overlap += interArea;
      if (interArea > 0.02) meet.push([interArea, pair(i, j)]);
    }
    if (!connected) {
      const d = P.regionDistance(a.shapes, c.shapes);
      gap = gap == null ? d : Math.min(gap, d);
      const want = apart(M[i], M[j]); if (!tight || d - want < tight.d - tight.want) tight = { d, want };
      if (d < want - 1e-6) near.push([d, pair(i, j)]);
    }
  }
  add('Site', 'Overlapping volumes', 'no overlap at the same elevation', `${fmt(overlap)} m²`, has ? overlap < 0.05 : null, overlap < 0.05 ? '' : 'The floor area where they overlap is counted in both buildings, in GFA, homes and cost. Move one of them.');
  about(meet.sort((p, q) => q[0] - p[0]).map((q) => q[1]));
  add('Site', 'Distance between buildings', `≥ ${fmt(tight ? tight.want : r.min_separation)} m`, gap == null ? 'no separate buildings' : `${fmt(tight.d)} m`, gap == null ? (has ? true : null) : !near.length, byHeight ? 'Dubai Building Code 2021, Table B.1: the side setbacks of the two buildings, by their number of storeys, added together (the cautious reading of Figure B.12).' : '');
  about(near.sort((p, q) => p[0] - q[0]).map((q) => q[1]));

  // parking
  const pk = D.parking;
  add('Parking', 'Parking provided', `${fmt(pk.required, 0)} bays required`,
    isFinite(pk.basements) ? `${fmt(pk.provided, 0)} bays (${pk.basements} basement level${pk.basements === 1 ? '' : 's'})` : 'no room for parking',
    has ? isFinite(pk.basements) && pk.basements <= r.max_basements && pk.provided >= pk.required : null, `${pk.perLevel} bays per basement level`);
  if (D.parking.basements > 0 && Number.isFinite(D.parking.basements) && (D.parking.layout?.style || 'legacy') === 'legacy' && D.parking.layout?.components > 1)
    add('Parking', 'Every basement aisle joined to the ramp', 'one connected layout', `${D.parking.layout.components} separate aisles`, false, 'This project keeps the older row layout, so some counted bays cannot be reached. Choose "Rows joined by cross aisles" in the Parking panel; the bay count will fall.');
  out[out.length - 1].facts = { levels: isFinite(pk.basements) ? pk.basements : null, max: r.max_basements, provided: pk.provided, required: pk.required };
  // a saved surface layout (residential workflow): only bays reachable through full-width aisles from an entry count
  const acc = pk.surfaceAccess;
  if (acc) {
    const prov = out[out.length - 1];
    const entryLabel = { recorded: 'recorded entry', generated: 'generated driveway (road connection unverified)', assumed: 'assumed driveway to the frontage (unverified)', none: 'no entry' }[acc.entryStatus] || acc.entryStatus.replace(/_/g, ' ');
    add('Parking', 'Surface layout access', `${fmt(acc.recorded, 0)} recorded bays reach an entry through ≥ ${fmt(acc.minAisle, 1)} m aisles`,
      `${fmt(acc.bays, 0)} of ${fmt(acc.recorded, 0)} reachable · ${entryLabel}`, acc.bays === acc.recorded && acc.recorded > 0 && !/blocked|none/.test(acc.entryStatus), [...acc.issues, acc.basis].join(' '));
    // every bay reachable, but through an entry nobody has confirmed: not a verified pass
    const accCheck = out[out.length - 1];
    if (accCheck.status === 'ok' && acc.entryStatus !== 'recorded') { accCheck.status = 'unverified'; accCheck.ok = null; }
    const unverifiedEntry = acc.bays > 0 && acc.entryStatus !== 'recorded';
    if (prov.status === 'ok' && unverifiedEntry && pk.provided - acc.bays < pk.required) {
      // the requirement is met only thanks to bays whose road connection nobody has confirmed
      prov.status = 'unverified'; prov.ok = null;
      prov.note = `${prov.note} · ${fmt(acc.bays, 0)} surface bays are geometrically connected through a ${entryLabel}; not verified accessible parking.`;
    }
    if (prov.status === 'unverified' || !acc.bays) out.push({ group: 'Parking', rule: 'Surface entry verification', limit: 'entry confirmed by the designer / transport engineer', value: entryLabel, ok: null, status: 'unverified', note: acc.basis });
  }

  for(const [label,L]of [['Surface',pk.surface],['Underground',pk.layout]])if(L?.entry)add('Parking',label+' entry connection','full route width fits and reaches counted bays',L.entry.valid?'Connected':L.entry.issue,L.entry.valid,'Concept polygon connection only; road access, turning paths and ramp slopes require separate review.');
  if(pk.layout.rampInfo){const ramp=pk.layout.rampInfo;add('Parking','Basement ramp fit','full ramp and landings inside boundary, clear of cores',ramp.valid?`${fmt(ramp.length)} m long · ${fmt(ramp.grade)}%`:ramp.issue,ramp.valid,'Concept first-basement ramp only; inclination is user-defined, not an authority-approved limit.');}
  if(r.preset==='dbc'&&pk.layout.rampInfo){const g=pk.layout.rampInfo.grade,h=project.parking.ramp_headroom??2.4;add('Parking','Slope of the car ramp','≤ 12%',`${fmt(g)}%`,g<=12+1e-6,'Dubai Building Code 2021, Table B.9, straight ramp (a helical ramp: 8%). Transitions follow Table B.10.');add('Parking','Clear height on the car ramp','≥ 2.4 m',`${fmt(h,2)} m`,h>=2.4-1e-6,'Dubai Building Code 2021, Table B.9.');}
  if(pk.layout.rampInfo?.valid){const ramp=pk.layout.rampInfo;add('Parking','Ramp to parking aisles','full-width connection to counted basement bays',ramp.connected?`${ramp.servedBays} served bays`:ramp.connectionIssue,ramp.connected&&ramp.servedBays>0,'Plan connection only; swept paths, grade transitions and headroom are not checked.');}
  for(const [label,L]of [['Surface',pk.surface],['Underground',pk.layout]])if(L.vehicle?.enabled){for(const v of L.vehicle.routes)add('Parking',`${label} ${v.name} vehicle envelope`,'sampled rigid body stays in modelled driving area',v.valid?`${v.failedPoses} of ${v.poses} sampled poses outside driving space`:v.issue,v.passed,'0.5 m / 5° samples; outside-boundary approach, steering dynamics and grade changes are not checked.');add('Parking',`${label} aisle pinch screen`,'body-width clearance erosion retains connectivity',L.vehicle.pinch?'Possible narrow connection':'No pinch detected',L.aisles.length?!L.vehicle.pinch:null,'Screening only; no proof that every bay can be entered or exited.');}
  const clearance=pk.layout.rampInfo?.clearance;if(clearance?.enabled){add('Parking','Ramp underside screen','rigid body clears sampled ramp profile',`${fmt(clearance.minimumBottom*1000,0)} mm minimum after margin`,clearance.bottomPass,'Two-axle rigid-body profile approximation; no suspension or wheel/tyre model.');add('Parking','Declared ramp headroom','declared clearance ≥ vehicle height plus margin',`${fmt(clearance.roofClearance,2)} m remaining`,clearance.declaredHeadroomPass,'Uses declared headroom only; no overhead geometry is measured.');}
  for(const [label,L]of [['Surface',pk.surface],['Underground per level',pk.layout]])if(L?.allocation&&(label!=='Surface'||project.parking.surface_enabled)){const a=L.allocation;if(a.accessibleTarget)add('Parking',label+' accessible-bay geometry',`${a.accessibleTarget} widened bays with side aisles`,`${a.accessible} allocated · ${a.missingAccessible} missing`,!a.missingAccessible,'Geometric reservation only; pedestrian routes, gradients and authority requirements remain unverified.');if(a.evTarget)add('Parking',label+' EV allocation',`${a.evTarget} EV bays`,`${a.ev} allocated · ${a.missingEV} missing`,!a.missingEV,'Designation only; charger equipment, power and fire requirements are not modelled.');}
  for(const lot of pk.surfaceLots||[])if(lot.enabled&&lot.layout.pedestrian){const r=lot.layout.pedestrian;add('Parking',lot.name+' pedestrian corridor','clear plan corridor',r.issues.join('; ')||`${r.connected}/${r.total} side aisles reached`,r.passed,'Entrance identity, gradients, kerbs and headroom remain unverified.');}
  for(const lot of pk.surfaceLots||[])if(lot.enabled){if(lot.overlap>.02)add('Parking',lot.name+' overlap','surface areas do not overlap',`${fmt(lot.overlap)} m² excluded by earlier areas`,false,'Earlier areas retain priority; overlapping ground is never counted twice.');if(lot.layout.entry&&!pk.surface.entry)add('Parking',lot.name+' entry connection','entry reaches counted bays',lot.layout.entry.valid?'Connected':lot.layout.entry.issue,lot.layout.entry.valid,'Entry belongs to this surface area only.');}
  add('Site', 'Open plot area', `≥ ${fmt(r.min_open_space)}%`, `${fmt(D.openSpace)}%`, has ? D.openSpace >= r.min_open_space : null);
  for (const [key, ruleKey, label] of [['bay_w', 'min_bay_w', 'Bay width'], ['bay_l', 'min_bay_l', 'Bay length'], ['aisle_w', 'min_aisle_w', 'Aisle width']]) {
    add('Parking', label, `≥ ${fmt(r[ruleKey])} m`, `${fmt(project.parking[key])} m`, has ? project.parking[key] >= r[ruleKey] : null);
  }
  if (D.parking?.unknownUnitTypes?.length) {
    add('Parking', 'Unit type configuration', 'all unit types configured in parking rates', `${D.parking.unknownUnitTypes.join(', ')} unconfigured`, false, 'Configure parking rates for all generated unit types');
  }
  add('Areas', 'Net area within GIA estimate', 'NIA ≤ GIA', `${fmt(D.nia)} / ${fmt(D.gia)} m²`, has ? D.nia <= D.gia + .01 : null, 'Adjust the wall allowance if this estimate conflicts with the generated layouts.');

  // fire and escape
  const occ = M.flatMap(x=>(x.floorData||[{use:x.m.use,layout:x.layout}]).map(y=>({...x,...y}))).filter(x=>['residential','office','hotel'].includes(x.use));
  add('Fire & escape', 'Corridor width', `≥ ${fmt(r.min_corridor, 2)} m`, `${fmt(project.units.corridor_w, 2)} m`, occ.length ? project.units.corridor_w >= r.min_corridor - 1e-6 : null);
  // a drawn building without stairs set out is measured to its core zone: no verdict, and never a pass
  const strips = occ.filter((x) => (!x.layout.stairs || x.layout.stairs.assumed) && !x.m.corePlan && !x.m.wholeHome && !x.m.homeOf);
  const onStrip = () => { const c = out[out.length - 1]; if (c.status !== 'ok' || !strips.length) return; c.ok = null; c.status = 'unverified'; c.note = `Measured to the core zone: stairs are not set out yet in ${[...new Set(strips.map((x) => names.get(x.m.id)))].slice(0, 3).join(', ')}. ${c.note}`; };
  // the IBC measures from the farthest point of the home (1017.3); the UAE fire code from its front door
  // each home with its own way: the deepest home and the farthest door are not always the same
  const ways = new Map(), walkOf = (x) => {
    if (r.preset !== 'ibc' || x.use !== 'residential' || !x.layout.units?.length) return x.layout.maxTravel || 0;
    if (!ways.has(x.layout)) ways.set(x.layout, x.layout.units.reduce((t, u, i) => Math.max(t, (x.layout.travelByHome?.[i] ?? x.layout.maxTravel ?? 0) + (u.shape?.length ? insideWalk(P.mrr(P.regionPts(u.shape))) : 0)), 0));
    return ways.get(x.layout);
  };
  // a floor that the IBC lets leave by one stair has its own, shorter limit, and no dead-end limit (1020.5 is for two exits)
  const single = (x) => { if (r.preset !== 'ibc' || x.use !== 'residential' || (x.layout.core?.stairs || 1) > 1) return false; const q = stairsNeeded('ibc', { use: 'residential', homes: x.layout.units?.length || 0, area: x.gfa, floors: x.storeys || x.m.floors, height: x.top }); return q?.need === 1; };
  const worst = occ.reduce((t, x) => Math.max(t, walkOf(x)), 0);
  add('Fire & escape', 'Travel distance to a stair', `≤ ${fmt(r.max_travel, 0)} m`, occ.length ? `${fmt(worst)} m` : '–', occ.length ? worst <= r.max_travel + 1e-6 : null, '' + (r.preset === 'ibc' ? 'From the farthest corner of the home (its depth and half its width) to its door, then ' : 'Homes: ') + 'walked along the corridor from the home\'s door to the nearest stair. Homes with no corridor beside them, and open office floors, are measured in a straight line to the nearest stair');
  about(occ.filter((x) => walkOf(x) > r.max_travel + 1e-6));
  onStrip();
  const alone = occ.filter(single), far = oneStairWalk(r.preset), lone = alone.reduce((t, x) => Math.max(t, walkOf(x)), 0);
  if (alone.length && far) { add('Fire & escape', 'Way to the only stair', `≤ ${fmt(far, 1)} m`, `${fmt(lone)} m`, lone <= far + 1e-6, 'IBC Table 1006.3.4(1): 125 ft for a floor of homes with one exit.'); about(alone.filter((x) => walkOf(x) > far + 1e-6)); onStrip(); }
  const offCorr = occ.filter((x) => Number.isFinite(x.layout.homesOffCorridor)), offWorst = offCorr.reduce((t, x) => Math.max(t, x.layout.homesOffCorridor), 0);
  const flaggedHomes = offCorr.flatMap((x) => (x.layout.homesWithoutCorridorDoor || []).map((h) => `${x.m?.name || 'Building'} #${h.id}`));
  add('Fire & escape', 'Every home has its door on the corridor', 'all homes',
    offCorr.length ? (offWorst ? `${offWorst} home${offWorst > 1 ? 's' : ''} on a floor without` : 'all homes') : '–',
    offCorr.length ? offWorst === 0 : null,
    flaggedHomes.length
      ? `Flagged homes without a corridor or lobby door: ${flaggedHomes.slice(0, 8).join(', ')}${flaggedHomes.length > 8 ? ` (+${flaggedHomes.length - 8} more)` : ''}.`
      : 'Every home touches the corridor or lobby for a direct escape route from its door.');
  about(offCorr.filter((x) => x.layout.homesOffCorridor));
  // dead ends and stair separation (layout.js: escape)
  const deadWorst = occ.filter((x) => !single(x)).reduce((t, x) => Math.max(t, Number.isFinite(x.layout.deadEnd) ? x.layout.deadEnd : 0), 0), deadLimit = r.max_dead_end ?? 15;
  const withCorr = occ.filter((x) => x.layout.corridor?.length && x.layout.cores?.length && !single(x));
  add('Fire & escape', 'Dead-end corridor', `≤ ${fmt(deadLimit, 1)} m`, withCorr.length ? `${fmt(deadWorst)} m` : '–', withCorr.length ? deadWorst <= deadLimit + SLACK : null, 'Longest corridor stretch walked along the corridor graph with only one way to a stair (to a two-way branch point or stair core)');
  about(withCorr.filter((x) => x.layout.deadEnd > deadLimit + SLACK));
  onStrip();
  const seps = occ.filter((x) => x.layout.exitSep).map((x) => x.layout.exitSep), sepWorst = seps.reduce((t, e) => (!t || e.dist / e.need < t.dist / t.need ? e : t), null);
  add('Fire & escape', 'Distance between stairs', '≥ 1/3 of the floor diagonal', sepWorst ? `${fmt(sepWorst.dist)} m (needs ${fmt(sepWorst.need)} m)` : '–', sepWorst ? sepWorst.dist >= sepWorst.need - SLACK : null, 'Exits of a sprinklered floor at least a third of its diagonal apart (IBC 1007.1.1; UAE fire code Table 3.15.a). With one core, its stairs are taken at the two ends of the core zone; point towers whose core is too short get their stairs at opposite corners of the core-and-corridor zone. Concept screening.');
  about(occ.filter((x) => x.layout.exitSep && x.layout.exitSep.dist < x.layout.exitSep.need - SLACK));
  onStrip();
  // how many stairs the homes and people of each floor need (exits.js)
  const crowd = M.filter((x) => !x.m.wholeHome && !x.m.homeOf).flatMap((x) => (x.floorData || []).map((f) => ({ x, f, use: f.use, level: f.k + Math.max(0, (x.storeys || 0) - x.m.floors) }))).map((q) => ({ ...q,
    ask: stairsNeeded(r.preset, { use: q.use, homes: q.f.layout?.units?.length || 0, area: q.f.gfa, level: q.level, floors: q.x.storeys || q.x.m.floors, height: q.x.top }), have: q.f.layout?.core?.stairs || (q.f.layout?.cores?.length ? 1 : 0) })).filter((q) => q.ask);
  // a floor of shops at ground level leaves through its own doors, which are not drawn at this stage
  const upstairs = crowd.filter((q) => !(q.use === 'retail' && q.level === 0)), ground = crowd.filter((q) => q.use === 'retail' && q.level === 0), short = upstairs.filter((q) => q.have < q.ask.need);
  if (upstairs.length) {
    const w = (short.length ? short : upstairs).reduce((t, q) => (!t || q.ask.need - q.have > t.ask.need - t.have || (q.ask.need === t.ask.need && q.ask.people > t.ask.people) ? q : t), null), row = [`${w.ask.need} on the floor with the most people`, `${w.have} (${fmt(w.ask.people, 0)} people${w.use === 'residential' ? `, ${w.f.layout.units.length} homes` : ''})`];
    if (r.preset === 'dubai' && short.length) ask('Fire & escape', 'Stairs for the homes and people on a floor', ...row, `${w.ask.why}. The concept rule set does not decide this: choose the Dubai Building Code rule set.`);
    else { add('Fire & escape', 'Stairs for the homes and people on a floor', ...row, !short.length, `${w.ask.why}. People from the floor area: homes 18.6, offices 13.9, shops 5.6 m² each (IBC Table 1004.5). Stair widths are not checked.`); about(short.map((q) => q.x)); }
  }
  if (ground.length && r.preset !== 'dubai') { const w = ground.reduce((t, q) => (!t || q.ask.people > t.ask.people ? q : t), null); ask('Fire & escape', 'Exits of the shops', `${w.ask.need} ways out for ${fmt(w.ask.people, 0)} people`, 'doors are not set out', `${w.ask.why}. The way to an exit inside the shops is not measured.`); }
  const top = occ.reduce((t, x) => Math.max(t, x.base || 0), 0);
  if (r.preset === 'ibc' && top > 22.86) ask('Fire & escape', 'High-rise building', 'IBC 403: an occupied floor above 75 ft (22.9 m)', `top floor at ${fmt(top)} m`, `Sprinklers with a second water supply, smoke control of the stairs and an emergency command centre apply and are not checked.${top > 36.58 ? ' Above 120 ft the code asks for two fire service access lifts (403.6.1); this app counts one.' : ''}`);

  const highNoCore = new Set(occ.filter(x=>x.m.floors>1&&!x.m.wholeHome&&!x.m.homeOf&&(!x.layout.cores.length||(x.m.corePlan&&!(x.layout.core?.stairs>0)))).map(x=>x.m.id));
  add('Fire & escape', 'Every building has a stair core', 'yes', highNoCore.size ? `${highNoCore.size} without` : 'yes', occ.length ? !highNoCore.size : null);

  about(M.filter((x) => highNoCore.has(x.m.id)));

  // measured on the stair and lift shapes themselves (shafts.js); buildings without them set out are left out, not passed
  const SH = D.shafts, planned = (x) => x.floorData.filter((f) => f.layout.corePlans?.length && f.layout.units.length).map((f) => f.layout);
  if (SH) add('Fire & escape', 'Stairs and lifts run straight through all floors', 'same place from top to lowest level', SH.broken.length ? SH.broken.slice(0, 4).join('; ') : `${SH.buildings} building${SH.buildings === 1 ? '' : 's'} followed down`, SH.buildings ? !SH.broken.length : null, 'Every stair and lift is followed down from the top floor to the lowest basement: on each level the same one must stand in the same place, clear of the car ramp.');
  const setOut = M.filter((x) => x.m.setOut && !x.m.wholeHome), floors = setOut.flatMap((x) => x.floorData.filter((f) => f.layout.units.length).map((f) => ({ x, L: f.layout }))), seen = [...new Map(floors.map((f) => [f.L, f])).values()];
  const without = seen.filter(({ L }) => (L.corePlans || []).reduce((t, c) => t + c.stairs, 0) < (L.core?.stairs || 1));
  if (seen.length) add('Fire & escape', 'Every floor has all its stairs', 'as many as the floor needs', without.length ? `${new Set(without.map((f) => f.x.m.id)).size} building(s) short of a stair` : 'yes', !without.length, 'Stairs that are set out with their size and door on the floor plan.');
  if (seen.length) about(without.map((f) => f.x));
  const reach = [...new Set(M.flatMap(planned))].map((L) => L.reach).filter(Boolean), one = reach.reduce((t, q) => t + q.oneStair, 0), none = reach.reduce((t, q) => t + q.noLift, 0);
  if (reach.length) add('Fire & escape', 'Every home reaches its stairs and a lift', 'two ways out and a lift from every front door', one || none ? `${one} home(s) with one way out, ${none} without a lift, on the typical floors` : 'all homes', !one && !none, 'Walked from each front door over the corridors and lobbies that are really joined. Buildings that need only one stair are asked for one.');
  if (reach.length) about(M.filter((x) => planned(x).some((L) => L.reach && (L.reach.oneStair || L.reach.noLift))));

  // floors changed by hand that went back to the automatic plan (plan-edits.js); no line for a design without such changes
  if (M.some((x) => x.m.planEdits)) { const lost = editIssues(D); add('Homes', 'Floor plans changed by hand still fit', 'every changed floor', lost.length ? `${lost.reduce((t, i) => t + i.floors.length, 0)} floors back on the automatic plan` : 'all', !lost.length, lost.map((i) => `${i.name}, level ${i.floors.join(', ')}: ${reasonText(i.reason)}`).join('; ')); }

  // what a home is sold as against the rooms that fit in it (home-rooms.js)
  // counted only for designs made since such space stopped being sold as homes (home-rooms.js)
  const sold = M.filter((x) => x.m.soldAsDrawn).flatMap((x) => x.floorData).filter((f) => f.layout.leftover);
  if (sold.length) {
    const lost = sold.reduce((t, f) => t + f.layout.leftover.reduce((q, u) => q + u.area, 0), 0), all = lost + sold.reduce((t, f) => t + f.layout.nia, 0);
    add('Homes', LEFTOVER_RULE, 'at most 3% of the space for homes', lost > 0.5 ? `${Math.round(lost)} m² (${(100 * lost / all).toFixed(1)}%)` : 'none', lost <= 0.03 * all, 'Too narrow or too odd a shape for rooms. It is not counted as a home and earns nothing.');
    about(M.filter((x) => x.m.soldAsDrawn && x.floorData.some((f) => f.layout.leftover?.some((u) => u.area > 0.5))));
  }
  const HR = D.homeRooms;
  if (HR?.homes) {
    const label = (k) => UNIT_TYPES.find((t) => t.key === k)?.label || k;
    const short = Object.entries(HR.types).filter(([, t]) => t.short).map(([k, t]) => `${label(k)}: ${t.short} of ${t.homes}${t.unplanned ? `, ${t.unplanned} with a shape no room plan fits` : ''}`);
    add('Homes', BEDROOM_RULE, 'every home', HR.short ? `${HR.short} of ${HR.homes} homes short of a bedroom` : `${HR.homes} homes checked`, HR.short === 0,
      `${short.length ? `${short.join('; ')}. ` : ''}Bedrooms counted in the room plan of each home; a bedroom is at least 10.5 m² and 3.0 m wide (${r.preset === 'ibc' ? 'the minimum of this app, more than the 70 sq ft and 7 ft of IBC 1208' : 'Dubai Building Code 2021, Table B.3'}).${HR.villas > (HR.planned || 0) ? ' Villas have no room plan here and are not counted.' : ''}`);
    about((HR.shortIn || []).map((id) => names.get(id) || ''));
    add('Homes', 'Room sizes and furniture', 'every home', HR.review ? `${HR.review} of ${HR.homes} homes to review` : `${HR.homes} homes checked`, HR.review === 0, 'Room areas and widths, and room for the usual furniture, in the room plan of each home.');
  }

  planChecks(project, D, add); balconyCheck(D, add);       // rooms of houses, office floors

  // room layouts the user chose (room-choice.js): one that no longer stands is not kept quietly
  const RC = D.roomChoices;
  if (RC && (RC.chosen || RC.preferred || RC.lost.length)) {
    const back = RC.lost.reduce((t, e) => t + e.had - e.now, 0);
    add('Homes', CHOSEN_RULE, 'every chosen layout still fits its home', back ? `${back} home(s) back to the automatic layout` : `${RC.chosen + RC.preferred} home(s) with a chosen layout`, !RC.lost.length,
      `${RC.lost.length ? `${RC.lost.slice(0, 4).map((e) => `${e.name}, ${UNIT_TYPES.find((t) => t.key === e.type)?.label || e.type}: ${e.why === 'fails' ? 'the rooms no longer pass their checks' : 'the outline of the home changed'}`).join('; ')}. Choose a layout again under Room layouts. ` : ''}${RC.preferred ? `${RC.preferred} home(s) take a preferred home type.` : ''}`);
  }

  // homes of fixed sizes (module-fit.js): the plan holds while the outline is unchanged
  for (const x of M.filter((y) => y.m.modulePlan)) {
    const live = modulePlanUnits(x.m);
    add('Programme', `${x.m.name || 'Building'}: homes of fixed sizes`, 'plan matches the building outline',
      live ? `${live.units.length} homes per floor, exact sizes` : 'outline changed: general layout used', !!live,
      live ? 'Homes placed by "Fit to plot" (Towers and floor plans → 3). Moving or editing the building drops this plan.' : 'The building was moved or edited after "Fit to plot", so its fixed-size homes no longer match. Run "Fit to plot" again.');
  }

  // accessibility (screening): accessible bays to an entrance, lifts to the homes (accessibility.js)
  const AR = accessibleRoutes(project, D);
  if (AR.routes.length) {
    const bad = AR.routes.filter((x) => !x.passed), edge = AR.routes.filter((x) => x.entrance === 'building edge').length;
    const noRouteCount = AR.routes.filter((x) => x.noRoute).length;
    const totalCrossings = AR.routes.reduce((t, x) => t + (x.aisleCrossings || 0), 0);
    const far = AR.routes.reduce((t, x) => Math.max(t, Number.isFinite(x.length) ? x.length : 0), 0);
    add('Accessibility', 'Accessible bays have a clear route to an entrance',
      AR.distanceLimit ? `clear walked route ≤ ${fmt(AR.distanceLimit.max)} m (${AR.distanceLimit.clause})` : 'clear walked route avoiding buildings, bays and unprotected aisles',
      bad.length ? `${bad.length} of ${AR.routes.length} routes: ${[...new Set(bad.flatMap((x) => x.issues))].join('; ')}` : `${AR.routes.length} clear · longest ${fmt(far)} m`,
      !bad.length,
      AR.method +
        (noRouteCount ? ` ${noRouteCount} accessible bay(s) have no walkable route.` : '') +
        (totalCrossings ? ` ${totalCrossings} driving-aisle crossing(s) detected.` : '') +
        (edge ? ` ${edge} route(s) end at the building edge because no entrance door is drawn.` : ''));
  }
  if (AR.lifts.length) {
    const no = AR.lifts.filter((x) => !x.ok);
    add('Accessibility', 'A lift to every floor with homes', 'at least one lift', no.length ? `${no.map((x) => x.name).join(', ')} without` : `${AR.lifts.length} building(s) with lifts`,
      !no.length, 'Lift count from the concept core; car size, accessible controls and evacuation lifts are not checked.');
  }

  // structure (screening): an indicative column grid per building (structure.js)
  const S = structureScreen(D, project), SB = S.buildings, lim = SB[0]?.maxSpan;
  if (SB.length) {
    const big = SB.reduce((b, x) => (!b || x.largestSpan > b.largestSpan ? x : b), null), irr = SB.filter((x) => x.grid.irregular);
    add('Structure', 'Column grid within the span limit', `≤ ${fmt(lim, 1)} m`, `${fmt(big.largestSpan, 1)} m largest (${big.name})`,
      irr.length ? null : big.largestSpan <= lim + 1e-6,
      `Regular grid on each typical floor, fewest bays within the limit. ${irr.length ? `${irr.map((x) => x.name).join(', ')}: irregular plate, spans near re-entrant corners need the engineer's check. ` : ''}${S.source}`);
    const inH = SB.reduce((t, x) => t + x.columnsInHomes, 0);
    add('Structure', 'Columns clear of the homes', 'none standing inside a home', inH ? `${inH} column${inH > 1 ? 's' : ''} inside homes` : 'none', SB.some((x) => x.homes) ? inH === 0 : null,
      'A grid column more than 0.45 m inside a home stands in the room rather than in its walls: move the grid to the party walls or change the home widths.');
    about(SB.filter((x) => x.columnsInHomes).map((x) => names.get(x.id) || x.name));
    const cores = SB.reduce((t, x) => t + x.cores, 0), off = SB.reduce((t, x) => t + x.coresOffGrid, 0);
    add('Structure', 'Cores on the column grid', 'core walls on grid lines', cores ? (off ? `${off} of ${cores} cores off the grid` : 'all on the grid') : '–', cores ? off === 0 : null,
      'Core walls within 0.75 m of a grid line both ways; an off-grid core needs extra beams or a different grid.');
    about(SB.filter((x) => x.coresOffGrid).map((x) => names.get(x.id) || x.name));
    const tr = SB.filter((x) => x.transfer);
    add('Structure', 'Tower columns land on the building below', 'no transfer structure', tr.length ? tr.map((x) => `${x.name}: ${x.transfer.notLanding}/${x.transfer.columns} miss ${x.transfer.below}`).join('; ') : 'no stacked buildings',
      tr.length ? tr.every((x) => x.transfer.notLanding === 0) : null,
      'Columns of a building standing on another that do not meet a column of the grid below need a transfer floor (deep beams or slab), which costs height and money.');
  }
  const manual=M.filter(x=>x.m.corePlan||x.floorData.some(f=>f.layout.access?.automatic)),totalCoord=key=>manual.reduce((t,x)=>t+x.coordination[key],0);
  if(manual.length) {
    const issues=manual.flatMap(x=>x.coordination.rows.flatMap(r=>r.issues||[]));
    add('Core coordination','Automatic access generation','all requested cores and routes fit',`${issues.length} floor issue(s)`,issues.length===0,'Rejected routes and envelopes are omitted; use a manual plan for irregular or courtyard plates.');
    add('Core coordination','Core envelopes inside usable floors','no envelope outside',`${fmt(totalCoord('outside'))} m² outside`,totalCoord('outside')<.02,'Footprint edits can leave saved cores/corridors outside. Reposition them.');
    add('Core coordination','Core alignment between floors','full footprint supported by floor below',`${fmt(totalCoord('unsupported'))} m² unsupported`,totalCoord('unsupported')<.02,'Plan-overlap check within each building; not structural or fire approval.');
    add('Core coordination','Access corridors connected to cores','all connected',`${totalCoord('disconnected')} disconnected`,totalCoord('disconnected')===0,'Geometric connectivity, not doors or a routed escape calculation.');
    const noEntry=manual.filter(x=>!x.coordination.hasEntry||x.coordination.groundUnreached>0).length;
    add('Core coordination','Ground access reaches cores','entry route reaches every ground core',`${noEntry} building(s) without complete access`,noEntry===0,'First corridor point near the outside usable-floor edge denotes a concept entry. Courtyard edges do not qualify.');
    add('Core coordination','Homes adjacent to access','all within 0.25 m of corridor/core',`${totalCoord('detached')} detached`,totalCoord('detached')===0,'Adjacency only; no door openings or barrier-free route certification.');
    add('Core coordination','Core envelope area allowance','configured stairs/lifts fit concept allowance',`${totalCoord('undersized')} core-floor envelope(s) below allowance`,totalCoord('undersized')===0,'19.2 m²/stair + 13.78 m²/lift + 6 m² per envelope. Editable geometry, indicative allowance only.');
    const widths=manual.flatMap(x=>(x.m.corePlan?.routes||[{from:0,width:project.units.corridor_w}]).filter(v=>v.from<x.m.floors).map(v=>v.width));
    add('Core coordination',manual.some(x=>x.m.corePlan)?'Manual access corridor width':'Automatic access corridor width',`≥ ${fmt(r.min_corridor,2)} m`,widths.length?`${fmt(Math.min(...widths),2)} m`:'no corridors',widths.length?Math.min(...widths)>=r.min_corridor-1e-6:null,'Configured width; doors, junctions and turning spaces are not checked.');
    const noStairs=manual.flatMap(x=>x.floorData.filter(f=>f.use!=='parking'&&(f.layout.core?.stairs||0)<(x.m.floors>3?Math.max(1,r.min_stairs_high):1))).length;
    add('Core coordination','Configured stair provision','concept minimum on occupied floors',`${noStairs} floor(s) below minimum`,noStairs===0,'Configured counts within envelopes; stair geometry, separation and capacity are not checked.');
  }

  const doors=M.filter(x=>x.m.doorPlan);if(doors.length){const invalid=doors.reduce((n,x)=>n+(x.doorAccess?.issues.length||0),0),detached=doors.reduce((n,x)=>n+(x.doorAccess?.detached||0),0);add('Facade access','Door references','all valid',`${invalid} issue(s)`,invalid===0,'Invalid doors cannot define an entry route.');add('Facade access','Doors adjacent to circulation','all within 0.25 m',`${detached} disconnected`,detached===0,'Geometric adjacency at the inner facade face; not a door swing, accessible street route or escape certification.');}

  for(const v of (D.verticalAccess||[]).filter(v=>!D.masses.some(x=>x.m.id===v.massId&&x.m.homePlan))){const from=out.length;if(v.roofEnabled)add('Vertical access','Flat-roof core reservation','flat roof with a core reaching the top',`${v.roofRegion.length} reserved region(s)`,v.roofRegion.length>0,'Reserved core footprint and roof-slab opening only; no detailed stair, lift or roof door.');if(v.parkingEnabled)add('Vertical access','Basement core reservation','core reaches ground level',`${fmt(v.parkingArea)} m² ground core`,v.parkingArea>0,'Core footprint is carried through the buildings below it and into basement parking; actual pedestrian routing and lift/stair assemblies are not validated.');mark(v.massId,from);}

  // buildings standing on others: their lifts and stairs need the same place on every floor below
  const stacked=(D.verticalAccess||[]).filter(v=>v.stacked&&v.coreArea>.5);
  if(stacked.length){const cut=stacked.filter(v=>v.parkingArea<.95*v.coreArea);add('Vertical access','Cores run through to the ground','whole core at the same place on every floor below',cut.length?cut.map(v=>`${v.name}: ${fmt(v.parkingArea)} of ${fmt(v.coreArea)} m²`).join('; '):`${stacked.length} building(s) carried down`,cut.length===0,'A core that stops or shifts on a lower floor needs transfer lifts and stairs. Hand-drawn cores and fixed plans below are kept as drawn and can miss the core above.');}

  // analysis-based checks
  const A = D.analysis || {};
  const st = (k) => (A[k] ? (A[k].stale ? 'stale' : 'ok') : 'na');
  const ana = (group, rule, limit, key, value, ok, note) => {
    const s = st(key);
    out.push({ group, rule, limit, value: s === 'na' ? 'run analysis' : value, ok: s === 'na' ? null : ok, status: s === 'na' ? 'na' : s === 'stale' ? 'stale' : ok ? 'ok' : 'fail', note });
  };
  ana('Daylight', 'Daylight factor in homes', `≥ ${fmt(r.min_adf)}% in ${fmt(r.daylight_pass_share, 0)}% of homes`, 'daylight',
    A.daylight ? `${fmt(A.daylight.adfPassShare, 0)}% of homes` : '', A.daylight && A.daylight.adfPassShare >= r.daylight_pass_share, 'Average daylight factor estimate per home (BRE formula)');
  ana('Daylight', 'Sky visible from windows (VSC)', `≥ ${fmt(r.min_vsc)}%`, 'daylight',
    A.daylight ? `${fmt(A.daylight.vscPassShare, 0)}% of facade points` : '', A.daylight && A.daylight.vscPassShare >= r.daylight_pass_share, 'Vertical sky component on facades');
  ana('Daylight', 'Sun on open space (21 March)', `≥ ${fmt(r.min_sun_garden, 0)}% gets 2 h`, 'sun',
    A.sun && A.sun.gardenShare != null ? `${fmt(A.sun.gardenShare, 0)}%` : '', A.sun && A.sun.gardenShare >= r.min_sun_garden, 'Share of the open plot area with at least 2 hours of direct sun');
  ana('Noise', 'Traffic noise at homes', `≤ ${fmt(r.noise_limit, 0)} dB(A) for ${fmt(r.noise_pass_share, 0)}% of homes`, 'noise',
    A.noise ? `${fmt(A.noise.passShare, 0)}% of homes` : '', A.noise && A.noise.passShare >= r.noise_pass_share, 'Road traffic noise, UK CRTN method (LAeq day)');
  if (D.landscape) for (const [rule, limit, value, ok] of landscapeChecks(D.landscape)) add('Landscape', rule, limit, value, ok, 'Your own landscape target (concept assumption, not an authority rule).');
  return out;
}

export const failCount = (checks) => checks.filter((c) => c.status === 'fail').length;
/** Failed limits. Building less than the target floor area is a choice, not a broken rule. */
export const limitFails = (checks) => failCount(checks.filter((c) => c.rule !== 'Target GFA'));
