// T-053: One-Click "Publish to Masterplan Twin" Bridge Export & Live Push.
// Builds a versioned, confidentiality-aware Masterplan Twin handoff bundle
// combining geometry, KPIs, carbon scorecard, and optional live HTTP push.
import { computeCarbonScorecard } from './carbon-scorecard.js';
import { plotRing } from './plot-edit.js';
import { validPlotHoles } from './sitecalc.js';

export const TWIN_PUBLISH_SCHEMA = 'rea-spacio.twin-publish.v1';
export const DEFAULT_TWIN_ENDPOINT = 'http://127.0.0.1:8810/api/concepts/import';

const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

/**
 * Build a structured Masterplan Twin publish bundle.
 * Strictly strips financial fields when `confidential` is true.
 */
export function buildTwinPublishBundle(project, D, alt = null, analysis = null, opts = {}) {
  const confidential = Boolean(opts.confidential ?? project?.confidential?.enabled ?? project?.confidential === true);
  const carbon = computeCarbonScorecard(project, D, analysis);
  const ring = project?.site?.plot ? plotRing(project.site.plot) : [];
  const holes = validPlotHoles(project?.site || {});

  const buildings = (D?.masses || []).map((x, i) => ({
    index: i + 1,
    id: x.m?.id || `b_${i + 1}`,
    name: x.m?.name || `Building ${i + 1}`,
    use: x.m?.use || 'residential',
    floors: x.m?.floors || 0,
    ftf_m: r2(x.m?.ftf),
    base_m: r2(x.m?.base),
    top_m: r2(x.top),
    footprint_m2: r2(x.area),
    gfa_m2: r2(x.gfa),
    nia_m2: r2(x.nia),
    shapes: x.m?.shapes || [],
  }));

  return {
    schema: TWIN_PUBLISH_SCHEMA,
    exported_at: opts.exportedAt || new Date().toISOString(),
    source_app: 'ArchiTwin Concept',
    confidential,
    project: {
      name: project?.name || 'Untitled Project',
      address: project?.site?.address || null,
      origin: project?.site?.origin || null,
      plot_area_m2: r2(D?.plotArea),
      plot_holes_area_m2: r2(D?.plotHolesArea || 0),
      plot_ring: ring,
      plot_holes: holes,
    },
    alternative: {
      id: alt?.id || null,
      name: alt?.name || 'Current Design',
      kind: alt?.kind || null,
      building_count: buildings.length,
    },
    kpis: {
      gfa_m2: r2(D?.gfa),
      nia_m2: r2(D?.nia),
      efficiency_pct: Number.isFinite(D?.efficiency) ? r2(100 * D.efficiency) : null,
      far: r2(D?.far),
      coverage_pct: r2(D?.coverage),
      height_m: r2(D?.height),
      storeys: D?.storeys ?? 0,
      units: D?.units ?? 0,
      open_space_m2: r2(D?.plotArea - D?.footprint),
      parking_required: D?.parking?.required ?? 0,
      parking_provided: D?.parking?.provided ?? 0,
    },
    feasibility: confidential
      ? null
      : (D?.feasibility
          ? {
              total_cost: r2(D.feasibility.totalCost),
              revenue: r2(D.feasibility.revenue),
              profit: r2(D.feasibility.profit),
              currency: project?.feasibility?.currency || 'AED',
            }
          : null),
    carbon_scorecard: {
      embodied_tco2e: r2(carbon.embodied.totalTco2),
      embodied_kg_per_m2: r2(carbon.embodied.intensityKgM2),
      operational_status: carbon.operational.status,
      operational_annual_tco2e: r2(carbon.operational.annualTco2),
      whole_life_50yr_tco2e: r2(carbon.wholeLife.totalTco2),
      utci_status: carbon.utci.status,
      utci_comfortable_pct: r2(carbon.utci.comfortableShare),
      al_safat_summary: carbon.alSafat?.summary || null,
    },
    buildings,
  };
}

/**
 * Validate a user-supplied Masterplan Twin push endpoint URL.
 */
export function validateTwinEndpoint(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return { ok: false, error: 'Endpoint URL is required.' };
  let parsed;
  try {
    parsed = new URL(s);
  } catch (_) {
    return { ok: false, error: 'Invalid URL format (expected http:// or https://).' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// endpoints are supported.' };
  }
  return { ok: true, url: parsed.toString() };
}

/**
 * Push a publish bundle to a Masterplan Twin endpoint via HTTP POST JSON.
 */
export async function publishBundleToTwin(rawUrl, bundle, fetchImpl = globalThis.fetch) {
  const v = validateTwinEndpoint(rawUrl);
  if (!v.ok) return { ok: false, status: 0, message: v.error };
  if (typeof fetchImpl !== 'function') {
    return { ok: false, status: 0, message: 'Fetch API is not available in this environment.' };
  }
  try {
    const resp = await fetchImpl(v.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle),
    });
    let data = null;
    try { data = await resp.json(); } catch (_) {}
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        message: data?.detail || data?.error || `HTTP ${resp.status} from ArchiTwin Hub`,
        data,
      };
    }
    return {
      ok: true,
      status: resp.status,
      message: data?.message || 'Published to ArchiTwin Hub successfully.',
      data,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: `Connection failed (${err?.message || 'network error'}). Use Download Twin Bundle (.json) for offline import.`,
    };
  }
}
