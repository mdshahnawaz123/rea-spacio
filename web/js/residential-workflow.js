// Boundary-Driven Residential Workflow Orchestrator for REA Spacio
// Handles CAD parcel confirmation, brief entry, alternative generation,
// comparison matrix, apartment floor plan viewing, and multi-format deliverable export.

import * as P from './poly.js';
import { ResidentialGenerator } from './residential-generator.js';
import { FloorPlanGenerator } from './floor-plans.js';
import { H, N } from './util.js';

export class ResidentialWorkflow {
  constructor(appContext = {}) {
    this.app = appContext; // { project, activeAltId, setPlot, switchAlt, pushUndo, refresh, toast, markDirty, commit, scene, ... }
    this.currentParcel = null;
    this.cadData = null;
    this.brief = null;
    this.generatedData = null;
    this.activeOptionId = null;
    this.restoreFromProject();
  }

  /**
   * Restore workflow state from persisted project data when available.
   */
  restoreFromProject() {
    const rw = this.app.project?.residentialWorkflow;
    if (!rw) return false;
    if (rw.parcel) this.currentParcel = rw.parcel;
    if (rw.cadData) this.cadData = rw.cadData;
    if (rw.brief) this.brief = rw.brief;
    if (rw.generatedData) this.generatedData = rw.generatedData;
    if (this.app.activeAltId) this.activeOptionId = this.app.activeAltId;
    return true;
  }

  /**
   * Returns active alternative, prioritizing live project alternative state over cached generation data.
   */
  getActiveAlternative(optId = null) {
    const id = optId || this.app.activeAltId || this.activeOptionId;
    const projectAlt = this.app.project?.alternatives?.find(a => a.id === id);
    if (projectAlt) return projectAlt;
    if (this.generatedData?.options) {
      return this.generatedData.options.find(o => o.id === id) || this.generatedData.options[0];
    }
    return null;
  }

  /**
   * Launch workflow with selected parcel from CAD inspector or Spacio site.
   */
  start(parcel, cadData = null) {
    this.currentParcel = parcel;
    this.cadData = cadData;
    if (typeof document !== 'undefined') {
      this.showBriefDrawer();
    }
  }

  showBriefDrawer() {
    let drawer = document.getElementById('residential-brief-drawer');
    if (drawer) drawer.remove();

    const p = this.currentParcel;
    const isMscp = /MSCP|CARPARK/i.test(p.layer);
    const isCommercial = /RETAIL|COMMERCIAL|OFFICE/i.test(p.layer);
    const landUseWarning = isMscp ? 'Multi-Storey Car Park (MP_MSCP)' : isCommercial ? 'Commercial / Mixed-Use' : null;

    const crsName = /EH\./i.test(p.layer) ? 'DLTM Grid' : 'CAD Coordinates (unverified CRS)';
    const hasExclusions = p.exclusions && p.exclusions.length > 0;
    // one setback goes all round here, so start from the largest one in the project brief
    const br = this.app.project?.brief || {}, briefSetback = Math.max(0, ...['setback_front', 'setback_side', 'setback_rear'].map((k) => Number(br[k]) || 0)) || 3;

    drawer = document.createElement('div');
    drawer.id = 'residential-brief-drawer';
    drawer.className = 'res-drawer-backdrop';
    drawer.innerHTML = `
      <div class="res-drawer-panel">
        <div class="res-drawer-header">
          <div class="res-header-title">
            <span class="cad-badge" style="background:#10b981;">RESIDENTIAL</span>
            <h3>Residential Design Brief & Constraints</h3>
          </div>
          <button class="cad-close-btn" id="res-brief-close">&times;</button>
        </div>

        <div class="res-drawer-body">
          <!-- Parcel Context Card -->
          <div class="res-card">
            <div class="res-card-title">Selected Parcel Information (Source CAD)</div>
            <div class="res-grid-3">
              <div>
                <span class="res-label">Parcel ID / Layer</span>
                <span class="res-val">${H(p.id || p.layer)}</span>
              </div>
              <div>
                <span class="res-label">Measured Site Area</span>
                <span class="res-val" style="color:#38bdf8;">${N(p.area)} m²</span>
              </div>
              <div>
                <span class="res-label">Site Dimensions</span>
                <span class="res-val">${p.dimensions?.width || 0}m × ${p.dimensions?.depth || 0}m</span>
              </div>
            </div>
            ${p.offset ? `<div class="res-meta-line">Origin: [${p.offset[0].toFixed(1)}, ${p.offset[1].toFixed(1)}] · ${crsName}</div>` : ''}
            ${hasExclusions ? `
              <div class="res-meta-line" style="color:#f59e0b; margin-top:6px;">
                ⚡ CAD Constraint: ${p.exclusions.length} utility/easement polygon(s) detected (${Math.round(p.exclusions.reduce((s, x) => s + x.area, 0))} m²). Will be strictly subtracted from usable buildable area.
              </div>
            ` : `
              <div class="res-meta-line" style="color:#94a3b8; margin-top:6px;">
                ℹ️ No exclusion or easement polygons detected on CAD parcel.
              </div>
            `}
          </div>

          <!-- Land Use Change Notice -->
          ${landUseWarning ? `
            <div class="res-advisory-box">
              <div class="res-advisory-header">⚠️ Land-Use Change Advisory</div>
              <p>The source masterplan designates this parcel as <strong>${landUseWarning}</strong>.</p>
              <p>This proposal develops a <strong>Residential Community</strong>. In municipal practice, changing the plot programme requires approval and a formal Master Developer review.</p>
            </div>
          ` : ''}

          <!-- Design Brief Inputs -->
          <div class="res-card">
            <div class="res-card-title">Residential Brief Parameters</div>
            <div class="res-form-grid">
              <div class="res-field">
                <label>Dwelling Typology</label>
                <select id="res-typology" class="cad-select" style="width:100%;">
                  <option value="family3" selected>Family Apartments (3-Bed · ~155 m²)</option>
                  <option value="mixed">Mixed Family (2-Bed & 3-Bed · ~115 m² avg)</option>
                  <option value="compact">Compact Urban (1-Bed & 2-Bed · ~85 m² avg)</option>
                </select>
              </div>

              <div class="res-field">
                <label>Target Home Count</label>
                <input type="number" id="res-target-homes" class="cad-select" style="width:100%;" value="60" min="1" max="500">
              </div>

              <div class="res-field">
                <label>Storeys</label>
                <select id="res-storeys" class="cad-select" style="width:100%;">
                  <option value="4" selected>4 Storeys (G+3) </option>
                  <option value="5">5 Storeys (G+4) </option>
                  <option value="6">6 Storeys (G+5) </option>
                </select>
              </div>

              <div class="res-field">
                <label>Setback from every plot edge (m)</label>
                <input type="number" id="res-setback" class="cad-select" style="width:100%;" value="${briefSetback}" min="0" max="20.0" step="0.5">
              </div>

              <div class="res-field">
                <label>Utility Corridor Width (m) [if no CAD easement]</label>
                <input type="number" id="res-utility-w" class="cad-select" style="width:100%;" value="${hasExclusions ? '0' : '0'}" min="0" max="50.0" step="1">
              </div>

              <div class="res-field">
                <label>Parking Ratio (Bays / Home)</label>
                <input type="number" id="res-parking-ratio" class="cad-select" style="width:100%;" value="1.2" min="0.5" max="3.0" step="0.1">
              </div>
            </div>
          </div>

          <!-- Amenities Checklist -->
          <div class="res-card">
            <div class="res-card-title">Communal & Recreational Amenities</div>
            <div class="res-checkbox-grid">
              <label><input type="checkbox" id="res-amenity-garden" checked> Shared Landscaped Courtyard / Gardens</label>
              <label><input type="checkbox" id="res-amenity-pool" checked> Communal Swimming Pool</label>
              <label><input type="checkbox" id="res-amenity-play" checked> Children's Play Lawn & Walking Paths</label>
              <label><input type="checkbox" id="res-amenity-ev" checked> Dedicated EV-Charging Surface Bays (10%)</label>
              <label><input type="checkbox" id="res-amenity-acc" checked> Accessible Parking Bays (5%)</label>
            </div>
          </div>
        </div>

        <div class="res-drawer-footer">
          <button id="res-btn-cancel" class="cad-btn-secondary">Cancel</button>
          <button id="res-btn-generate" class="cad-btn-primary" style="width:auto; padding: 10px 24px;">
            ✨ Generate 3 Boundary Design Alternatives
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(drawer);

    drawer.querySelector('#res-brief-close')?.addEventListener('click', () => drawer.remove());
    drawer.querySelector('#res-btn-cancel')?.addEventListener('click', () => drawer.remove());

    drawer.querySelector('#res-btn-generate')?.addEventListener('click', () => {
      const rawHomes = drawer.querySelector('#res-target-homes')?.value;
      const rawFloors = drawer.querySelector('#res-storeys')?.value;
      const rawSetback = drawer.querySelector('#res-setback')?.value;
      const rawUtilW = drawer.querySelector('#res-utility-w')?.value;
      const rawParkingRatio = drawer.querySelector('#res-parking-ratio')?.value;
      const typology = drawer.querySelector('#res-typology')?.value || 'family3';
      const amenities = {
        garden: drawer.querySelector('#res-amenity-garden')?.checked ?? true,
        pool: drawer.querySelector('#res-amenity-pool')?.checked ?? true,
        play: drawer.querySelector('#res-amenity-play')?.checked ?? true,
        ev: drawer.querySelector('#res-amenity-ev')?.checked ?? true,
        acc: drawer.querySelector('#res-amenity-acc')?.checked ?? true
      };

      const brief = {
        typology,
        targetHomes: Number.isFinite(+rawHomes) ? Math.max(1, +rawHomes) : 60,
        maxFloors: Number.isFinite(+rawFloors) ? Math.max(1, +rawFloors) : 4,
        setback: Number.isFinite(+rawSetback) ? Math.max(0, +rawSetback) : 3.0,
        utilityWidth: Number.isFinite(+rawUtilW) ? Math.max(0, +rawUtilW) : 0,
        parkingRatio: Number.isFinite(+rawParkingRatio) ? Math.max(0, +rawParkingRatio) : 1.2,
        amenities,
        exclusions: this.currentParcel.exclusions || [],
        frontEdges: Array.isArray(this.currentParcel.frontEdges) ? this.currentParcel.frontEdges : null
      };

      drawer.remove();
      this.generateOptions(brief);
    });
  }

  generateOptions(brief) {
    try {
      this.brief = brief;
      this.generatedData = ResidentialGenerator.generate(this.currentParcel.plot, brief);
      // Non-destructively populate alternatives into project
      this.populateSpacioProject(this.generatedData, false);
      this.showComparisonModal();
    } catch (err) {
      console.error(err);
      if (this.app?.toast) this.app.toast(`Generation Error: ${err.message}`);
      else if (typeof alert !== 'undefined') alert(`Generation Error: ${err.message}`);
    }
  }

  populateSpacioProject(genData, replaceAll = false) {
    const project = this.app.project;
    if (!project) return;

    // Take an undo snapshot before mutating project
    if (this.app.pushUndo) this.app.pushUndo();

    // Set site plot (clear stale plotHoles from any prior unrelated plot)
    project.site.plot = genData.plot[0].outer;
    project.site.plotHoles = [];
    project.site.frontEdges = [0];
    project.site.exclusions = this.currentParcel.exclusions || [];

    if (this.currentParcel.offset) {
      const crs = /EH\./i.test(this.currentParcel.layer) ? 'DLTM' : 'Local CAD Coordinates (CRS unverified)';
      project.site.cadReference = {
        units: this.cadData?.units || 'm',
        sourceOrigin: this.currentParcel.offset,
        layer: this.currentParcel.layer,
        sourceFile: this.cadData?.filename || 'CAD_Plan.dxf',
        coordinateSystem: crs
      };
    }

    const newAlts = genData.options.map(opt => ({
      id: opt.id,
      name: opt.name,
      tagline: opt.tagline,
      masses: opt.masses,
      conceptNotes: [opt.tagline, opt.tradeoff, opt.programNote],
      counts: opt.counts,
      checks: opt.checks,
      amenities: opt.amenities,
      parking: opt.parking,
      gardens: opt.gardens,
      residential: opt.residential,
      parkingLayout: opt.parkingLayout,
      feasible: opt.feasible,
      feasibilityWarnings: opt.feasibilityWarnings || []
    }));

    if (replaceAll || !project.alternatives || project.alternatives.length === 0) {
      project.alternatives = newAlts;
    } else {
      for (let i = 0; i < newAlts.length; i++) {
        const alt = newAlts[i];
        const origOpt = genData.options[i];
        const existing = project.alternatives.find(a => a.id === alt.id);
        if (existing) {
          // Preserve user edits on existing generated alternative by appending versioned ID
          let count = 2;
          let newId = `${alt.id}-v${count}`;
          while (project.alternatives.some(a => a.id === newId)) {
            count++;
            newId = `${alt.id}-v${count}`;
          }
          alt.id = newId;
          alt.name = `${alt.name} (Option ${count})`;
          if (origOpt) {
            origOpt.id = newId;
            origOpt.name = alt.name;
          }
        }
        project.alternatives.push(alt);
      }
    }

    // Persist complete residential workflow state on the project
    project.residentialWorkflow = {
      parcel: this.currentParcel,
      cadData: this.cadData,
      brief: this.brief,
      generatedData: {
        envelope: genData.envelope,
        utility: genData.utility,
        utilityKnown: genData.utilityKnown,
        options: genData.options.map(o => ({
          id: o.id,
          name: o.name,
          counts: o.counts,
          checks: o.checks,
          feasible: o.feasible
        }))
      },
      updatedAt: new Date().toISOString()
    };

    // Activate the first feasible alternative (or option 0)
    const preferredAlt = genData.options.find(o => o.feasible !== false) || genData.options[0];
    const targetId = preferredAlt?.id;
    this.activeOptionId = targetId;
    if (this.app) {
      try { this.app.activeAltId = targetId; } catch (_) {}
    }

    if (targetId && this.app.switchAlt) {
      this.app.switchAlt(targetId);
    } else if (targetId) {
      project.activeAlt = targetId;
    }

    if (this.app.commit) this.app.commit();
    if (this.app.markDirty) this.app.markDirty();
    if (this.app.refresh) this.app.refresh();
    if (this.app.scene?.fit) this.app.scene.fit();
  }

  showComparisonModal() {
    if (typeof document === 'undefined') return;
    let modal = document.getElementById('res-comparison-modal');
    if (modal) modal.remove();

    const options = this.generatedData.options;

    modal = document.createElement('div');
    modal.id = 'res-comparison-modal';
    modal.className = 'res-comparison-backdrop';
    modal.innerHTML = `
      <div class="res-comparison-dialog">
        <div class="res-comparison-header">
          <div class="res-header-title">
            <span class="cad-badge" style="background:#0284c7;">COMPARISON</span>
            <h3>Boundary-Driven Residential Design Alternatives</h3>
          </div>
          <button class="cad-close-btn" id="res-comp-close">&times;</button>
        </div>

        <div class="res-comparison-body">
          <div class="res-options-container">
            ${options.map((opt, i) => `
              <div class="res-option-card ${opt.id === this.activeOptionId ? 'active-opt' : ''} ${opt.feasible === false ? 'res-infeasible' : ''}" data-id="${opt.id}">
                <div class="res-opt-header">
                  <div class="res-opt-badge">OPTION 0${i + 1}</div>
                  <h4>${H(opt.name)}</h4>
                  <p class="res-opt-tagline">${H(opt.tagline)}</p>
                </div>

                <div class="res-opt-checks">
                  <div class="res-chk-tag ${opt.checks.outsideBoundary <= 0.05 ? 'pass' : 'fail'}">
                    Boundary Fit: ${opt.checks.outsideBoundary <= 0.05 ? 'Pass' : 'Violated'}
                  </div>
                  <div class="res-chk-tag ${opt.checks.outsideEnvelope <= 0.05 ? 'pass' : 'fail'}">
                    Setbacks: ${opt.checks.outsideEnvelope <= 0.05 ? 'Pass' : 'Violated'}
                  </div>
                  <div class="res-chk-tag ${opt.checks.utilityStatus === 'pass' ? 'pass' : (opt.checks.utilityStatus === 'fail' ? 'fail' : 'warning')}">
                    Utility Clear: ${opt.checks.utilityStatus === 'pass' ? 'Pass (0 m²)' : (opt.checks.utilityStatus === 'fail' ? `Violated (${opt.checks.utilityOverlap} m²)` : 'Unverified (No CAD Data)')}
                  </div>
                  <div class="res-chk-tag ${opt.checks.minimumBuildingSeparation >= 12 ? 'pass' : 'fail'}">
                    Separation: ${Number.isFinite(opt.checks.minimumBuildingSeparation) ? `${opt.checks.minimumBuildingSeparation} m` : opt.checks.minimumBuildingSeparation}
                  </div>
                  ${opt.counts.parkingShortfall > 0 ? `
                    <div class="res-chk-tag warning">
                      Surface parking short by ${opt.counts.parkingShortfall} bays
                    </div>
                  ` : ''}
                </div>

                <div class="res-opt-metrics">
                  <div class="res-metric-row">
                    <span>Residential GFA / FAR</span>
                    <strong>${N(opt.counts.residentialGfa)} m² · ${opt.counts.far.toFixed(2)}</strong>
                  </div>
                  <div class="res-metric-row">
                    <span>Site Coverage</span>
                    <strong>${N(opt.counts.buildingFootprint)} m² (${opt.counts.coveragePct.toFixed(1)}%)</strong>
                  </div>
                  <div class="res-metric-row">
                    <span>Homes & Storeys</span>
                    <strong>${opt.counts.homes} Homes · ${opt.counts.floors}</strong>
                  </div>
                  <div class="res-metric-row">
                    <span>Surface Parking Capacity</span>
                    <strong>${opt.counts.parkingBays} Bays (${opt.counts.accessibleBays} Acc, ${opt.counts.evBays} EV)</strong>
                  </div>
                  <div class="res-metric-row">
                    <span>Dedicated Gardens</span>
                    <strong>${N(opt.counts.gardenArea)} m²</strong>
                  </div>
                  <div class="res-metric-row">
                    <span>Utility Reserve</span>
                    <strong>${opt.checks.utilityStatus === 'unverified' ? 'None Recorded' : `${N(opt.counts.utilityArea)} m²`}</strong>
                  </div>
                </div>

                <div class="res-opt-notes">
                  <div class="res-notes-title">Strengths</div>
                  <ul class="res-notes-list">
                    ${opt.strengths.map(s => `<li>${H(s)}</li>`).join('')}
                  </ul>
                  <div class="res-notes-title" style="margin-top:6px; color:#f59e0b;">Trade-off</div>
                  <div class="res-tradeoff-text">${H(opt.tradeoff)}</div>
                </div>

                <div class="res-opt-actions">
                  <button class="res-btn-activate ${opt.id === this.activeOptionId ? 'active' : ''}" data-id="${opt.id}">
                    ${opt.id === this.activeOptionId ? '✔ Active in 3D Model' : 'Activate in 3D Model'}
                  </button>
                  <button class="res-btn-plan" data-id="${opt.id}">
                    📐 View Apartment Floor Plan
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="res-comparison-footer">
          <div class="res-export-tools">
            <span class="cad-label">Export Deliverables:</span>
            <button id="res-btn-export-dxf" class="cad-btn-secondary" title="Export layered CAD DXF">
              📄 Layered DXF
            </button>
            <button id="res-btn-export-sheet" class="cad-btn-secondary" title="Export concept architectural sheet">
              📑 Concept Presentation Sheet (SVG)
            </button>
            <button id="res-btn-export-ifc" class="cad-btn-secondary" title="Export OpenBIM IFC 4.0">
              🏢 OpenBIM IFC 4.0
            </button>
          </div>
          <button id="res-comp-done" class="cad-btn-primary" style="width:auto; padding: 8px 24px;">
            Done & Continue Editing
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('#res-comp-close')?.addEventListener('click', () => modal.remove());
    modal.querySelector('#res-comp-done')?.addEventListener('click', () => modal.remove());

    modal.querySelectorAll('.res-btn-activate').forEach(btn => {
      btn.addEventListener('click', () => {
        const optId = btn.dataset.id;
        this.activateOption(optId);
        modal.querySelectorAll('.res-option-card').forEach(c => {
          c.classList.toggle('active-opt', c.dataset.id === optId);
        });
        modal.querySelectorAll('.res-btn-activate').forEach(b => {
          const isActive = b.dataset.id === optId;
          b.classList.toggle('active', isActive);
          b.textContent = isActive ? '✔ Active in 3D Model' : 'Activate in 3D Model';
        });
      });
    });

    modal.querySelectorAll('.res-btn-plan').forEach(btn => {
      btn.addEventListener('click', () => {
        const optId = btn.dataset.id;
        const opt = this.getActiveAlternative(optId) || this.generatedData.options.find(o => o.id === optId) || this.generatedData.options[0];
        FloorPlanGenerator.showModal({ alternative: opt, block: opt.masses?.[0] });
      });
    });

    modal.querySelector('#res-btn-export-dxf')?.addEventListener('click', () => this.exportLayeredDXF());
    modal.querySelector('#res-btn-export-sheet')?.addEventListener('click', () => this.exportConceptSheet());
    modal.querySelector('#res-btn-export-ifc')?.addEventListener('click', () => {
      document.getElementById('btn-export-ifc')?.click();
    });
  }

  activateOption(optionId) {
    this.activeOptionId = optionId;
    if (this.app.switchAlt) {
      this.app.switchAlt(optionId);
    } else if (this.app.project) {
      this.app.project.activeAlt = optionId;
      if (this.app.commit) this.app.commit();
      if (this.app.refresh) this.app.refresh();
    }
    if (this.app.scene?.fit) this.app.scene.fit();
    if (this.app.toast) this.app.toast(`Activated alternative "${optionId}" in 3D View`);
  }

  exportLayeredDXF() {
    const activeId = this.app.activeAltId || this.activeOptionId;
    const opt = this.getActiveAlternative(activeId) || this.generatedData?.options?.[0] || {};
    const origin = this.currentParcel?.offset || [0, 0];

    // Synchronize live mass footprints with export
    const liveResShapes = opt.masses?.flatMap(m => m.shapes || []) || [];
    const residentialRegion = liveResShapes.length ? P.unionAll(liveResShapes.map(s => [s])) : (opt.residential || []);

    const tags = [
      [0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1015'], [9, '$INSUNITS'], [70, 6], [0, 'ENDSEC'],
      [0, 'SECTION'], [2, 'ENTITIES']
    ];

    const layers = [
      { key: 'plot', name: 'REA_PLOT', region: this.generatedData?.plot || (this.app.project?.site?.plot ? [P.norm({ outer: this.app.project.site.plot, holes: [] })] : []), color: 7 },
      { key: 'envelope', name: 'REA_ENVELOPE', region: this.generatedData?.envelope, color: 1 },
      { key: 'utility', name: 'REA_UTILITY', region: this.generatedData?.utility, color: 2 },
      { key: 'residential', name: 'REA_HOMES', region: residentialRegion, color: 30 },
      { key: 'parking', name: 'REA_PARKING', region: opt.parking, color: 8 },
      { key: 'gardens', name: 'REA_GARDEN', region: opt.gardens, color: 3 },
      // stalls and aisles as revalidated against the current design (not the generation-time counts)
      ...this.liveParkingLayers(activeId)
    ];

    for (const l of layers) {
      if (!l.region || !l.region.length) continue;
      for (const shape of l.region) {
        for (const ring of [shape.outer, ...(shape.holes || [])]) {
          tags.push([0, 'LWPOLYLINE'], [100, 'AcDbEntity'], [8, l.name], [62, l.color], [100, 'AcDbPolyline'], [90, ring.length], [70, 1]);
          for (const p of ring) {
            tags.push([10, (p[0] + origin[0]).toFixed(4)], [20, (p[1] + origin[1]).toFixed(4)]);
          }
        }
      }
    }

    tags.push([0, 'ENDSEC'], [0, 'EOF']);
    const dxfContent = tags.map(([c, v]) => `${c}\n${v}\n`).join('');
    const blob = new Blob([dxfContent], { type: 'application/dxf' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${opt.id || 'res'}-residential-concept.dxf`;
    a.click();
  }

  /** Revalidated surface parking of the active design: counted / not-counted bays and the usable aisles. */
  liveAccess(activeId) {
    const D = this.app.design;
    return D && (this.app.activeAltId === activeId || !activeId) ? D.parking?.surfaceAccess || null : null;
  }
  liveParkingLayers(activeId) {
    const a = this.liveAccess(activeId);
    if (!a) return [];
    return [
      { key: 'aisles', name: 'REA_PARKING_AISLES_USABLE', region: a.drivable, color: 5 },
      { key: 'bays', name: 'REA_PARKING_BAYS_COUNTED', region: a.counted.flat(), color: 3 },
      { key: 'lost', name: 'REA_PARKING_BAYS_NOT_COUNTED', region: a.stalls.filter((x) => x.status !== 'reachable').flatMap((x) => x.shape), color: 1 }
    ];
  }

  exportConceptSheet() {
    const activeId = this.app.activeAltId || this.activeOptionId;
    const opt = this.getActiveAlternative(activeId) || this.generatedData?.options?.[0] || {};
    const liveResShapes = opt.masses?.flatMap(m => m.shapes || []) || [];
    const residentialRegion = liveResShapes.length ? P.unionAll(liveResShapes.map(s => [s])) : (opt.residential || []);
    const ring = this.generatedData?.plot?.[0]?.outer || this.app.project?.site?.plot;
    if (!ring) return;
    const b = P.bbox(ring);
    const sheetW = 1800, sheetH = 1300;
    const scale = Math.min(1050 / (b.x1 - b.x0 || 100), 800 / (b.y1 - b.y0 || 100));
    const ox = 70 + (1050 - (b.x1 - b.x0) * scale) / 2;
    const oy = 230 + (800 - (b.y1 - b.y0) * scale) / 2;
    const proj = (p) => [ox + (p[0] - b.x0) * scale, oy + (b.y1 - p[1]) * scale];

    const pathSVG = (region, fill, stroke = 'none', width = 1) => {
      const out = [];
      for (const s of region || []) {
        const d = [];
        for (const r of [s.outer, ...(s.holes || [])]) {
          d.push('M ' + r.map(p => proj(p).map(v => v.toFixed(1)).join(',')).join(' L ') + ' Z');
        }
        out.push(`<path d="${d.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`);
      }
      return out.join('\n');
    };

    const lines = [];
    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheetW} ${sheetH}" width="${sheetW}" height="${sheetH}">`);
    lines.push(`<rect width="${sheetW}" height="${sheetH}" fill="#f8fafc"/>`);
    lines.push(`<rect width="${sheetW}" height="140" fill="#0f172a"/>`);
    lines.push(`<text x="50" y="52" font-family="sans-serif" font-size="16" fill="#38bdf8" font-weight="700" letter-spacing="1">ARCHITWIN CONCEPT · RESIDENTIAL CONCEPT PRESENTATION</text>`);
    lines.push(`<text x="50" y="102" font-family="sans-serif" font-size="34" fill="#ffffff" font-weight="700">${H((opt.name || 'RESIDENTIAL CONCEPT').toUpperCase())} — ${opt.counts?.homes || 0} HOMES</text>`);
    lines.push(`<text x="${sheetW - 50}" y="60" font-family="sans-serif" font-size="22" fill="#ffffff" font-weight="700" text-anchor="end">${H(this.currentParcel?.id || 'SITE PARCEL')}</text>`);
    lines.push(`<text x="${sheetW - 50}" y="98" font-family="sans-serif" font-size="15" fill="#94a3b8" text-anchor="end">${N(opt.counts?.plot || 0)} m² Site · G+${opt.counts?.floors?.split('+')?.[1] || 3} Residential Community</text>`);

    // Site Plan Card
    lines.push(`<rect x="40" y="170" width="1120" height="970" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>`);
    lines.push(`<text x="70" y="215" font-family="sans-serif" font-size="16" fill="#475569" font-weight="700">CONCEPT SITE & MASSING PLAN</text>`);

    // Geometry paths
    if (this.generatedData?.plot) lines.push(pathSVG(this.generatedData.plot, '#f1f5f9', '#0f172a', 2.5));
    if (this.generatedData?.utilityKnown && this.generatedData?.utility?.length) {
      lines.push(pathSVG(this.generatedData.utility, '#fef3c7', '#d97706', 1.5));
    }
    lines.push(pathSVG(opt.parking, '#e2e8f0', '#64748b', 1));
    lines.push(pathSVG(opt.gardens, '#dcfce7', '#16a34a', 1.5));
    lines.push(pathSVG(residentialRegion, '#fed7aa', '#c2410c', 2));

    // North arrow
    lines.push(`<circle cx="1110" cy="230" r="18" fill="#f8fafc" stroke="#475569" stroke-width="1.5"/>`);
    lines.push(`<text x="1110" y="235" font-family="sans-serif" font-size="14" fill="#0f172a" font-weight="700" text-anchor="middle">N</text>`);

    // Schedule panel
    lines.push(`<rect x="1190" y="170" width="570" height="970" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>`);
    lines.push(`<text x="1220" y="215" font-family="sans-serif" font-size="18" fill="#0f172a" font-weight="700">AREA & FEASIBILITY SCHEDULE</text>`);

    const rows = [
      ['Total Site Area', `${N(opt.counts.plot)} m²`],
      ['Ground Building Footprint', `${N(opt.counts.buildingFootprint)} m² (${opt.counts.coveragePct.toFixed(1)}% coverage)`],
      ['Residential GFA', `${N(opt.counts.residentialGfa)} m² (FAR ${opt.counts.far.toFixed(2)})`],
      ['Total Home Count', `${opt.counts.homes} Apartments (${opt.counts.floors})`],
      ...(() => { const a = this.liveAccess(activeId); return a ? [['Surface Parking (revalidated)', `${a.bays} of ${a.recorded} recorded bays reachable`], ['Parking Entry', a.entryStatus === 'recorded' ? 'Recorded entry' : `${a.entryStatus} — not verified accessible parking`]]
        : [['Surface Parking Capacity', `${opt.counts.parkingBays} Bays (${opt.counts.accessibleBays} Acc, ${opt.counts.evBays} EV) · generation-time count`]]; })(),
      ['Target Parking Shortfall', `${opt.counts.parkingShortfall} Bays`],
      ['Dedicated Communal Garden', `${N(opt.counts.gardenArea)} m² shared landscape`],
      ['Utility Reserve Open Space', opt.checks.utilityStatus === 'unverified' ? 'No CAD Exclusion Recorded' : `${N(opt.counts.utilityArea)} m² unbuilt corridor`],
      ['Building Separation', `Minimum ${opt.checks.minimumBuildingSeparation} m between blocks`]
    ];

    let ry = 265;
    for (const [k, v] of rows) {
      lines.push(`<text x="1220" y="${ry}" font-family="sans-serif" font-size="12" fill="#64748b" font-weight="600" text-transform="uppercase">${k}</text>`);
      lines.push(`<text x="1220" y="${ry + 22}" font-family="sans-serif" font-size="15" fill="#0f172a" font-weight="700">${v}</text>`);
      ry += 65;
    }

    // Disclaimer
    lines.push(`<rect x="1210" y="870" width="530" height="240" rx="8" fill="#fef3c7" stroke="#f59e0b" stroke-width="1"/>`);
    lines.push(`<text x="1230" y="905" font-family="sans-serif" font-size="13" fill="#92400e" font-weight="700">PLANNING & REZONING DISCLAIMER</text>`);
    lines.push(`<text x="1230" y="935" font-family="sans-serif" font-size="12" fill="#b45309">1. Concept feasibility option developed to actual parcel boundary.</text>`);
    lines.push(`<text x="1230" y="960" font-family="sans-serif" font-size="12" fill="#b45309">2. Replaces original masterplan programme with residential brief.</text>`);
    lines.push(`<text x="1230" y="985" font-family="sans-serif" font-size="12" fill="#b45309">3. Master Developer & Civil Defense approvals required.</text>`);
    lines.push(`<text x="1230" y="1010" font-family="sans-serif" font-size="12" fill="#b45309">4. Utility corridor remains unbuilt and open to sky.</text>`);
    lines.push(`<text x="1230" y="1035" font-family="sans-serif" font-size="12" fill="#b45309">5. Detailed MEP, parking circulation & structural design required.</text>`);

    lines.push(`</svg>`);

    const svgContent = lines.join('\n');
    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = new Blob([svgContent], { type: 'image/svg+xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${opt.id}-concept-presentation-sheet.svg`;
      a.click();
    }
    return svgContent;
  }
}
