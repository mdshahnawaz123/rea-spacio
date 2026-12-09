// ai-action.js: Strict validation and execution boundary for AI Copilot modifications and generative designs.
import * as P from './poly.js';

export const SUPPORTED_USES = {
  residential: 'residential',
  res: 'residential',
  office: 'office',
  retail: 'retail',
  hotel: 'hotel'
};

export function validateAiModifications(modifications, currentMasses, USES = {}) {
  if (!Array.isArray(modifications) || modifications.length === 0) {
    return { valid: false, error: 'No modifications provided in batch.' };
  }

  const resolved = [];

  for (let i = 0; i < modifications.length; i++) {
    const mod = modifications[i];
    if (!mod || typeof mod !== 'object') {
      return { valid: false, error: `Modification at index ${i} is not an object.` };
    }

    const rawTarget = String(mod.id || mod.building_id || mod.id_or_name || '').trim();
    if (!rawTarget) {
      return { valid: false, error: `Modification at index ${i} is missing target building ID or name.` };
    }

    // 1. Strict exact ID matching
    let target = currentMasses.find(m => m.id === rawTarget);

    // 2. Strict exact name matching (case-insensitive) if ID did not match
    if (!target) {
      const nameMatches = currentMasses.filter(m => String(m.name || '').trim().toLowerCase() === rawTarget.toLowerCase());
      if (nameMatches.length === 1) {
        target = nameMatches[0];
      } else if (nameMatches.length > 1) {
        return { valid: false, error: `Target building name "${rawTarget}" is ambiguous (${nameMatches.length} buildings have this exact name). Use exact building ID.` };
      }
    }

    if (!target) {
      return { valid: false, error: `Target building "${rawTarget}" not found in active design.` };
    }

    const patch = mod.patch;
    if (!patch || typeof patch !== 'object') {
      return { valid: false, error: `Modification for "${rawTarget}" is missing patch object.` };
    }

    // Validate patch fields
    const validatedPatch = {};

    if (patch.floors != null) {
      if (typeof patch.floors === 'boolean' || patch.floors === '' || !Number.isInteger(Number(patch.floors))) {
        return { valid: false, error: `Invalid floors value (${patch.floors}) for "${target.name}": must be an integer between 1 and 120.` };
      }
      const fl = Number(patch.floors);
      if (fl < 1 || fl > 120) {
        return { valid: false, error: `Invalid floors value (${patch.floors}) for "${target.name}": must be an integer between 1 and 120.` };
      }
      validatedPatch.floors = fl;
    }

    if (patch.ftf != null) {
      if (typeof patch.ftf === 'boolean' || patch.ftf === '' || !Number.isFinite(Number(patch.ftf))) {
        return { valid: false, error: `Invalid floor-to-floor height (${patch.ftf}) for "${target.name}": must be between 2.0 and 12.0 m.` };
      }
      const ftf = Number(patch.ftf);
      if (ftf < 2.0 || ftf > 12.0) {
        return { valid: false, error: `Invalid floor-to-floor height (${patch.ftf}) for "${target.name}": must be between 2.0 and 12.0 m.` };
      }
      validatedPatch.ftf = ftf;
    }

    if (patch.base != null) {
      if (typeof patch.base === 'boolean' || patch.base === '' || !Number.isFinite(Number(patch.base))) {
        return { valid: false, error: `Invalid base elevation (${patch.base}) for "${target.name}": must be a finite number.` };
      }
      const base = Number(patch.base);
      if (base < -50 || base > 500) {
        return { valid: false, error: `Invalid base elevation (${patch.base}) for "${target.name}": must be a finite number.` };
      }
      validatedPatch.base = base;
    }

    if (patch.glazing != null) {
      if (typeof patch.glazing === 'boolean' || patch.glazing === '' || !Number.isFinite(Number(patch.glazing))) {
        return { valid: false, error: `Invalid glazing ratio (${patch.glazing}) for "${target.name}": must be between 0.0 and 1.0.` };
      }
      const gl = Number(patch.glazing);
      if (gl < 0 || gl > 1.0) {
        return { valid: false, error: `Invalid glazing ratio (${patch.glazing}) for "${target.name}": must be between 0.0 and 1.0.` };
      }
      validatedPatch.glazing = gl;
    }

    if (patch.use != null) {
      const u = String(patch.use).toLowerCase().trim();
      if (!u || (!SUPPORTED_USES[u] && !USES[u])) {
        return { valid: false, error: `Unsupported building use "${patch.use}" for "${target.name}". Supported uses are: residential, office, retail, hotel.` };
      }
      validatedPatch.use = SUPPORTED_USES[u] || u;
    }

    if (patch.name != null) {
      const nm = String(patch.name).trim();
      if (!nm || nm.length > 120) {
        return { valid: false, error: `Invalid building name for "${target.name}".` };
      }
      validatedPatch.name = nm;
    }

    resolved.push({ target, patch: validatedPatch });
  }

  return { valid: true, resolved };
}

export function validateNewDesignBuildings(newBuildings, P_module = P) {
  if (!Array.isArray(newBuildings) || newBuildings.length === 0) {
    return { valid: false, error: 'No buildings provided for new design.' };
  }

  const validBuildings = [];

  for (let i = 0; i < newBuildings.length; i++) {
    const b = newBuildings[i];
    if (!b || typeof b !== 'object') {
      return { valid: false, error: `Building at index ${i} is not an object.` };
    }

    const bName = (typeof b.name === 'string' && b.name.trim()) ? b.name.trim() : `Building ${i + 1}`;

    // Floors validation
    if (typeof b.floors === 'boolean' || b.floors === null || b.floors === '' || !Number.isInteger(Number(b.floors))) {
      return { valid: false, error: `Building "${bName}" has invalid floors (${b.floors}): must be an integer between 1 and 120.` };
    }
    const fl = Number(b.floors);
    if (fl < 1 || fl > 120) {
      return { valid: false, error: `Building "${bName}" has invalid floors (${b.floors}): must be an integer between 1 and 120.` };
    }

    // Floor-to-floor validation
    const rawFtf = b.ftf != null ? b.ftf : 3.2;
    if (typeof rawFtf === 'boolean' || rawFtf === '' || !Number.isFinite(Number(rawFtf))) {
      return { valid: false, error: `Building "${bName}" has invalid floor-to-floor height (${b.ftf}).` };
    }
    const ftf = Number(rawFtf);
    if (ftf < 2.0 || ftf > 12.0) {
      return { valid: false, error: `Building "${bName}" has invalid floor-to-floor height (${b.ftf}).` };
    }

    // Base validation
    const rawBase = b.base != null ? b.base : 0;
    if (typeof rawBase === 'boolean' || rawBase === '' || !Number.isFinite(Number(rawBase))) {
      return { valid: false, error: `Building "${bName}" has invalid base elevation (${b.base}).` };
    }
    const base = Number(rawBase);
    if (base < -50 || base > 500) {
      return { valid: false, error: `Building "${bName}" has invalid base elevation (${b.base}).` };
    }

    // Polygon validation
    const outer = b.outer;
    if (!Array.isArray(outer) || outer.length < 3) {
      return { valid: false, error: `Building "${bName}" has invalid footprint: must be a polygon ring with at least 3 vertices.` };
    }

    for (let j = 0; j < outer.length; j++) {
      const pt = outer[j];
      if (!Array.isArray(pt) || pt.length < 2) {
        return { valid: false, error: `Building "${bName}" contains invalid vertex at index ${j}.` };
      }
      const x = pt[0], y = pt[1];
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
        return { valid: false, error: `Building "${bName}" contains non-finite vertex coordinates at index ${j}.` };
      }
    }

    if (P_module.isSimple && !P_module.isSimple(outer)) {
      return { valid: false, error: `Building "${bName}" footprint is self-intersecting (complex polygon).` };
    }

    const area = P_module.ringArea ? P_module.ringArea(outer) : Math.abs(P_module.area ? P_module.area(outer) : 100);
    if (Math.abs(area) < 1.0) {
      return { valid: false, error: `Building "${bName}" footprint has degenerate area (${Math.abs(area).toFixed(2)} m² < 1.0 m²).` };
    }

    const rawUse = String(b.use || '').toLowerCase().trim();
    if (!rawUse || !SUPPORTED_USES[rawUse]) {
      return { valid: false, error: `Building "${bName}" specifies unsupported building use "${b.use}". Supported uses are: residential, office, retail, hotel.` };
    }
    const mappedUse = SUPPORTED_USES[rawUse];

    validBuildings.push({
      name: bName,
      use: mappedUse,
      floors: fl,
      ftf,
      base,
      outer: outer.map(p => [p[0], p[1]])
    });
  }

  return { valid: true, buildings: validBuildings };
}
