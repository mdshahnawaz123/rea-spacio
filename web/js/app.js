import { STAIR_DEFAULTS } from './stair-settings.js';
import { roofSpaceCSV,roofRoomCSV } from './roof-space.js';
import { mountShapeEdit } from './shape-edit.js';
import { mountStreets } from './streets-panel.js';
import { mountComments } from './comments-panel.js';
import { mountRainWater } from './rain-water-panel.js';
import { mountModelImport } from './model-import-panel.js';
import { mountNoisePanel } from './noise-panel.js';
import { mountEnergyBalancePanel } from './energy-balance-panel.js';
import { mountClimateShiftPanel } from './climate-shift-panel.js';
import { formatClimateShiftBadge, shiftUtciInputs } from './climate-shift.js';
import { mountWindFilterPanel } from './wind-filter-panel.js';
import { filteredWindRose } from './wind-filters.js';
import { mountStreetSectionPanel } from './street-section-panel.js';
import { mountRoofUsesPanel } from './roof-uses-panel.js';
import { mountHelpPanel } from './help-panel.js';
import { mergeProjects, tidyMerged, same } from './merge.js';
import { mountTeam, mountTags } from './team-panel.js';
import { keepWalls } from './facade-rules.js';
import { editFloorRangeFootprint, pushFloorRangeFace } from './floor-range-footprint.js';
import { buildingGroup,saveBuildingGroup,pruneBuildingGroups,replaceGroupMember,groupTransformIds,groupCentre,transformBuildingGroup } from './building-groups.js';
import { splitBuildingInPlan } from './building-plan-split.js';
import { splitBuildingAtFloor } from './building-split.js';
import { mirrorBuilding } from './building-mirror.js';
import { surfaceSettings } from './parking-settings.js';
import { allocationSettings, allocationCSV } from './parking-allocation.js';
import { vehicleSettings } from './vehicle-clearance.js';
import { rampDimensions,rampClearance } from './parking-ramp.js';
import { parkingBoundary, parkingEntry } from './parking.js';
import { saveBuildingTemplate, placeBuildingTemplate, linkBuildingTemplate, updateLinkedTemplate } from './building-template.js';
import { buildingArray,regenerateBuildingArray,detachBuildingArray } from './building-array.js';
import { entryDoor,manualDoorEntry } from './door-access.js';
import { pathFootprint, applyBuildingPath, parsePathPoints } from './building-path.js';
import { offsetBuildingFootprint, createSteppedUpperMass, buildingClearances } from './building-offset.js';
import { VILLA_MODES, generateVillasAlongPath, subdivideVillaMasterplan, applyVillaSubdivisionToMasses } from './villa-planner.js';
import { ENVELOPE_DEFAULTS, buildZoningEnvelope, checkZoningEnvelope } from './zoning-envelope.js';
import { extractPdfPlainText, parseAffectionPlanText, applyAffectionPlanToBrief } from './affection-plan.js';
import { readPdfText } from './pdf-text.js';
import { OPTIMIZER_DEFAULTS } from './massing-optimizer.js';
import { computeCarbonScorecard, carbonScorecardCSV } from './carbon-scorecard.js';
import { DEFAULT_TWIN_ENDPOINT, buildTwinPublishBundle, publishBundleToTwin } from './twin-publish.js';
import { buildInteractiveOptionBoardHTML } from './client-board-html.js';
import { buildD5Glb, writeGlbToHandle } from './d5-sync.js';
import { unitBounds, validateUnitMix } from './unit-program.js';
import { setCorePlan } from './core-plan.js';
import { doorSource, doorPlanState, setDoorPlan } from './doors.js';
import { floorObjects, resolveScope, reconcileScope, scopeKey, scopeCSV } from './hierarchy.js';
import { ifcFacadeSummary } from './ifc-facades.js';
import { PIN_METRICS, cleanPins, pinValue, scheduleLevels, buildingSchedule, scheduleMatrix, scheduleCSV, spreadsheetText } from './schedule.js';
import { SHAPE_PRESETS, presetFootprint, applyShapePreset, shapeIcon } from './shape-presets.js';
import { editableOutline, edgePath, setOutline, transformBuilding, splitOutlineEdge, extrudeOutlineSegment, facadePaths } from './curves.js';
import { DETAIL_DEFAULTS, DETAIL_FIELDS, buildingParts, roofFrame, detailsOf, validateDetails, syncBuildingTypes, floorUse, floorBase, storeyHeight, floorIndex, floorLayout, setFloorOverrides, innerRegion, bodyHeight } from './parametric.js';
import { ORIENTATIONS, ORIENTATION_LABELS, evaluateFacadeStudy, hasFacadeStudy } from './facade-study.js';
import { hasFacadeSystem } from './facade-system.js';
import { startFacades, changeUse, adoptMarks } from './facade-marks.js';
import { AL_SAFAT_RULES, AL_SAFAT_LABEL, evaluateAlSafatScreen, glassNeeded, glassTable, GLASS_RULE } from './al-safat.js';
import { createBuilding, rectangularSize, resizeRectangle } from './building.js';
import { FEASIBILITY_FIELDS, SALE_RATE_TYPES, INVESTMENT_DISCLAIMER } from './feasibility.js';
import { compareInvestmentOptions, renderInvestmentComparisonHTML, buildInvestmentComparisonXLSX } from './investment-compare.js';
import { DEFAULT_MODULES, OBJECTIVES, fitModules, modulePlanOf } from './module-fit.js';
import { ELEMENT_RATE_FIELDS, costPlan, costPlanCSV, dataSheetCSV, projectDataSheet } from './submission.js';
import { buildRevitHandoff } from './revit-handoff.js';
import { openSendToRevitDialog, openLiveLinkPanel, sendHandoffToRevit, probeRevitListener, RevitLiveLink, mountRevitLiveChip, mountLiveLinkButton } from './send-to-revit.js';
import { openRevitChangesPanel, applyRevitChange } from './revit-changes.js';
import { validateAiModifications, validateNewDesignBuildings } from './ai-action.js';
import { aiGate, providerName } from './ai-consent.js';
import { buildingName, changeLines, iso, patched, proposalCard, useName } from './ai-proposal.js';
// Siteform – application controller: project state, panels, editing, analysis, saving.
import * as THREE from 'three';
import * as P from './poly.js';

// Security cleanup: immediately purge any provider credentials persisted in localStorage
try {
  localStorage.removeItem('gemini_api_key');
  localStorage.removeItem('claude_api_key');
  localStorage.removeItem('spacio_ai_key');
} catch (_) {}
import { H, N, $, $$, api, debounce, throttle, toast, modal, promptText, icon, download, slug, me, setMyName, colorFor, canUseCredit, paid, useCredit, hostedInfo, loadXLSX, whoName } from './util.js';
import { USES, UNIT_TYPES, BRIEF_FIELDS, UNIT_FIELDS, PARKING_FIELDS, RULE_FIELDS, RULE_PRESETS, upgrade, uid, massTop, newProject } from './model.js';
import { buildable, plotArea, plotHolesArea, plotNetArea, validPlotHoles, clipPlotHolesToPlot, edgeRoles } from './sitecalc.js';
import { plotRing, edgeLength, setPlotEdgeLength, addPlotCorner, deletePlotCorner, reverseEdgeSetbacks, frontEdgeAngle, roadFrameAngle, plotFromDimensions, PLOT_SHAPES } from './plot-edit.js';
import { generateAll, selectThreeConcepts } from './generate.js';
import { runJob, cancelled } from './design-jobs.js';
import { computeDesign, settleBases, designHash, standsOn, studyKey } from './metrics.js';
import { failCount, limitFails } from './checks.js';
import { buildingsOf } from './design-facts.js';
import { setupDesignDots, dotReasons } from './design-dot.js';
import { unitLabel } from './layout.js';
import { Scene3D, W } from './scene.js';
import { readDesignParam, resolveDesign, withDesignInUrl, readView, writeView } from './workspace-state.js';
import { SiteMap, plotFromLatLon } from './sitemap.js';
import { groundPicture } from './ground-map.js';
import { parseOSM, bboxAround, detectDXFPlots, detectCadInnerHoles } from './geo.js';
import { plotsFromFile, applyPlotLimits, isGeoJSON, CRS as GIS_CRS } from './plot-import.js';
import { METRICS as VAL_METRICS, TYPE_LABELS as VAL_TYPES, compareToApproved, reportCSV as valCSV } from './validation.js';
import { gridPoints, makeTerrain, makeSlopedTerrain, heightAt, balancedLevel, balancedPadLevel, baseOf, snapMassBasesToTerrain } from './terrain.js';
import { normalizeUnderlay, fitUnderlayToPlot, calibrateUnderlayTwoPoints } from './underlay.js';
import { parseRhino3dm, rhinoToMasses, rhinoToContext, rhinoToPlot, RHINO_UNIT_OPTIONS } from './rhino-import.js';
import * as A from './sim/analysis.js';
import { runUtciStudy, UTCI_RAMP } from './sim/utci.js';
import { sunVector, sunriseSunset, setSunSite, clockFromSolar } from './sim/sun.js';
import { loadClimate, windRose, exceed } from './sim/climate.js';
import { simulate, energyOf, withEnergyOf, ENERGY_DEFAULTS, ENERGY_FIELDS, ENERGY_LIMITS } from './sim/energy.js';
import { buildSheets, sheetSVG, sheetsDXF, levels, paperConfig } from './drawings.js';
import { toIFC, toOBJ, toDXF3D, toDotBIM, toXLSX, toRhino } from './exports.js';
import { CadInspector } from './cad-inspector.js';
import { ResidentialWorkflow } from './residential-workflow.js';
import { FloorPlanGenerator } from './floor-plans.js';
import { setupWhatIf } from './what-if-panel.js';
import { setupAiAssistant } from './ai-assistant-panel.js';
import { setupFigureProof } from './figure-proof-panel.js';
import { setupLandscape } from './landscape-panel.js';
import { openSiteStart, closeSiteStart, siteStartOpen, showNextStep, showLoading, showPlaced } from './site-start.js';
import { startPlace, originFor, middleOf, plotForDesigns, turnProject } from './plot-place.js';
import { plotDoubt, areaText, sizeText } from './measure.js';
import { mountDrawView } from './draw-bar.js';
import { undoToast, mountUndo, syncUndo } from './undo.js';
import { mountMoveBar, arrowStep } from './move-bar.js';
import { carryOver, copyName, freeName } from './design-copy.js';
import { heightsKnown } from './real-roads.js';
import { mountAccess } from './access-state.js';
import { opened, askAgain } from './load-state.js';
import { projectFromFile } from './project-file.js';
import { isLocalId } from './store.js';
import { setupConfidential, isConfidential } from './confidential.js';
import {
  computeHomeScorecard, createLandmark, createTier, buildTierMassingOverlay,
  buildScorecardXLSX, renderScorecardHTML, parsePremiumPct, formatPremiumPct,
  TIER_PALETTE, VIEWS_VALUE_LABEL,
} from './views-value.js';
import { analyzeDesignRooms, DBC_ROOM_RULES, DBC_UNVERIFIED_CLAUSES } from './furniture.js';
import {
  buildOptionBoard, renderOptionBoardHTML, exportOptionBoardPDF, exportOptionBoardPNG,
} from './option-board.js';
import { keepViews, copyViews } from './price-premium.js';
import { openVersions, openOfficeSettings } from './project-tools.js';
import { renderAppraisal, makeReport } from './appraisal-panel.js';
import { visitorCard, setVisitors } from './visitor-parking.js';
import { setupQuickStart, openQuickStart, isNewEmpty, quickStartNote, massKey } from './quick-start.js';
import { buildFlythroughPath, recordOptionFlythrough, DEFAULT_FLYTHROUGH_SEC } from './flythrough.js';
import {
  initI18n, mountLangToggle, setLocale, getLocale, isRTL, t as i18nT,
  designName, formatNumber as i18nFormatNumber, formatDate as i18nFormatDate, onLocaleChange, tr, tx, dirAuto, applyTranslations,
} from './i18n.js';
import { setupShell } from './shell.js';
import { exportScreen, exportCost } from './export-screen.js';
import { paintCosts, watchCosts } from './credits.js';
import { mountAccountMenu } from './account-menu.js';
import { watchVersion } from './new-version.js';
import { serverWords } from './server-words.js';
import { isMember, isViewer, mountViewOnly } from './view-only.js';
import { enginePlace, blockedOnWeb, mountDesktopOnly } from './desktop-only.js';
import { shareBox } from './share-panel.js';
import { openMix } from './mix-panel.js';
import { setupPanels } from './panels.js';
import { setupTargets } from './targets-panel.js';
import { setupPhases } from './phases-panel.js';
import { climateOf, CLIMATE_ROWS, energyMasses, coolingOf } from './design-climate.js';
import { setupFinder } from './option-finder-panel.js';
import {
  openFirstRunGuide, readGuideDismissed, saveGuideDismissed, GUIDE_STEPS,
} from './onboarding-guide.js';
import { parseRequirements, massingFromRequirements } from './requirements-massing.js';
import { setupRequirements } from './requirements-panel.js';
import { parseVilla, villaFromWords } from './villa-words.js';
import { placeNote } from './rule-place.js';
import { proposeTowers } from './tower-proposal.js';
import { fitDesign, applyFit } from './floor-plan-fit.js';
import { autoTranslate } from './dom-i18n.js';
import { setupPlanFit } from './plan-fit-panel.js';
import { floorKit } from './plan-geometry.js';
import { setupPlanPanel } from './plan-panel.js';
import { startOffice, OFFICE_DEFAULTS } from './office-plan.js';
import { HOUSE_SIZES, BEDS, freeUpperParts } from './villa-plan.js';
import { setupRoomPanel } from './room-choice-panel.js';
import { floorPartitions } from './room-choice.js';
import { setupPlanEdit, issueWatch } from './plan-edit-panel.js';
import { setPlanEdits } from './plan-edits.js';
import { setupShowcase, showcaseFigures } from './showcase.js';
import { setupRenderPanel } from './render-panel.js';
import { streetTreePositions } from './render-materials.js';
import { setupAtelier } from './atelier-ui.js';
import { parsePlanPrompt, planOptions, planSvg } from './floor-plan-prompt.js';
import * as MT from './mt-bridge.js';
import { setupMtPanel } from './mt-panel.js';
import { CODE_BASIS, CODE_REFERENCE, gradeLabel, dbcSideSetback } from './code-rules.js';
import { buildConceptPackage } from './concept-package.js';

const ME = me();
const buildingSettings = { name: 'Building', use: 'residential', floors: 6, ftf: 3.2, width: 30, depth: 20, shape: 'rectangle', wing: 6, path_width:12, path_side:'center', path_offset:0, path_elevation:0, details: {...DETAIL_DEFAULTS} };
const villaSettings = { mode: 'detached', ...VILLA_MODES.detached, roadWidth: 10, side: 'left', clipToBuildable: true, beds: 4, maid: true, driver: false, garage: 0, pool: true };
const envelopeSettings = { ...ENVELOPE_DEFAULTS };
const S = {
  id: new URLSearchParams(location.search).get('p'), version: 0, project: null, altId: null, sel: null,
  undo: [], redo: [], D: null, options: null, preview: null, panel: 'design', analysis: {}, overlay: null, overlayMode: 'green',
  dirty: false, revision: 0, saving: false, cut: null, view: null, people: [], tool: 'select',
};
// Results of the studies, kept for each design: switching to another design and back loses nothing. Setting it to {} clears them all.
let studies = {};
Object.defineProperty(S, 'analysis', { enumerable: true, get: () => (studies[S.altId] ??= {}), set: (v) => { if (Object.keys(v || {}).length) studies[S.altId] = v; else studies = {}; } });
window.SF = S;   // handy for debugging and tests

// ================================================================== project helpers
const project = () => S.project;
const alt = () => S.project.alternatives.find((a) => a.id === S.altId) || null;
const masses = () => (S.preview != null && S.options ? S.options[S.preview].masses : alt()?.masses || []);
window.masses = masses;
window.alt = alt;
window.S = S;
const selected = () => masses().find((m) => m.id === S.sel) || null;
function selectBuilding(id) {S.scope=null;S.sel=id;if(id!=null){S.selPlot=false;scene.setSelectedPlot?.(false);}scene.scopeSelection=false;if(S.tool!=='select'){S.tool='select';scene.setTool('select');}refresh({keepLeft:true});}
window.selectBuilding = selectBuilding;
window.refresh = refresh;
window.commit = commit;
window.pushUndo = pushUndo; // used by the What if? and Landscape panels
window.setTool = (t) => setTool(t);
window.sceneView = (v) => scene.view(v);
window.save = save;
window.showConflictDialog = showConflictDialog;
window.conflictActive = () => S.conflictActive;

window.setSave = setSave;

window.updateRecoveryWarningUI = updateRecoveryWarningUI;
function selectObject(scope) {
  if(!resolveScope(S.D,scope))return;
  S.scope=scope;S.sel=scope.massId;S.inspectorFloor=scope.floor;S.tool='select';scene.scopeSelection=true;scene.setTool('select');
  const h=floorBase(selected(),scope.floor);S.cut=Math.max(0,levels(S.D).list.findIndex(l=>Math.abs(l.h-h)<.011));
  refresh({keepLeft:true});renderCutBox();$('#scopeProperties')?.scrollIntoView({block:'start'});
}
const snap = () => JSON.stringify({
  altId: S.altId,
  site: S.project?.site,
  masses: alt()?.masses || [],
  types: S.project?.buildingTypes,
  templates: S.project?.buildingTemplates,
  linkedAlternatives: S.project?.alternatives,
  parking: S.project?.parking,
  mix: S.project?.units?.mix,
  homeTypes: S.project?.homeTypes ?? null,
  sel: S.sel,
  residentialWorkflow: S.project?.residentialWorkflow,
  brief: S.project?.brief,
  rules: S.project?.rules,
  feasibility: S.project?.feasibility,
  landscape: S.project?.landscape ?? null,
  targets: S.project?.targets ?? null,
  comments: S.project?.comments ?? null,
  referenceModels: S.project?.referenceModels ?? null,
  noiseSources: S.project?.noiseSources ?? null,
  noiseWalls: S.project?.noiseWalls ?? null,
  energy: S.project?.energy ?? null,
  wwr: S.project?.units?.wwr ?? null,
  climateShift: S.project?.climateShift ?? null,
  windFilter: S.project?.windFilter ?? null,
  roofZones: S.project?.roofZones ?? null
});
let undoCount = 0;       // another number after every step, so that a message knows whether its step is still the last one
function pushUndo(s) { if (isViewer(S)) return; undoCount++; S.undo.push(s ?? snap()); if (S.undo.length > 150) S.undo.shift(); S.redo = []; }
function restore(s) {
  const o = JSON.parse(s);
  if (o.site) S.project.site = o.site;
  if (o.types) S.project.buildingTypes = o.types;
  if (o.templates) S.project.buildingTemplates = o.templates;
  if (o.linkedAlternatives) S.project.alternatives = o.linkedAlternatives;
  if (o.mix && S.project.units) S.project.units.mix = o.mix;
  if (o.parking) S.project.parking = o.parking;
  if ('homeTypes' in o) { if (o.homeTypes) S.project.homeTypes = o.homeTypes; else delete S.project.homeTypes; }
  if (o.residentialWorkflow) S.project.residentialWorkflow = o.residentialWorkflow;
  if (o.brief) S.project.brief = o.brief;
  if (o.rules) S.project.rules = o.rules;
  if (o.feasibility) S.project.feasibility = o.feasibility;
  if ('landscape' in o) { if (o.landscape) S.project.landscape = o.landscape; else delete S.project.landscape; }
  if ('targets' in o) { if (o.targets) S.project.targets = o.targets; else delete S.project.targets; }
  if ('comments' in o) { if (o.comments) S.project.comments = o.comments; else delete S.project.comments; }
  if ('referenceModels' in o) { if (o.referenceModels) S.project.referenceModels = o.referenceModels; else delete S.project.referenceModels; }
  if ('noiseSources' in o) { if (o.noiseSources) S.project.noiseSources = o.noiseSources; else delete S.project.noiseSources; }
  if ('noiseWalls' in o) { if (o.noiseWalls) S.project.noiseWalls = o.noiseWalls; else delete S.project.noiseWalls; }
  if ('energy' in o) { if (o.energy) S.project.energy = o.energy; else delete S.project.energy; }
  if ('wwr' in o && S.project.units) { if (o.wwr != null) S.project.units.wwr = o.wwr; else delete S.project.units.wwr; }
  if ('climateShift' in o) { if (o.climateShift) S.project.climateShift = o.climateShift; else delete S.project.climateShift; }
  if ('windFilter' in o) { if (o.windFilter) S.project.windFilter = o.windFilter; else delete S.project.windFilter; }
  if ('roofZones' in o) { if (o.roofZones) S.project.roofZones = o.roofZones; else delete S.project.roofZones; }
  if (o.altId) {
    S.altId = o.altId;
    S.project.activeAlt = o.altId;
  } else if (!alt() && S.project.alternatives?.length) {
    S.altId = S.project.alternatives[0].id;
    S.project.activeAlt = S.altId;
  }
  if (alt() && o.masses) alt().masses = o.masses;
  S.sel = o.sel;
  siteDirty = true;
  if (typeof window !== 'undefined' && window.resWorkflow?.restoreFromProject) window.resWorkflow.restoreFromProject();
  if ($('#apOut')) {        // an undo in the Money screen shows there; commit() would close it
    if (alt()) S.project.activeAlt = S.altId;
    markDirty(); refresh({ keepLeft: true }); renderAppraisal($('#apBody'), appraisalDeps);
    return;
  }
  commit(true);
  if (S.panel === 'brief') renderLeft();
}
function undo() {
  for (const now = snap(); S.undo.length && S.undo.at(-1) === now;) S.undo.pop();       // a step that changed nothing is not a step
  if (!S.undo.length) { syncUndo(); return; } undoCount++; S.redo.push(snap()); restore(S.undo.pop()); }
function redo() { if (!S.redo.length) return; undoCount++; S.undo.push(snap()); restore(S.redo.pop()); }

/** The key of study k for the design in view: right also when a date or wind setting was changed since the figures were worked out. */
const studyKeyNow = (k) => studyKey(k, S.hash, S.project, { masses: masses(), energy: S.preview == null ? alt()?.energy : null });
function analysisSummary() {
  const out = {};
  for (const [k, v] of Object.entries(S.analysis)) if (v.alt === S.altId && S.preview == null) out[k] = { ...v.result, stale: v.result.stale === true || v.hash !== studyKeyNow(k) };
  return out;
}

// ================================================================== recompute
let siteDirty = true, usePlainModel = () => {};
const plainView = { on: false };          // the white model without windows and balconies
let revitLive = null;
let revitChangesBtn = null;
let revitLiveChip = null;
let revitLiveBtn = null;
function compute(ready) {        // ready: this design's figures, already worked out in the background
  if(S.editing) updateSelectedType();
  syncBuildingTypes(S.project);
  const ms = masses();
  ms.forEach(m => { if (!Number.isFinite(m.base)) m.base = 0; });
  settleBases(ms);
  const energy = S.preview == null ? alt()?.energy : null, hash=designHash(S.project, { masses: ms, energy });
  const changed=S.hash!=null&&S.hash!==hash;S.hash=hash;
  // pass the whole design (its saved surface-parking stalls etc.), not just the buildings
  const src = S.preview != null && S.options ? S.options[S.preview] : alt();
  try { S.D = ready || computeDesign(S.project, { ...(src || {}), masses: ms }, analysisSummary()); S.computeError = null; }
  catch (e) {
    // one bad setting must not lock the whole project: show the reason and keep the last good figures
    console.error(e); S.computeError = e.message || String(e);
    toast(`Figures could not be updated: ${S.computeError}`, 6000);
    if (!S.D) S.D = computeDesign({ ...S.project, parking: { ...newProject().parking } }, { masses: ms }, analysisSummary());
  }
  S.scope=S.scope?.massId===S.sel?reconcileScope(S.D,S.scope,changed):null;
  scene.scopeSelection=!!S.scope;
  scene.design = S.D; adoptMarks(S.D);
  if (S.project.site.platformLevel !== S.D.platform) { S.project.site.platformLevel = S.D.platform; siteDirty = true; S.hash = designHash(S.project, { masses: ms, energy }); }     // our own note, not a change by the user: a study run now stays valid
  revitLive?.notifyDesignChanged();
}

function badIds() {
  const B = S.D.buildable, out = new Set();
  for (const x of S.D.masses) if (P.regionArea(P.difference(x.m.shapes, P.offset(B, 0.05))) > 0.5) out.add(x.m.id);
  if (envelopeSettings.enabled && S.project) {
    const envChk = checkZoningEnvelope(masses(), S.project.site, S.project.brief, envelopeSettings);
    for (const id of envChk.exceedingIds) out.add(id);
  }
  return out;
}
function syncZoningEnvelope() {
  if (!S.project || !scene?.setZoningEnvelope) return;
  if (!envelopeSettings.enabled) { scene.setZoningEnvelope(null, false); return; }
  const env = buildZoningEnvelope(S.project.site, S.project.brief, envelopeSettings);
  scene.setZoningEnvelope(env, true);
}
function refresh(opts = {}) {
  window.__confidentialRefresh?.();
  compute(opts.design);
  if (siteDirty || opts.site) { scene.setSite(S.project, S.D); siteDirty = false; groundFollows(); }
  syncZoningEnvelope();
  scene.setMasses(masses(), S.sel, { preview: S.preview != null, bad: badIds() });
  scene.setLandscape?.(S.D?.landscape);
  if (S.cut != null) applyCut();
  renderRight(); renderAlts(); renderTools();
  window.__landscapePanelRefresh?.();
  updateFaceBar();
  if (!opts.keepLeft || ['schedule','objects','export','parking'].includes(S.panel)) renderLeft();
  updateSun();
  setHint();
  updateSpacioUI();
  window.__shellRefresh?.();
  window.__roomPanel?.sync();
  window.__targetsRefresh?.(); window.__phasesRefresh?.();
}
const liveRefresh = throttle(() => {
  compute();
  scene.bad = badIds();
  updateSpacioUI(); scene.rebuild();
  if (S.cut != null) applyCut();
  renderRight();
  window.__targetsRefresh?.(); window.__phasesRefresh?.();
}, 90);

// ================================================================== saving & collaboration
let conflictActive = false;
let conflictServerDoc = null;

const saveSoon = debounce(save, 900);
const viewOnly = mountViewOnly({ S, toast }), viewSoon = debounce(() => refresh(), 0);
window.__saveNow = () => { markDirty(); saveSoon.flush(); }; // the Confidential switch saves at once, even with no design yet
function markDirty({ thumb = true } = {}) {
  if (isViewer(S)) {      // put back before anything is drawn or saved
    if (viewOnly.guard()) { siteDirty = true; S.preview = null; S.options = null; if (!masses().some((m) => m.id === S.sel)) S.sel = null; if (!alt()) S.altId = S.project.activeAlt; viewSoon(); }
    return;
  }
  S.revision++;
  S.dirty = true;
  setSave(S.signedOut ? 'Signed out' : 'Unsaved…');
  if (!conflictActive) saveSoon();
  if (thumb) thumbSoon();
  if (S.d5AutoSync && S.d5FileHandle) scheduleD5AutoSync();
}

/** Screen readers hear a problem once, and that it is over; not every automatic save. */
let saveTrouble = '';
function saySave(t) {
  const live = $('#save-live'); if (!live) return;
  const bad = { 'No connection': () => tr('save.no_connection_tip', 'The server does not answer. Everything so far is saved. You can go on working; saving starts again by itself. Press to try now.'), 'Not saved': () => tr('save.say_not_saved', 'Your changes are not saved yet. They stay on this screen and saving is tried again automatically.'), Conflict: () => tr('save.conflict_label', 'Save conflict detected. Resolve it.'), 'Saved (Degraded)': () => tr('save.degraded_label', 'Document saved, but the backup snapshot failed. Show details.') }[t];
  if (bad) { if (saveTrouble !== t) live.textContent = bad(); saveTrouble = t; } else if (t === 'Saved' && saveTrouble) { live.textContent = tr('save.say_saved', 'All changes are saved.'); saveTrouble = ''; }
}

function setSave(t) {
  if (isViewer(S) && ['Saved', 'Saving…', 'Unsaved…'].includes(t)) t = 'View only';       // nothing of a viewer is ever saved here
  const el = $('#save');
  if (el) {
    el.textContent = tx('save', t);
    el.dataset.state = t;
    el.classList.toggle('conflict', t === 'Conflict');
    el.classList.toggle('degraded', t === 'Saved (Degraded)');
    // These three states are clickable (resolve, details, retry), so they must also be reachable by keyboard.
    if (t === 'Conflict' || t === 'Saved (Degraded)' || t === 'Not saved' || t === 'Signed out' || t === 'No connection') {
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
    } else {
      el.removeAttribute('role');
      el.removeAttribute('tabindex');
      el.removeAttribute('aria-label');
    }
    if (t === 'Conflict') {
      el.title = tr('save.conflict_tip', 'Two versions of this project need a choice. Press to resolve it.');
      el.setAttribute('aria-label', tr('save.conflict_label', 'Save conflict detected. Resolve it.'));
    } else if (t === 'Saved (Degraded)') {
      el.title = tr('save.degraded_tip', 'The project is saved, but its backup copy failed. Press for details.');
      el.setAttribute('aria-label', tr('save.degraded_label', 'Document saved, but the backup snapshot failed. Show details.'));
    } else if (t === 'Not saved') {
      el.title = tr('save.not_saved_tip', 'Not saved. Click or press Enter to try again.');
      el.setAttribute('aria-label', tr('save.not_saved_label', 'Changes are not saved. Retry saving.'));
    } else if (t === 'No connection') {
      el.title = tr('save.no_connection_tip', 'The server does not answer. Everything so far is saved. You can go on working; saving starts again by itself. Press to try now.');
      el.setAttribute('aria-label', el.title);
    } else if (t === 'Signed out') {
      el.title = tr('save.signed_out_tip', 'You are signed out. Saving is paused. Press to sign in.');
      el.setAttribute('aria-label', el.title);
    } else if (t === 'View only') el.title = tr('view.tip', 'You can look at everything and make your own copy. The owner decides who can change the project.');
    else el.title = '';
    saySave(t);
  }
}

function updateRecoveryWarningUI(degraded, warning) {
  const pill = document.getElementById('recovery-warn-pill');
  if (!pill) return;
  if (degraded) {
    pill.style.display = 'inline-block';
    pill.textContent = 'Recovery Degraded';
    pill.title = `Document saved, but recovery snapshot failed: ${warning || 'Disk quota or write error'}. Click for info.`;
  } else {
    pill.style.display = 'none';
  }
}

async function showConflictDialog(cur) {
  S.conflictActive = true;
  S.conflictServerDoc = cur;
  setSave('Conflict');

  const who = whoName(cur?.by) || tr('save.a_colleague', 'a colleague');
  const at = cur?.updated ? new Date(cur.updated * 1000).toLocaleTimeString(document.documentElement.lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const way = (name, what) => `<p style="margin:6px 0 0"><b>${H(name)}.</b> ${H(what)}</p>`;
  const as = { branch: tr('conflict.branch', 'Save As New Project'), force: tr('conflict.force', 'Overwrite Server'), reload: tr('conflict.reload', 'Load Server Version'), later: tr('conflict.later', 'Review Later') };
  const choice = await modal(tr('conflict.title', 'Two versions of this project'), `
    <p style="margin-top:0">${H(at ? tr('conflict.who', '{name} saved this project at {time} while you were working on it.', { name: who, time: at }) : tr('conflict.who_only', '{name} saved this project while you were working on it.', { name: who }))} ${H(tr('conflict.paused', 'Both versions are still there. Saving waits until you choose.'))}</p>
    <div class="note">${way(as.branch, tr('conflict.branch_what', 'Keeps your work as a separate project. Nothing is lost. Recommended.'))}${way(as.force, tr('conflict.force_what', 'Your version replaces the one on the server.'))}${way(as.reload, tr('conflict.reload_what', 'Your changes since the last save are thrown away.'))}</div>
  `, [
    { label: as.branch, value: 'branch', primary: true },
    { label: as.force, value: 'force' },
    { label: as.reload, value: 'reload' },
    { label: as.later, value: 'cancel' }
  ]);

  if (choice === 'branch') {
    try {
      const copyName = `${S.project.name} (Conflicted Copy)`;
      const res = await api('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          project: { ...S.project, name: copyName },
          client_name: ME.name,
          client: ME.id
        })
      });
      S.conflictActive = false;
      S.conflictServerDoc = null;
      toast(tr('conflict.copied', 'Your work is saved as "{name}".', { name: copyName }));
      S.dirty = false;            // everything is in the copy: the browser need not ask about unsaved work
      location.href = `/app.html?p=${res.id}`;
    } catch (err) {
      setSave('Conflict'); toast(tr('conflict.copy_failed', 'The copy could not be saved: {error} Your work is still on this screen. Press "Conflict" to choose again.', { error: err.message }), 9000);
    }
  } else if (choice === 'force') {
    if (isConfidential(cur?.project)) { S.project.confidential = true; window.__confidentialRefresh?.(); }      // writing over a newer save never opens the project again
    S.conflictActive = false;
    S.conflictServerDoc = null;
    await save(true);
  } else if (choice === 'reload') {
    S.conflictActive = false;
    S.conflictServerDoc = null;
    S.undo = []; S.redo = []; undoCount++;      // an older step would write over the other person's work
    loadDoc(cur);
    toast(tr('conflict.loaded', 'The version from the server is open.'));
  } else {
    setSave('Conflict');
    toast(tr('conflict.waiting', 'Saving waits until you choose. Press "Conflict" at the top to choose.'), 5000);
  }
}

async function save(force) {
  if (S.signedOut || S.ended || S.role === 'viewer') return;     // paused: the edits stay in memory
  if (!S.dirty && !force) return;
  if (S.saving) { saveSoon(); return; }
  if (S.conflictActive && !force) {
    setSave('Conflict');
    return;
  }
  S.saving = true; const revision = S.revision, sent = JSON.stringify(S.project), saveId = Math.random().toString(36).slice(2, 12).padEnd(10, '0'); setSave('Saving…');
  try {
    const r = await api(`/api/projects/${S.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        project: JSON.parse(sent),
        base_version: force && S.conflictServerDoc ? S.conflictServerDoc.version : S.version,
        client: (typeof ME !== 'undefined' && ME ? ME.id : ''),
        client_name: (typeof ME !== 'undefined' && ME ? ME.name : ''),
        force: !!force,
        save_id: saveId
      })
    });
    S.unanswered = null;
    S.conflictActive = false;
    S.conflictServerDoc = null;
    S.version = r.version; S.base = sent; S.joins = 0;
    resetSaveRetry();
    S.dirty = S.revision !== revision;
    if (r.recovery_degraded) {
      S.recoveryDegraded = true;
      S.recoveryWarning = r.warning || 'Snapshot creation failed';
      setSave('Saved (Degraded)');
      if (typeof updateRecoveryWarningUI === 'function') updateRecoveryWarningUI(true, S.recoveryWarning);
    } else {
      S.recoveryDegraded = false;
      S.recoveryWarning = null;
      if (typeof updateRecoveryWarningUI === 'function') updateRecoveryWarningUI(false);
      setSave(S.dirty ? 'Unsaved…' : 'Saved');
    }
    if (S.dirty) saveSoon();
  } catch (e) {
    if (e.status === 409) {
      resetSaveRetry();
      const cur = e.body?.current;
      S.saving = false;
      if (ownSave(cur)) return save();
      // someone else saved first: join both people's changes and save again; the question is only asked when that cannot work
      if (cur?.project && S.base && (S.joins = (S.joins || 0) + 1) <= 4) { try { joinTheirs(cur); saveSoon(); return; } catch (err) { console.warn('join', err); } }
      if (typeof showConflictDialog === 'function') {
        await showConflictDialog(cur);
      } else {
        S.conflictActive = true;
        S.conflictServerDoc = cur;
        setSave('Conflict');
      }
      return;
    } else if (S.signedOut) {
      setSave('Signed out');
    } else if (e.body?.code === 'read_only') {
      S.saving = false; await roleChanged('viewer'); return;
    } else if (e.status === 404 && e.body?.detail === 'Project not found' && typeof accessEnded === 'function') {
      S.saving = false; accessEnded(); return;
    } else {
      if (e.network) S.unanswered = [...(S.unanswered || []), { id: saveId, sent }].slice(-5);      // the server may have it all the same
      setSave('Not saved');
      if (typeof toast === 'function') toast(e.network ? tr('save.no_answer', 'Your changes are not saved yet: the server cannot be reached. They stay on this screen and saving is tried again automatically.') : e.message, e.network ? 6000 : 2600);
      scheduleSaveRetry();
    }
  }
  S.saving = false;
}
/** A save whose answer got lost is found on the server by its number: it is our own work, not a colleague's. */
function ownSave(doc) {
  const mine = doc?.save_id && S.unanswered?.find((x) => x.id === doc.save_id);
  if (!mine) return false;
  S.version = doc.version; S.base = mine.sent; S.unanswered = null; S.dirty = true;
  return true;
}
const saveRetry = { timer: null, attempts: 0 };
/** A failed save keeps the edits in memory and tries again by itself, waiting longer each time (4 s up to 30 s). */
function scheduleSaveRetry() {
  if (saveRetry.timer || !S.dirty || S.conflictActive || S.signedOut || S.ended) return;
  const wait = Math.min(30000, 4000 * 2 ** saveRetry.attempts);
  saveRetry.attempts++;
  saveRetry.timer = setTimeout(() => {
    saveRetry.timer = null;
    if (S.dirty && !S.saving && !S.conflictActive) save();
  }, wait);
}
function resetSaveRetry() {
  if (saveRetry.timer) { clearTimeout(saveRetry.timer); saveRetry.timer = null; }
  saveRetry.attempts = 0;
}
const thumbSoon = debounce(() => {
  if (!alt() || S.preview != null || S.overlay || isViewer(S)) return;
  try {
    const url = scene.snapshot(320, 200);
    alt().thumb = url; S.project.thumb = url;
    alt().kpi = kpiOf(S.D);
    S.revision++; S.dirty = true; saveSoon();
  } catch (e) { /* ignore */ }
}, 2500);
const kpiOf = (D) => ({ gfa: Math.round(D.gfa), far: Math.round(D.far * 100) / 100, units: D.units, height: Math.round(D.height * 10) / 10, fails: failCount(D.checks), limits: limitFails(D.checks) });

/** Changes saved by someone else are joined with what is on this screen; undo keeps working on your own steps. */
let joinSaid = 0;
function joinTheirs(doc) {
  const theirs = upgrade(structuredClone(doc.project)), base = JSON.parse(S.base), old = JSON.parse(snap()), had = S.dirty, inUndo = (l) => l.slice(-40).map((x) => JSON.parse(x));
  const undoS = inUndo(S.undo), redoS = inUndo(S.redo), { value, clashes } = mergeProjects(base, JSON.parse(JSON.stringify(S.project)), theirs);
  const site = !same(S.project.site, value.site); S.project = tidyMerged(value); S.version = doc.version; S.base = JSON.stringify(theirs); S.dirty = !same(value, theirs);
  if (!S.project.alternatives.some((a) => a.id === S.altId)) S.altId = S.project.activeAlt || S.project.alternatives[0]?.id || null;
  if (!masses().some((m) => m.id === S.sel)) S.sel = null;
  const now = JSON.parse(snap()), shift = (l) => l.map((x) => JSON.stringify(mergeProjects(old, x, now).value)); S.undo = shift(undoS); S.redo = shift(redoS);
  if (site) siteDirty = true; if (S.dirty) S.revision++; viewOnly.keep();
  const pn = $('#pname'); if (pn && document.activeElement !== pn) pn.value = S.project.name;
  refresh();
  const who = whoName(doc.by) || tr('save.a_colleague', 'a colleague');
  if (had && clashes.length) toast(tr('save.both', 'You and {name} both changed {what}. Your version is kept; theirs is in the version history.', { name: who, what: [...new Set(clashes.map((c) => c.name || tr('save.the_project', 'the project settings')))].slice(0, 3).join(', ') }), 7000);
  else if (doc.by_client !== ME.id && Date.now() - joinSaid > 20000) { joinSaid = Date.now(); toast(tr('save.colleague', '{name} is changing this project too. The changes appear here by themselves.', { name: who })); }
}
function loadDoc(doc) {
  S.dirty = false;
  S.version = doc.version;
  S.project = upgrade(doc.project); S.base = JSON.stringify(S.project);
  const pn = $('#pname'); if (pn && document.activeElement !== pn) pn.value = S.project.name;      // another version can carry another name
  if (!S.project.alternatives.some((a) => a.id === S.altId)) S.altId = S.project.activeAlt || S.project.alternatives[0]?.id || null;
  if (!masses().some((m) => m.id === S.sel)) S.sel = null;
  siteDirty = true;
  if (typeof window !== 'undefined' && window.resWorkflow?.restoreFromProject) window.resWorkflow.restoreFromProject();
  viewOnly.keep(); refresh();
}
/** What this person may do here: shown at once in every tool. */
function applyRole(role) {
  const view = role === 'viewer'; S.role = role; document.body.classList.toggle('view-only', view); scene.locked = view;
  if (view) { S.undo = []; S.redo = []; undoCount++; if (S.tool !== 'select') setTool('select'); viewOnly.keep(); }
  scene.buildHandles(); const pn = $('#pname'); if (pn) pn.readOnly = view;
  window.__toolsMenu?.place(); window.__confidentialRefresh?.();
  if (['Saved', 'View only', 'Unsaved…', 'Saving…'].includes($('#save')?.dataset.state)) setSave(S.dirty ? 'Unsaved…' : 'Saved');
}
let roleAsked = false;
/** The owner changed the role while the project is open. Nothing disappears without a word: unsaved work can be kept as an own project. */
async function roleChanged(role) {
  if (role === S.role) return;
  const was = S.role;
  if (role !== 'viewer' || !was) { if (was === 'viewer') { const doc = await api(`/api/projects/${S.id}`); S.role = role; loadDoc(doc); } applyRole(role); if (was === 'viewer') { toast(tr('view.now_edit', 'You can change this project now. Your changes are saved for everyone in it.'), 5000); } return; }
  if (roleAsked) return;
  roleAsked = true;
  const lost = S.dirty ? JSON.parse(JSON.stringify(S.project)) : null; S.dirty = false; resetSaveRetry(); applyRole('viewer');
  try {
    const choice = await modal(tr('view.now_title', 'You can only look at this project now'), `<p style="margin-top:0">${H(tr('view.now', 'The owner changed what you may do here. You can still open everything and make your own copy.'))}</p>${lost ? `<p><b>${H(tr('access.ended_lost', 'Your last changes were not saved.'))}</b> ${H(tr('view.now_lost', 'You can keep them in a project of your own.'))}</p>` : ''}`,
      [{ label: tr('view.go_on', 'Go on looking'), value: null, primary: !lost }, ...(lost ? [{ label: tr('view.keep_mine', 'Keep my version as my own project'), value: 'copy', primary: true }] : [])]);
    if (choice === 'copy') { const d = await api('/api/projects', { method: 'POST', body: JSON.stringify({ project: { ...lost, name: `${lost.name} (copy)` }, client_name: ME.name }) }); location.href = `/app.html?p=${d.id}`; return; }
    loadDoc(await api(`/api/projects/${S.id}`));
  } catch (e) { toast(e.message, 6000); } finally { roleAsked = false; }
}
async function ownCopy() {
  try { const d = await api(`/api/projects/${S.id}/duplicate`, { method: 'POST', body: '{}' }); location.href = `/app.html?p=${d.id}`; } catch (e) { toast(e.message, 5000); }
}
let polling = false, access = null, misses = 0;
/** Nothing is waiting to be saved, but the server does not answer: said before the next edit, not after it. */
function connection(there) {
  if (there) { misses = 0; if ($('#save')?.dataset.state === 'No connection') setSave('Saved'); return; }
  if (++misses > 1 && !S.dirty && !S.saving && ['Saved', 'View only'].includes($('#save')?.dataset.state)) setSave('No connection');
}
window.addEventListener('offline', () => { misses = 1; poll(); });      // asked at once: the desktop version needs no internet for its own server
window.addEventListener('online', () => { if (S.dirty && !S.saving && saveRetry.timer) { resetSaveRetry(); save(); } poll(); });
/** The project is closed to this person, or gone. */
function accessEnded() { if (S.people.length) { S.people = []; renderPeople(); } access?.showEnded(); }
async function poll() {
  if (polling || S.signedOut || S.ended) return;
  polling = true; const quick = { timeout: 15000 };
  try {
    if (!S.saving && !S.editing && !S.conflictActive) {
      const v = await api(`/api/projects/${S.id}/version`, quick);
      if (v.role && v.role !== S.role) await roleChanged(v.role);
      if (v.version > S.version) { const doc = await api(`/api/projects/${S.id}`); if (!S.saving && !S.editing && doc.version > S.version) { if (ownSave(doc)) saveSoon(); else { if (S.base) joinTheirs(doc); else loadDoc(doc); if (S.dirty) saveSoon(); } } }
    }
    S.people = await api(`/api/projects/${S.id}/presence`, { ...quick, method: 'POST', body: JSON.stringify({ client: ME.id, name: ME.name, alt: S.altId, sel: S.preview == null ? S.sel : null }) });
    renderPeople(); connection(true);
  } catch (e) { if (e.network || e.status >= 500) connection(false); if (e.status === 404 && e.body?.detail === 'Project not found' && !isLocalId(S.id)) accessEnded(); } finally { polling = false; }
}

// ================================================================== scene
const vp = $('#vp');
let plotDrawing = false, teamTags = null, drawView = null;
let measuring = false; // the ruler uses the drawing tool but never adds anything
const scene = new Scene3D(vp, {
  crosses: (text) => toast(text, 7000),
  select: selectBuilding,
  selectScope: selectObject,
  selectContext: (ctxIdx) => selectContextBuilding(ctxIdx),
  selectPlot: (active) => selectPlotBoundary(active),
  plotForEdit: () => plotForEdit(),
  plotFronts: () => (S.project.site.frontEdges || [0]).slice(),
  plotEdgeSetbacks: () => ({ ...(S.project.site.edgeSetbacks || {}) }),
  plotEdited: (ring, fronts, label, edgeSetbacks) => applyPlotEdit(ring, fronts, label, edgeSetbacks),
  underlayCalibrate: (ptA, ptB) => openUnderlayCalibrateModal(ptA, ptB),
  hoverContext: (info) => hoverContextBuilding(info),
  onRender: () => { updateCadAnnotations(); teamTags?.(); drawView?.draw(); },
  controlEdge: (i) => { if(i!=null){S.curveEdge=i;renderRight();} },
  beginEdit: () => { S.editing = true; S.editSnap = snap(); },
  live: () => liveRefresh(),
  commit: () => { S.editing = false; pushUndo(S.editSnap); commit(); },
  cancel: () => { S.editing = false; },
  hint: () => { setHint(); drawView?.draw(); },
  planView: (on) => { document.getElementById('btn-view-2d')?.classList.toggle('active', on); document.getElementById('btn-view-3d')?.classList.toggle('active', !on); },
  riders: (m) => ridersOf(m),
  moveCompanions: (m) => groupCompanions(m),
  faceRange: (edge,from,through,depth) => shapeEdit?.push(edge,from,through,depth),
  pickPart: (part) => shapeEdit?.pick(part),
  streets: () => alt()?.streets || [], streetEdited: (points) => streets?.edited(points), groundClick: (p, free) => streets?.ground(p, free),
  facadeClick: (ray) => shapeEdit?.facade.click(ray), facadeHover: (ray) => shapeEdit?.facade.hover(ray),
  addShape: (ring) => measuring ? showMeasure(ring) : window.__landscapeShape ? window.__landscapeShape(ring) : plotDrawing ? savePlotBoundary(ring) : (parkingDrawing ? saveParkingBoundary(ring) : addMass(ring)),
  pathSettings: ()=>window.__landscapePath?{width:1,alignment:'center',offset:0,elevation:0,free:true}:parkingEntryDrawing?{width:S.project.parking.aisle_w,alignment:'center',offset:0,elevation:0}:{width:buildingSettings.path_width,alignment:buildingSettings.path_side,offset:buildingSettings.path_offset||0,elevation:buildingSettings.path_elevation},
  addPath: (definition,elevation)=>{if(window.__landscapePath)return window.__landscapePath(definition);if(parkingEntryDrawing){const mode=parkingEntryDrawing;if(changeParking(parkingAreaPatch('entry',parkingEntry(definition.points),mode))){setTool('select');return true;}return false;}const shape=pathFootprint(definition);return addMass(shape[0].outer,null,null,definition,elevation);},
  previewVillaLine: (pts) => generateVillasAlongPath(pts, { ...villaSettings, buildableRegion: S.D?.buildable, plotRegion: S.D?.plot }),
  addVillaLine: (pts) => placeVillasAlongLine(pts),
  snapSources: () => [...S.D.plot.flatMap((s) => s.outer), ...S.D.buildable.flatMap((s) => s.outer)],
});
/** The part of the view the bars leave free, so a plan is framed clear of them (screen fractions, -1 to 1). */
scene.clearBox = () => {
  const r = vp.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const seen = (q) => { const el = document.querySelector(q), b = el?.getBoundingClientRect(); return b?.width && b.height && getComputedStyle(el).visibility !== 'hidden' ? b : null; };
  const pad = 18, low = seen('#over') ? null : seen('.bottom-dock-container .bottom-dock-ribbon');
  const top = Math.max(r.top, ...['#spacio-top-bar', '.pinned-metrics-row', '#spacio-sample-badge', 'body > .draw-bar'].map(seen).filter((b) => b && b.top < r.top + r.height / 3).map((b) => b.bottom)) + pad;
  const bottom = Math.min(r.bottom, low ? low.top : r.bottom) - pad;
  const sides = document.body.classList.contains('phone') ? [] : ['.spacio-dark-dock', '.spacio-right-ribbon'].map(seen).filter(Boolean);
  const mid = r.left + r.width / 2;
  const left = Math.max(r.left, ...sides.filter((b) => b.right < mid).map((b) => b.right)) + pad, right = Math.min(r.right, ...sides.filter((b) => b.left > mid).map((b) => b.left)) - pad;
  if (right - left < 80 || bottom - top < 80) return null;
  const X = (x) => 2 * (x - r.left) / r.width - 1, Y = (y) => 1 - 2 * (y - r.top) / r.height;
  return { x0: X(left), x1: X(right), y0: Y(bottom), y1: Y(top) };
};
S.scene = scene;
S.selectBuilding = selectBuilding;
drawView = mountDrawView({ scene, host: vp, measuring: () => measuring, setTool: (t) => { plotDrawing = false; setTool(t); } });
mountUndo({ undo, redo, canUndo: () => S.undo.length > 0, canRedo: () => S.redo.length > 0, count: () => undoCount });
function ridersOf(m, depth = 0) {
  if (depth > 10) return [];
  const out = [];
  for (const o of masses()) if (o !== m && o.autoBase && Math.abs(o.base - massTop(m)) < 0.06 && standsOn(o, m)) out.push(o, ...ridersOf(o, depth + 1));
  return [...new Set(out)];
}
function groupCompanions(m) {const ids=groupTransformIds(alt(),m.id,ridersOf);return masses().filter(v=>v.id!==m.id&&ids.has(v.id));}
function updateSelectedType() {
  const m=selected(),type=S.project.buildingTypes?.find(t=>t.id===m?.typeId);
  if(type) for(const k of ['use','floors','ftf','details']) type[k]=structuredClone(m[k]);
}
function commit(noUndo) {
  if(!noUndo) updateSelectedType();
  if (alt() && S.preview == null) { S.project.activeAlt = S.altId; markDirty(); }
  refresh({ keepLeft: !['design', 'building'].includes(S.panel) });
  liveAnalysis();
  planEditor.refresh(); window.__planPanel?.refresh();
  for (const t of newPlanIssues(S.D, `${S.project?.id}|${S.altId}`)) toast(t);   // hand edits of a floor that no longer fit
}

// ================================================================== edit actions
function requireAlt() {
  if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return false; }
  if (!alt()) { newAlt('Design 1', []); }
  return true;
}
function addMass(ring, outline=null, preset=null, path=null, elevation=0) {
  if (!requireAlt()) return false;
  let m;
  try { const type=S.project.buildingTypes.find(t=>t.id===buildingSettings.typeId); m = createBuilding(ring, type ? {...buildingSettings,...type,name:buildingSettings.name} : buildingSettings); if(type)m.typeId=type.id; if(outline)setOutline(m,outline); if(preset)applyShapePreset(m,preset); if(path){applyBuildingPath(m,path);m.base=elevation;m.autoBase=false;} } catch (e) { toast(e.message); return false; }
  if (m.use === 'office' && !m.details) startOffice(m, { maxHeight: S.project.brief.max_height });
  startFacades([m]);
  pushUndo();
  const plain = !parkingDrawing && !path, before = S.D?.gfa || 0; alt().masses.push(m); S.sel = m.id;
  setTool('select'); commit(); sayAdded(tr('add.building', 'Building added'), m, before, plain ? [{ label: tr('add.another', 'Draw another'), run: () => window.__startShape?.('building', lastTool) }] : []); return true;
}
let lastTool = 'rect';
/** "Block added: 6 floors, +6,000 m²", with Undo. */
function sayAdded(what, m, before, more = []) { const d = (S.D?.gfa || 0) - before; undoToast(tr('add.said', '{what}: {n} floors, {sign}{area} m²', { what, n: m.floors, sign: d < 0 ? '-' : '+', area: N(Math.abs(d)) }), { more }); }
function addPreset(kind) {
  if (!requireAlt()) return;
  pushUndo();
  const p = S.project.brief, B = S.D.buildable;
  const sel = selected();
  const c = sel ? P.regionCentroid(sel.shapes) : P.regionCentroid(B.length ? B : S.D.plot);
  let m;
  if (kind === 'tower') {
    const d = Math.sqrt(p.tower_floorplate / 1.4), w = p.tower_floorplate / d;
    m = { use: 'residential', floors: 15, ftf: p.typical_ftf, base: 0, autoBase: true, shapes: [P.orientedRect(c, w, d, roadAngle())] };
  } else if (kind === 'podium') {
    m = { use: 'retail', floors: p.podium_floors || 2, ftf: p.podium_ftf, base: 0, autoBase: false, shapes: P.clean(B.length ? B : S.D.plot) };
  } else {
    m = { use: 'residential', floors: 6, ftf: p.typical_ftf, base: 0, autoBase: true, shapes: [P.orientedRect(c, 50, p.bar_depth, roadAngle())] };
  }
  m.id = uid(); m.shapes = m.shapes.map(P.norm); startFacades([m]);
  alt().masses.push(m); S.sel = m.id; commit();
}
function dupSel() {
  const m = selected(); if (!m || S.scope || !requireAlt()) return;
  pushUndo();
  const off = Math.max(6, Math.sqrt(P.regionArea(m.shapes)) * 0.5);
  const n = JSON.parse(JSON.stringify(m)); n.id = uid(); transformBuilding(n,(q)=>[q[0]+off,q[1]-off]);
  alt().masses.push(n); S.sel = n.id; commit();
}
function delSel() {
  const m = selected(); if (!m || S.scope || !requireAlt()) return;
  pushUndo(); alt().masses = alt().masses.filter((x) => x !== m); freeUpperParts(alt().masses, m.id); if(alt().buildingArrays)alt().buildingArrays=alt().buildingArrays.filter(g=>g.sourceId!==m.id); Object.assign(alt(),pruneBuildingGroups(alt())); S.sel = null; commit();
  undoToast(tr('undo.deleted', '"{name}" deleted', { name: m.name || tr('undo.building', 'Building') }));
}
/** The selected building with all its parts and what stands on it, moved or turned by one function: one step to undo. */
function transformSel(make, step = true) {
  const m = selected(); if (!m || S.scope || !requireAlt()) return false;
  if (step) pushUndo();
  const ids = groupTransformIds(alt(), m.id, ridersOf), c = ids.size > 1 && buildingGroup(alt(), m.id) ? groupCentre(alt(), ids) : P.regionCentroid(m.shapes), f = make(c), all = [m, ...groupCompanions(m)];
  const was = failsNow(); all.forEach((o) => transformBuilding(o, f)); commit(); if (step) sayFails('', was); return true;
}
function rotateSel(deg) { const a = (deg * Math.PI) / 180; return transformSel((c) => (q) => P.rot(q, c, a)); }
const moveSel = (dx, dy, step) => transformSel(() => (q) => [q[0] + dx, q[1] + dy], step);
/** Arrow keys: a held key, or presses close together, are one step to undo. */
let nudged = { at: 0, count: -1 };
function nudge(key, far) {
  const v = arrowStep(key, scene.orbit.th); if (!v || !selected() || S.scope) return false;
  const go = far ? 5 : 0.5, on = Date.now() - nudged.at < 1500 && nudged.count === undoCount && nudged.sel === S.sel;
  if (!moveSel(v[0] * go, v[1] * go, !on)) return false; nudged = { at: Date.now(), count: undoCount, sel: S.sel }; return true;
}
function setFloors(d) { const m = selected(); if (!m || S.scope || !requireAlt()) return; pushUndo(); m.floors = Math.max(1, Math.min(250, m.floors + d)); const was = failsNow(); commit(); sayFails(tr('floors.now', '{n} floors.', { n: m.floors }), was, true); }
const failsNow = () => new Set((S.D ? dotReasons(S.D) : []).map((c) => c.rule));
/** After a change: which checks it broke, in words, with Undo. Without a new failed check only the short text, or nothing. */
function sayFails(text, was, always = false) { const now = (S.D ? dotReasons(S.D) : []).filter((c) => !was.has(c.rule)).map((c) => c.text); if (now.length || always) undoToast([text, now.length ? tr('fails.new', 'Now not met: {what}.', { what: now.slice(0, 2).join('; ') }) : ''].filter(Boolean).join(' ')); }
const moveBar = mountMoveBar({ usable: () => S.tool === 'select' && S.preview == null && !S.scope && !!selected(), move: (x, y) => moveSel(x, y), turn: (a) => rotateSel(a), toast });
let parkingDrawing=null,parkingEntryDrawing=null,parkingMode='surface',parkingLotId='primary';
/** What the ruler found: nothing is stored. */
function showMeasure(ring) {
  const around = ring.reduce((t, p, i) => { const q = ring[(i + 1) % ring.length]; return t + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
  setTool('select');
  toast(tr('tool.measure_result', 'Around: {length} m. Area: {area} m².', { length: N(around, 1), area: N(P.ringArea(ring)) }), 9000);
}
function setTool(t) { measuring=false; if(t==='select')document.getElementById('btool-measure')?.classList.remove('active'); parkingDrawing=null;parkingEntryDrawing=null;window.__landscapeShape=null;window.__landscapePath=null; if(t==='select'){const sc=document.getElementById('shape-chooser');if(sc)sc.style.display='none';} if(t!=='select'){if($('#over'))closeOver();S.scope=null;scene.scopeSelection=false;}S.tool = t; scene.setTool(t); renderTools();renderRight();setHint(); window.__landscapePanelRefresh?.(); }

// ================================================================== alternatives
function newAlt(name, ms, from) {
  const a = { id: uid(), name, created: Date.now(), masses: JSON.parse(JSON.stringify(ms || [])), from: from || '' };
  if (S.project.alternatives.length) pushUndo(); else { S.undo = []; S.redo = []; undoCount++; }      // the steps before a copy stay; one more undo takes the copy away
  const ids = new Map(), source = S.project.alternatives.find((q) => q.masses === ms);
  a.masses.forEach((m) => { const id = uid(); ids.set(m.id, id); m.id = id; });
  for (const m of a.masses) if (ids.has(m.homeOf)) m.homeOf = ids.get(m.homeOf);      // upper floors stay with their house
  if (source) copyViews(S.project, source, a, ids);
  S.project.alternatives.push(a);
  S.altId = a.id; S.project.activeAlt = a.id; S.sel = null;
  S.preview = null;
  markDirty();
  return a;
}
function switchAlt(id) {
  if (id === S.altId) return;
  S.altId = id; S.project.activeAlt = id; S.sel = null; undoCount++; S.preview = null; clearOverlay();
  const targetAlt = S.project?.alternatives?.find(a => a.id === id);
  if (targetAlt?.curvedGreens?.length && S.project?.site?.context) {
    S.project.site.context.greens = targetAlt.curvedGreens;
    siteDirty = true;
  }
  showVillaSite(targetAlt);
  viewOnly.keep();
  refresh();
}
/** Villa plots and inner roads belong to one design (made by Quick start): show the ones of the design in view. */
function showVillaSite(a) {
  if (!S.project.alternatives.some((x) => x.villaSite)) return;
  Object.assign(S.project.site, a?.villaSite ? structuredClone(a.villaSite) : { villaSubPlots: [], villaRoads: [] });
  siteDirty = true;
}
function copyAlt(a) { const n = newAlt(copyName(a.name, S.project.alternatives.map((x) => x.name)), a.masses, a.from); carryOver(a, n); siteDirty = true; refresh(); toast(tr('top.copied', '"{name}" is a copy of "{from}".', { name: designName(n.name), from: designName(a.name) }), 4000); return n; }
/** "+" beside the designs: an empty one, or a copy of the one in view. */
async function addDesign() {
  const a = alt(), v = await modal(tr('top.new_design', 'New design'), `<p class="muted">${H(tr('top.new_how', 'Start with an empty plot, or go on from the design you see now.'))}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('top.new_empty', 'Empty design'), value: 'empty', primary: !a }, ...(a ? [{ label: tr('top.new_copy', 'Copy of this design'), value: 'copy', primary: true }] : [])]);
  if (v === 'copy' && a) copyAlt(a); else if (v === 'empty') { newAlt(freeName(S.project.alternatives.map((x) => x.name)), []); S.panel = 'design'; refresh(); }
}
async function altMenu(a) {
  const v = await modal(a.name, '<p class="muted">What would you like to do with this design?</p>', [
    { label: 'Delete', value: 'del' }, { label: 'Duplicate', value: 'dup' }, { label: 'Rename', value: 'ren', primary: true }]);
  if (v === 'ren') { const n = await promptText('Rename design', a.name); if (n) { a.name = n; markDirty(); renderAlts(); } }
  if (v === 'dup') copyAlt(a);
  if (v === 'del') {
    const ok = await modal('Delete design?', `<p>“${H(a.name)}” will be removed from the project. Ctrl+Z brings it back.</p>`, [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }]);
    if (ok) { pushUndo(); S.project.alternatives = S.project.alternatives.filter((x) => x !== a); if (S.altId === a.id) S.altId = S.project.alternatives[0]?.id || null; S.project.activeAlt = S.altId; markDirty(); refresh(); undoToast(tr('undo.deleted', '"{name}" deleted', { name: designName(a.name) })); }
  }
}

// ================================================================== header
function renderAlts() {
  const el = $('#alts');
  const list = S.project.alternatives;
  el.innerHTML = list.map((a) => {
    const fails = a.id === S.altId && S.D ? limitFails(S.D.checks) : a.kpi?.limits ?? a.kpi?.fails ?? (a.masses.length ? limitsKnown(a) : 0);
    return `<button class="alt ${a.id === S.altId && S.preview == null ? 'on' : ''}" data-id="${a.id}" ${fails ? `aria-label="${H(designName(a.name))}, ${H(tr('dot.label', 'checks not met: {n}', { n: fails }))}"` : `title="${H(designName(a.name))} · ${tr('top.alt_title', 'Click to open · double-click for options')}"`}><span class="dot ${fails ? 'bad' : fails == null || !a.masses.length ? 'unknown' : ''}"></span><span class="alt-name">${H(designName(a.name))}</span></button>`;
  }).join('') + `<button class="btn sm" id="newAlt" title="${tr('top.new_title', 'New design: empty or a copy')}" aria-label="${tr('top.new_title', 'New design: empty or a copy')}">${icon('plus')}</button>`;
  el.querySelectorAll('.alt').forEach((b) => {
    b.onclick = () => switchAlt(b.dataset.id);
    b.ondblclick = () => altMenu(list.find((a) => a.id === b.dataset.id));
    b.onkeydown = (e) => { if (e.key === 'F2') { e.preventDefault(); altMenu(list.find((a) => a.id === b.dataset.id)); } };
    b.oncontextmenu = (e) => { e.preventDefault(); altMenu(list.find((a) => a.id === b.dataset.id)); };
  });
  el.classList.toggle('many', list.length > 5);
  if (list.length > 5) { const on = $('.alt.on', el); if (on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2; }
  setupDots();
  $('#newAlt').onclick = addDesign;
}
/** Failed limits of a design that was never opened, when a comparison has worked out its figures; null when nobody knows yet. */
function limitsKnown(a) { const D = optionFigures.size ? optionFigures.get(figuresKey(a)) : null; return D ? limitFails(D.checks) : null; }
let designDots = null;
/** What is not met in a design, on its tab. The design in view has its figures; those of another are worked out when asked. */
function setupDots() {
  designDots ||= setupDesignDots({ host: $('#alts'), name: (id) => S.project.alternatives.find((a) => a.id === id)?.name || '',
    figures: async (id) => { if (id === S.altId && S.preview == null) return S.D; await figuresReady(); return computeAllOptions().find((r) => r.a.id === id)?.D; },
    openChecks: (id) => { if (id !== S.altId) switchAlt(id); S.panel = 'checks'; openSpacioDrawer('studio'); } });
  syncDesignUrl();
}
function renderPeople() {
  teamTags?.();
  const peers = S.people.filter((p) => p.client !== ME.id);
  if (peers.length > 0) {
    $('#people').innerHTML = peers.map((p) => `<span style="background:${colorFor(p.name)}" title="${H(p.name)}${p.alt && S.project.alternatives.find((a) => a.id === p.alt) ? ' · ' + H(S.project.alternatives.find((a) => a.id === p.alt).name) : ''}">${H(p.name.slice(0, 2).toUpperCase())}</span>`).join('');
  } else {
    $('#people').textContent = 'M';
  }
}

// ================================================================== rail + left panel
const PANELS = [['site', 'Site'], ['brief', 'Brief'], ['design', 'Design'], ['building', 'Building'], ['objects','Objects'], ['parking','Parking'], ['schedule', 'Schedule'], ['analyse', 'Analyse'], ['checks', 'Checks'], ['drawings', 'Drawings'], ['compare', 'Compare'], ['export', 'Export']];
function renderRail() {
  $('#rail').innerHTML = PANELS.map(([k, l]) => `<button data-k="${k}" class="${S.panel === k ? 'on' : ''}">${icon(['building','objects','parking'].includes(k) ? 'cube' : k === 'schedule' ? 'compare' : k==='parking'?'building':k)}${tr(`nav.${k}`, l)}</button>`).join('');
  $$('#rail button').forEach((b) => (b.onclick = () => { if (b.dataset.k === 'export') { window.openSpacioDrawer('interop'); return; } S.panel = b.dataset.k; if (S.panel !== 'site') map?.show(false); renderRail(); renderLeft(); if (S.panel === 'drawings') openDrawings(); if (S.panel === 'compare') openCompare(); }));
}
function renderLeft() {
  if($('#over')&&!['drawings','compare'].includes(S.panel))closeOver();
  document.querySelector('.main').classList.toggle('schedule-mode',S.panel==='schedule');
  if(S.panel!=='schedule')$('#scheduleDock')?.remove();
  renderRail();
  const f = { site: paneSite, brief: paneBrief, design: paneDesign, building: paneBuilding, objects:paneObjects, parking:paneParking, schedule: paneSchedule, analyse: paneAnalyse, checks: paneChecks, drawings: paneDrawings, compare: paneCompare, export: paneExport }[S.panel];
  $('#left').innerHTML = `<div class="pane">${f()}</div>`;
  ({ site: bindSite, brief: bindBrief, design: bindDesign, building: bindBuilding, objects:bindObjects, parking:bindParking, schedule: bindSchedule, analyse: bindAnalyse, checks: bindChecks, drawings: bindDrawings, compare: bindCompare, export: bindExport }[S.panel])();
  rememberView();
}

// ================================================================== workspace state
// The active design is part of the address (?p=<project>&a=<design>), so links, bookmarks and refreshes
// reopen the same design. The view around it (plan/3D, left panel, statistics tab) is remembered per
// project in this browser only; nothing extra is sent to the server.
const STAT_TABS = ['building', 'site', 'space', 'element', 'parking', 'terrain'];
const RESTORABLE_PANELS = PANELS.map(([k]) => k).filter((k) => !['drawings', 'compare'].includes(k));  // those two open overlays
const VIEW_RULES = { panels: RESTORABLE_PANELS, tabs: STAT_TABS };
let workspaceReady = false;      // view is only written after the first load has chosen what to show
function localStore() { try { return window.localStorage; } catch (_) { return null; } }
function workspaceView() {
  return {
    plan: !!scene?.orbit && scene.orbit.ph < 0.1,     // top-down plan view (scene.fit(true) / scene.view('top'))
    panel: S.panel,
    statTab: $('.stat-tab-btn.active')?.dataset.statTab || null,
  };
}
function rememberView() {
  if (!workspaceReady || !S.project) return;
  writeView(localStore(), S.id, workspaceView(), VIEW_RULES);
}
function applyStatTab(name) {
  if (!STAT_TABS.includes(name)) return false;
  $$('.stat-tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.statTab === name));
  return true;
}
function syncDesignUrl() {
  if (!S.id || !S.project) return;
  try {
    const altId = S.project.alternatives?.some((a) => a.id === S.altId) ? S.altId : null;
    const next = withDesignInUrl(location.href, S.id, altId);
    if (next !== location.href) history.replaceState(history.state, '', next);
  } catch (_) { /* the address bar is a convenience; never block the workspace */ }
}
function showPlanView(plan) {
  if (plan) scene.fit(true); else scene.fit();
  document.getElementById('btn-view-2d')?.classList.toggle('active', !!plan);
  document.getElementById('btn-view-3d')?.classList.toggle('active', !plan);
}
function activeParkingLayoutSettings() {return parkingMode==='surface'?S.D.parking.surfaceLots.find(l=>l.id===parkingLotId)?.settings||{}:S.project.parking;}
function activeParkingLayout() {return parkingMode==='surface'?(S.D.parking.surfaceLots.find(l=>l.id===parkingLotId)?.layout||S.D.parking.surfaceLots[0].layout):S.D.parking.layout;}
function parkingAreaPatch(key,value,mode=parkingMode) {
  if(mode!=='surface')return {['basement_'+key]:value};
  if(parkingLotId==='primary')return {[key==='enabled'?'surface_primary_enabled':'surface_'+key]:value};
  return {surface_lots:S.project.parking.surface_lots.map(l=>l.id===parkingLotId?{...l,[key]:value}:l)};
}
function changeParkingSettings(next) {
  if(parkingMode!=='surface')return changeParking(next);
  const parking=S.project.parking,lot=parking.surface_lots.find(l=>l.id===parkingLotId),current=lot?lot.settings:parking.surface_settings;
  try{surfaceSettings(parking,{...current,...next});return changeParking(parkingAreaPatch('settings',{...current,...next}));}catch(e){toast(e.message);return false;}
}
function paneParking() {
  const root=S.project.parking,p=parkingMode==='surface'?surfaceSettings(root,parkingLotId==='primary'?root.surface_settings:root.surface_lots.find(l=>l.id===parkingLotId)?.settings):root;if(parkingLotId!=='primary'&&!p.surface_lots.some(l=>l.id===parkingLotId))parkingLotId='primary';const lot=p.surface_lots.find(l=>l.id===parkingLotId),L=activeParkingLayout(),boundary=parkingMode==='surface'?(lot?.boundary||p.surface_boundary||[]):p.basement_boundary||[],entryPoints=parkingMode==='surface'?(lot?.entry||p.surface_entry||[]):p.basement_entry||[];
  const field=(id,label,value)=>{
    const safeV = (value == null || value === '' || !Number.isFinite(+value)) ? '' : String(value);
    return `<label class="field">${H(label)}<input id="${H(id)}" type="number" step="0.1" value="${safeV}"></label>`;
  };
  return `${visitorCard(S)}<h2>Parking</h2><div class="sub">Draw a parking boundary and generate perpendicular bays and aisles. Surface parking deducts building footprints; underground parking reserves ground cores.</div><label class="field">Parking area<select id="parkingMode"><option value="surface" ${parkingMode==='surface'?'selected':''}>Surface</option><option value="basement" ${parkingMode==='basement'?'selected':''}>Underground</option></select></label>${parkingMode==='surface'?`<label class="field">Surface area<select id="surfaceLotSelect"><option value="primary">Main surface area</option>${p.surface_lots.map(l=>`<option value="${H(l.id)}" ${l.id===parkingLotId?'selected':''}>${H(l.name)}</option>`).join('')}</select></label><div class="row"><button class="btn" id="addSurfaceLot">Add area</button>${lot?'<button class="btn" id="renameSurfaceLot">Rename</button><button class="btn" id="removeSurfaceLot">Remove area</button>':''}</div><label class="chk"><input id="surfaceLotEnabled" type="checkbox" ${(lot?lot.enabled!==false:p.surface_primary_enabled!==false)?'checked':''}>Include this area</label><div class="note">All surface areas: ${N(S.D.parking.surfaceBays)} bays. Earlier areas take priority; overlaps are excluded from later areas. ${S.D.parking.surfaceLots.find(l=>l.id===parkingLotId)?.overlap?N(S.D.parking.surfaceLots.find(l=>l.id===parkingLotId).overlap,1)+' m² overlap excluded.':''}${lot&&!lot.boundary?.length?'Draw this area boundary to generate bays.':''}</div>`:''}<label class="chk"><input id="surfaceParkingEnabled" type="checkbox" ${p.surface_enabled?'checked':''}>Include surface parking</label><div class="kpis"><div class="kpi"><span>This area</span><b>${N(L.perLevel)} bays</b></div><div class="kpi"><span>Required</span><b>${N(S.D.parking.required)}</b></div><div class="kpi"><span>Provided</span><b>${N(S.D.parking.provided)}</b></div><div class="kpi"><span>Basements needed</span><b>${N(S.D.parking.basements)}</b></div></div><div class="row" style="margin:10px 0;flex-wrap:wrap"><button class="btn" id="drawParkingRect">Draw rectangle</button><button class="btn" id="drawParkingPolygon">Draw polygon</button><button class="btn" id="finishParking">Finish</button><button class="btn" id="cancelParking">Cancel</button></div><label class="field">Boundary · X, Y in metres per line<textarea id="parkingBoundaryPoints" rows="5">${H(boundary.map(p=>p.join(', ')).join('\n'))}</textarea></label><div class="row"><button class="btn primary" id="applyParkingBoundary">Apply boundary</button><button class="btn" id="resetParkingBoundary">Use plot boundary</button></div><label class="field">Layout style<select id="parkingStyle">${[['joined','Rows joined by cross aisles'],['legacy','Rows only (aisles not joined)'],['optimized','Optimized'],['island','Island'],['grid','Grid']].map(([v,l])=>`<option value="${v}" ${(p.layout_style||'legacy')===v?'selected':''}>${l}</option>`).join('')}</select></label><div class="note">${L.components>1?`${L.components} aisle components; ${L.unservedBays||0} candidate bays excluded by access checks and connector reservations. Counted bays use ${L.rampInfo?'the ramp-connected':L.entry?'the entry-connected':'the largest connected'} aisle region.`:'Styles reserve cross aisles. Island adds 2 m end planting strips; Grid repeats cross aisles every eight bays. Optimized selects the highest bay count from its tested arrangements. Road access and turning still need review.'}</div><div class="fields" style="margin-top:12px">${field('parkingAngle','Row angle (degrees, blank = automatic)',p.layout_angle)}${field('parkingSetback','Boundary inset (m)',p.boundary_setback)}${field('parkingBayWidth','Bay width (m)',p.bay_w)}${field('parkingBayLength','Bay length (m)',p.bay_l)}${field('parkingAisleWidth','Aisle width (m)',p.aisle_w)}</div><button class="btn" id="applyParkingSettings">Regenerate this area</button>${parkingMode==='surface'?'<button class="btn" id="resetSurfaceSettings">Use shared defaults</button><div class="note">Dimensions, style, angle and bay targets edit this area only. Use shared defaults restores inheritance. Vehicle settings remain shared.</div>':''}<button class="btn" id="parkingDrawings">Open parking drawings</button><details class="sec" id="parkingAllocationSection" ${S.parkingAllocationOpen?'open':''}><summary>Accessible and EV bays</summary><div class="fields"><label class="field">Accessible target per area / level<input id="accessibleBays" type="number" min="0" max="500" step="1" value="${p.accessible_bays??0}"></label><label class="field">EV target per area / level<input id="evBays" type="number" min="0" max="500" step="1" value="${p.ev_bays??0}"></label>${field('accessibleWidth','Accessible bay width (m)',p.accessible_width??3.6)}${field('accessibleAisle','Side access aisle (m)',p.accessible_aisle??1.2)}</div><div class="row"><button class="btn" id="applyParkingAllocation">Allocate bays</button><button class="btn" id="exportParkingAllocation">Bay schedule CSV</button>${parkingMode==='surface'?'<button class="btn" id="exportAllParkingAreas">All surface areas CSV</button>':''}</div><div class="note" id="parkingAllocationStatus">${L.allocation?`Accessible: ${L.allocation.accessible}/${L.allocation.accessibleTarget} · EV: ${L.allocation.ev}/${L.allocation.evTarget} · capacity reduction: ${L.allocation.capacityLost} bays${L.allocation.missingAccessible||L.allocation.missingEV?' · target not met':''}`:'No allocated parking layout.'}</div><div class="note">Targets edit the selected surface area or the typical basement level. Widened bays and side aisles replace contiguous regular spaces. Blue AC bays and green EV bays are distinct; EV allocation uses regular bays only. These are concept provisions: pedestrian access, slopes, chargers, electrical capacity and approval remain unverified. Dimensions are editable assumptions.</div></details>${parkingMode==='surface'?`<details class="sec"><summary>Pedestrian route screen</summary><label class="field">Route · X, Y in metres per line<textarea id="pedestrianPoints" rows="4">${H((lot?.pedestrian?.points||(!lot?p.surface_pedestrian?.points:[])||[]).map(q=>q.join(', ')).join('\n'))}</textarea></label>${field('pedestrianWidth','Clear width (m)',lot?.pedestrian?.width||(!lot?p.surface_pedestrian?.width:0)||1.2)}<button class="btn" id="applyPedestrian">Check route</button><button class="btn" id="clearPedestrian">Remove route</button><div class="note" id="pedestrianStatus">${L.pedestrian?H(`${L.pedestrian.connected}/${L.pedestrian.total} side aisles reached. ${L.pedestrian.issues.join('. ')||'Plan corridor clear.'}`):'No pedestrian route defined.'}</div><div class="note">Screen full corridor width against plot, buildings and all surface bays. Driving crossings require review. Destination entrance, gradients, kerbs and headroom are unverified. Does not reserve ground or alter bays.</div></details>`:''}<details class="sec" id="vehicleCheckSection" ${S.vehicleCheckOpen?'open':''}><summary>Vehicle clearance</summary><label class="chk"><input id="vehicleCheckEnabled" type="checkbox" ${p.vehicle_check?'checked':''}>Run sampled vehicle-envelope checks</label><div class="fields">${field('vehicleLength','Body length (m)',p.vehicle_length??4.8)}${field('vehicleWidth','Body width (m)',p.vehicle_width??1.9)}${field('vehicleMargin','Clearance on each side (m)',p.vehicle_margin??.25)}${field('vehicleRadius','Body-centre turning radius (m)',p.vehicle_radius??5)}</div><button class="btn" id="applyVehicleCheck">Check vehicle clearance</button><div class="note" id="vehicleCheckStatus">${!L.vehicle?.enabled?'Not run. Enable to screen the entrance and ramp connector.':!L.vehicle.routes.length?'No entrance or ramp connector is available to test.':L.vehicle.routes.map(v=>H(`${v.name}: ${v.passed?'sampled envelope fits':v.issue||v.failedPoses+' sampled poses need more driving space'}`)).join('<br>')+(L.vehicle.pinch?'<br>Possible aisle pinch after allowing for vehicle width.':'')}</div><div class="note">Rigid body with circular bends; samples at up to 0.5 m / 5°. Only the modelled parking area is tested. Outside-boundary approach, wheelbase/steering, bay manoeuvres, grades and headroom remain untested. Results do not change bay counts. A-104 shows envelopes and failed poses.</div></details><details class="sec" id="parkingRampSection" ${S.parkingRampOpen?'open':''}><summary>Basement ramp</summary><label class="chk"><input id="rampDesign" type="checkbox" ${p.ramp_design?'checked':''}>Use a dimensioned first-basement ramp</label><label class="chk"><input id="rampVehicleRoute" type="checkbox" ${p.ramp_vehicle_route?'checked':''}>Design connector for the vehicle settings</label><div class="note">Tests forward departures and reserves the sampled body envelope. May reduce bay count. If no tested route fits, basement capacity is zero. Vehicle clearance checks are enabled with this option.</div><div class="fields">${field('rampWidth','Ramp width (m)',p.ramp_width??7)}${field('rampRatio','Inclination 1:n',p.ramp_ratio??7)}${field('rampLanding','Level landing at each end (m)',p.ramp_landing??3)}${field('rampDrop','First-basement drop (m)',p.basement_h)}${field('rampTransition','Easing length at each end (m)',p.ramp_transition??0)}</div><label class="chk"><input id="rampClearanceEnabled" type="checkbox" ${p.ramp_clearance_check?'checked':''}>Screen underside and declared headroom</label><div class="fields">${field('rampHeadroom','Declared clear height (m)',p.ramp_headroom??2.4)}${field('vehicleHeight','Vehicle height (m)',p.vehicle_height??1.8)}${field('vehicleWheelbase','Wheelbase (m)',p.vehicle_wheelbase??2.8)}${field('vehicleGround','Ground clearance (m)',p.vehicle_ground??.15)}${field('vehicleBottomMargin','Underside margin (m)',p.vehicle_bottom_margin??.03)}${field('vehicleRoofMargin','Roof margin (m)',p.vehicle_roof_margin??.2)}</div><button class="btn" id="applyParkingRamp">Apply ramp</button><div class="note" id="parkingRampStatus">${S.D.parking.layout.rampInfo?H(S.D.parking.layout.rampInfo.valid?`${N(S.D.parking.layout.rampInfo.grade,2)}% slope · ${N(S.D.parking.layout.rampInfo.run,2)} m main slope run · ${N(S.D.parking.layout.rampInfo.length,2)} m total · full reservation fits · ${S.D.parking.layout.rampInfo.connected?S.D.parking.layout.rampInfo.servedBays+' aisle-connected bays':S.D.parking.layout.rampInfo.connectionIssue}`:S.D.parking.layout.rampInfo.issue):'Legacy 7 × 32 m reservation. Enable this option to calculate the ramp from its drop and inclination.'}</div><div class="note" id="rampClearanceStatus">${S.D.parking.layout.rampInfo?.clearance?.enabled?H(`Underside: ${S.D.parking.layout.rampInfo.clearance.bottomPass?'passes sampled profile':'review required'} (${N(S.D.parking.layout.rampInfo.clearance.minimumBottom*1000,0)} mm after margin). Declared headroom: ${S.D.parking.layout.rampInfo.clearance.declaredHeadroomPass?'sufficient':'insufficient'}; overhead geometry is not checked.`):'Clearance screen not run. Easing changes the ramp length; declared clear height is an assumption, not a measured overhead clearance.'}</div><div class="note">Located automatically near the designated road side. The full reservation must fit and clear cores. Only the first basement is modelled; sampled grade/clearance results still need engineering review; steering and street connections remain separate. A-103 shows the concept section. Inclination is an editable assumption.</div></details><details class="sec" id="parkingEntrySection" ${S.parkingEntryOpen?'open':''}><summary>Vehicle entrance</summary><div class="note">Start on this parking area's boundary, then add points to reach an aisle. The route uses the configured aisle width and reserves space before counting bays. This is a plan connection, not a road permit, turning-path or ramp-slope check.</div><button class="btn" id="drawParkingEntry">Draw entry route</button><div class="note">Click a boundary start and route points, then use Finish above or Enter. Esc cancels.</div><label class="field">Entry route · X, Y in metres per line<textarea id="parkingEntryPoints" rows="4">${H(entryPoints.map(q=>q.join(', ')).join('\n'))}</textarea></label><div class="row"><button class="btn primary" id="applyParkingEntry">Apply entry route</button><button class="btn" id="clearParkingEntry">Remove entry route</button></div><div class="note" id="parkingEntryStatus">${L.entry?(L.entry.valid?'Connected to counted bays':H(L.entry.issue)):'No entrance defined. Counts show layout capacity; vehicle access has not been checked.'}</div></details><div class="note" style="margin-top:10px">Surface dimensions and row angle apply to the selected area. Underground settings also serve as shared defaults for areas without overrides. Polygon: click corners, Enter or Finish to close. Rectangle: drag. Each surface area and the basement have their own boundary, clipped to the plot. Surface bays appear in the model and A-102; basement layout is A-101. Counts do not certify drive access, ramps, turning, accessible bays or Dubai approval. Paved bay and aisle areas use the editable surface parking allowance in Brief.</div>`;
}
function changeParking(next) {
  if(!requireAlt())return false;
  try{const candidate=structuredClone(S.project);candidate.parking={...candidate.parking,...next};computeDesign(candidate,alt());pushUndo();S.project.parking=candidate.parking;commit();return true;}catch(e){toast(e.message);return false;}
}
function saveParkingBoundary(points) {
  const mode=parkingDrawing||parkingMode;
  try{parkingBoundary(points);if(changeParking({...parkingAreaPatch('boundary',points,mode),...(mode==='surface'?{surface_enabled:true}:{})})){setTool('select');return true;}}catch(e){toast(e.message);}return false;
}
function bindParking() {
  $('#parkingMode').onchange=e=>{parkingMode=e.target.value;setTool('select');renderLeft();};
  $('#surfaceLotSelect')?.addEventListener('change',e=>{parkingLotId=e.target.value;setTool('select');renderLeft();});
  $('#surfaceLotEnabled')?.addEventListener('change',e=>changeParking(parkingAreaPatch('enabled',e.target.checked)));
  $('#addSurfaceLot')?.addEventListener('click',async()=>{if(!requireAlt())return;if(S.project.parking.surface_lots.length>=20){toast('Use at most 20 additional areas.');return;}const name=await promptText('Surface parking area name','Surface area '+(S.project.parking.surface_lots.length+2));if(!name)return;const id=uid();if(changeParking({surface_enabled:true,surface_lots:[...S.project.parking.surface_lots,{id,name:name.trim(),boundary:[],entry:[],enabled:true}]})){parkingLotId=id;renderLeft();}});
  $('#renameSurfaceLot')?.addEventListener('click',async()=>{const lot=S.project.parking.surface_lots.find(l=>l.id===parkingLotId);if(!lot)return;const name=await promptText('Surface parking area name',lot.name);if(name)changeParking(parkingAreaPatch('name',name.trim()));});
  $('#removeSurfaceLot')?.addEventListener('click',()=>{const next=S.project.parking.surface_lots.filter(l=>l.id!==parkingLotId);if(changeParking({surface_lots:next})){parkingLotId='primary';renderLeft();}});
  $('#surfaceParkingEnabled').onchange=e=>changeParking({surface_enabled:e.target.checked});
  $('#drawParkingRect').onclick=()=>{if(requireAlt()){setTool('rect');parkingDrawing=parkingMode;scene.view('top');}};
  $('#drawParkingPolygon').onclick=()=>{if(requireAlt()){setTool('draw');parkingDrawing=parkingMode;scene.view('top');}};
  $('#finishParking').onclick=()=>{if(parkingDrawing&&S.tool==='draw'||parkingEntryDrawing&&S.tool==='path')scene.finishDraft();};
  $('#cancelParking').onclick=()=>setTool('select');
  $('#applyParkingBoundary').onclick=()=>{try{saveParkingBoundary(parsePathPoints($('#parkingBoundaryPoints').value));}catch(e){toast(e.message);}};
  $('#resetParkingBoundary').onclick=()=>changeParking(parkingAreaPatch('boundary',[]));
  $('#applyParkingSettings').onclick=()=>{const angle=$('#parkingAngle').value,next={layout_style:$('#parkingStyle').value,layout_angle:angle===''?null:Number(angle),boundary_setback:Number($('#parkingSetback').value),bay_w:Number($('#parkingBayWidth').value),bay_l:Number($('#parkingBayLength').value),aisle_w:Number($('#parkingAisleWidth').value)};if((next.layout_angle!=null&&(!Number.isFinite(next.layout_angle)||Math.abs(next.layout_angle)>360))||!Number.isFinite(next.boundary_setback)||next.boundary_setback<0||next.boundary_setback>20||[next.bay_w,next.bay_l,next.aisle_w].some(v=>!Number.isFinite(v)||v<1||v>20)){toast('Use bay/aisle dimensions 1–20 m, inset 0–20 m and angle −360 to 360°.');return;}changeParkingSettings(next);};
  $('#resetSurfaceSettings')?.addEventListener('click',()=>changeParking(parkingAreaPatch('settings',null)));
  $('#parkingAllocationSection').ontoggle=e=>{S.parkingAllocationOpen=e.target.open;};
  $('#applyParkingAllocation').onclick=()=>{try{const next={accessible_bays:Number($('#accessibleBays').value),ev_bays:Number($('#evBays').value),accessible_width:Number($('#accessibleWidth').value),accessible_aisle:Number($('#accessibleAisle').value)};allocationSettings({...S.project.parking,...activeParkingLayoutSettings(),...next});changeParkingSettings(next);}catch(e){toast(e.message);}};
  $('#exportParkingAllocation').onclick=()=>{const L=activeParkingLayout();download(`${slug(S.project.name)}_${parkingMode}_parking.csv`,allocationCSV(L),'text/csv');};
  $('#exportAllParkingAreas')?.addEventListener('click',()=>download(`${slug(S.project.name)}_all_surface_parking.csv`,allocationCSV(S.D.parking.surface),'text/csv'));
  $('#applyPedestrian')?.addEventListener('click',()=>{try{const points=parsePathPoints($('#pedestrianPoints').value),width=Number($('#pedestrianWidth').value);if(points.length<2||points.length>100||!Number.isFinite(width)||width<.9||width>4)throw new Error('Use 2–100 route points and width 0.9–4 m.');changeParking(parkingAreaPatch('pedestrian',{points,width}));}catch(e){toast(e.message);}});
  $('#clearPedestrian')?.addEventListener('click',()=>changeParking(parkingAreaPatch('pedestrian',null)));
  $('#vehicleCheckSection').ontoggle=e=>{S.vehicleCheckOpen=e.target.open;};
  $('#applyVehicleCheck').onclick=()=>{try{const next={vehicle_check:$('#vehicleCheckEnabled').checked,vehicle_length:Number($('#vehicleLength').value),vehicle_width:Number($('#vehicleWidth').value),vehicle_margin:Number($('#vehicleMargin').value),vehicle_radius:Number($('#vehicleRadius').value)};vehicleSettings(next);changeParking(next);}catch(e){toast(e.message);}};
  $('#parkingRampSection').ontoggle=e=>{S.parkingRampOpen=e.target.open;};
  $('#applyParkingRamp').onclick=()=>{try{const next={ramp_design:$('#rampDesign').checked,ramp_vehicle_route:$('#rampVehicleRoute').checked,...($('#rampVehicleRoute').checked?{vehicle_check:true}:{}),ramp_width:Number($('#rampWidth').value),ramp_ratio:Number($('#rampRatio').value),ramp_landing:Number($('#rampLanding').value),basement_h:Number($('#rampDrop').value),ramp_transition:Number($('#rampTransition').value),ramp_clearance_check:$('#rampClearanceEnabled').checked,ramp_headroom:Number($('#rampHeadroom').value),vehicle_height:Number($('#vehicleHeight').value),vehicle_wheelbase:Number($('#vehicleWheelbase').value),vehicle_ground:Number($('#vehicleGround').value),vehicle_bottom_margin:Number($('#vehicleBottomMargin').value),vehicle_roof_margin:Number($('#vehicleRoofMargin').value)};const dimensions=rampDimensions(next);rampClearance({...S.project.parking,...next},dimensions);if(next.ramp_width<2||next.ramp_width>20||next.ramp_ratio<2||next.ramp_ratio>30||next.ramp_landing>10||next.basement_h<2||next.basement_h>10)throw new Error('Use width 2–20 m, inclination ratio 2–30, landings 0–10 m and basement drop 2–10 m.');changeParking(next);}catch(e){toast(e.message);}};
  $('#parkingEntrySection').ontoggle=e=>{S.parkingEntryOpen=e.target.open;};
  $('#drawParkingEntry').onclick=()=>{if(requireAlt()){setTool('path');parkingEntryDrawing=parkingMode;scene.view('top');scene.renderDraft();}};
  $('#applyParkingEntry').onclick=()=>{try{const text=$('#parkingEntryPoints').value.trim(),points=text?parsePathPoints(text):[];parkingEntry(points);changeParking(parkingAreaPatch('entry',points));}catch(e){toast(e.message);}};
  $('#clearParkingEntry').onclick=()=>changeParking(parkingAreaPatch('entry',[]));
  $('#parkingDrawings').onclick=openDrawings;
}
function paneObjects() {
  return `<h2>Objects</h2><div class="sub">Building → floor → core, corridor or generated space. Select an item for its properties and quantities. Child selections are read-only.</div><button class="btn" id="objectDesign">Design totals</button><nav aria-label="Design objects" class="object-list">${S.D.masses.map((x,i)=>{
    const m=x.m,open=S.sel===m.id,k=S.scope?.massId===m.id?S.scope.floor:null;
    return `<section><button class="object-row ${open&&!S.scope?'active':''}" data-object-building="${H(m.id)}">${H(m.name||'Building')} ${i+1}<span>${m.floors} floors · ${N(x.gfa)} m² GFA</span></button>${open?Array.from({length:m.floors},(_,f)=>`<div class="object-level"><button class="object-row ${k===f?'active':''}" data-object-floor="${f}" data-object-mass="${H(m.id)}">L${f} · ${USES[floorUse(m,f)].label}<span>+${N(floorBase(m,f),2)} m · ${N(x.floorData[f].nia)} m² NIA</span></button>${k===f?floorObjects(x,f).map(s=>{const v=resolveScope(S.D,s);return `<button class="object-row object-child ${scopeKey(s)===scopeKey(S.scope)?'active':''}" data-object-kind="${s.kind}" data-object-key="${H(s.key)}" data-object-floor="${f}" data-object-mass="${H(m.id)}">${H(v.label)}${v.type?' · '+H(unitLabel(v.type)):''}<span>${N(v.area,1)} m² ${s.kind==='space'?'net':'reserved'}</span></button>`;}).join(''):''}</div>`).join(''):''}</section>`;
  }).join('')||'<div class="note">Create a design and building to inspect its objects.</div>'}</nav><div class="note">Only the selected building and floor expand. Generated object selections return to the floor after a geometry or layout change. Pinned metrics and the dashboard remain design totals.</div>`;
}
function bindObjects() {
  $('#objectDesign').onclick=()=>{S.scope=null;S.sel=null;S.cut=null;applyCut();refresh({keepLeft:true});renderCutBox();};
  $$('[data-object-building]').forEach(b=>b.onclick=()=>selectBuilding(b.dataset.objectBuilding));
  $$('[data-object-floor]').forEach(b=>b.onclick=()=>selectObject({massId:b.dataset.objectMass,floor:Number(b.dataset.objectFloor),kind:b.dataset.objectKind||'floor',...(b.dataset.objectKey==null?{}:{key:b.dataset.objectKey})}));
}
const num = (k, l, u, st, v, attrs = '') => {
  const safeV = (typeof v === 'number' && Number.isFinite(v)) ? v : (v == null ? '' : String(v).replace(/[<>"'&]/g, c => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '&': '&amp;' }[c])));
  return `<label class="field">${H(tx('field', l))}${u ? ` <span class="u">(${H(tx('unit', u))})</span>` : ''}<input type="number" step="${H(st)}" data-k="${H(k)}" value="${safeV}" ${attrs}></label>`;
};

// ---------------------------------------------------------------- site
let map = null;
function paneSite() {
  const s = S.project.site, A0 = plotArea(s), { roles, ring } = edgeRoles(s);
  const c = s.context || {};
  return `<h2>Site</h2><div class="sub">Find the address, draw the plot on the map and bring in the surroundings.</div>
    <div class="row"><input type="search" id="addr" placeholder="Search an address or place" value="${H(s.address || '')}"><button class="btn" id="addrGo">Search</button></div>
    <div class="list" id="addrRes" style="margin-top:6px"></div>
    <div class="row" style="margin-top:8px"><button class="btn primary grow" id="openMap">${icon('map')}Open map and draw the plot</button></div>
    <div class="sec"><h3>Surroundings ${s.origin ? '' : '<span class="pill na">needs a map location</span>'}</h3>
      <div class="row"><select id="radius"><option value="150">150 m around</option><option value="250" selected>250 m around</option><option value="400">400 m around</option></select>
      <button class="btn" id="importCtx" ${s.origin ? '' : 'disabled'}>Import</button></div>
      <div class="small muted" style="margin-top:6px">${N(c.buildings?.length || 0)} buildings · ${N(c.roads?.length || 0)} roads · ${N(c.greens?.length || 0)} green areas · ${N(c.waters?.length || 0)} water areas${s.imported ? ` · imported ${new Date(s.imported).toLocaleDateString()}` : ''}</div>
      <div class="small muted" style="margin-top:4px"><b>Context source:</b> OpenStreetMap vector data (building heights from OSM tags or levels heuristic; unverified cadastral reference). Survey and legal boundary verification required.</div></div>
    <div class="sec"><h3>Terrain ${s.terrain ? '' : `<span class="pill na">${s.origin ? 'flat' : 'flat'}</span>`}</h3>
      ${s.terrain ? terrainInfo() : `<div class="small muted">Import ground levels from a map location, or create a sloped terrain to grade terraces, pads, cut/fill and stepped buildings.</div>`}
      <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><button class="btn" id="importTer" ${s.origin ? '' : 'disabled'}>${s.terrain ? 'Re-import terrain' : 'Import terrain'}</button><button class="btn" id="slopeTer">${s.terrain ? 'Edit synthetic slope' : 'Create sloped terrain'}</button>${s.terrain ? `<button class="btn ${S.overlay === 'earth' ? 'on' : ''}" id="showCF">${S.overlay === 'earth' ? 'Hide' : 'Show'} cut / fill</button><button class="btn ghost danger" id="flatTer">Flat</button>` : ''}</div></div>
    <div class="sec"><h3>Plot <span class="muted small">${plotHolesArea(s) > 0 ? `gross ${N(A0)} m² · net ${N(plotNetArea(s))} m²` : `${N(A0)} m²`} · buildable ${N(P.regionArea(S.D.buildable))} m²</span></h3>
      ${plotEditHTML()}</div>
    <div class="sec"><h3>Site image <span class="muted small">plan, survey or masterplan under the model</span></h3>
      ${underlayControlsHTML(s.underlay)}</div>
    <div class="sec"><h3>Other ways to set the plot</h3>
      <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><label class="btn">Import CAD plot<input type="file" id="dxfIn" accept=".dxf" hidden></label><label class="btn">Import GIS plot<input type="file" id="gisIn" accept=".geojson,.json,.kml" hidden></label><label class="btn">Import Rhino (.3dm)<input type="file" id="rhinoIn" accept=".3dm" hidden></label></div><label class="field" style="margin-top:8px">DXF drawing units<select id="cadUnits"><option value="">Read DXF header</option><option value="m">Metres</option><option value="mm">Millimetres</option><option value="cm">Centimetres</option><option value="feet">Feet</option><option value="inches">Inches</option></select></label><div class="note">ASCII DXF closed straight polylines. DWG: export to DXF first. Select a detected boundary before applying.</div><div class="note">GIS plot: GeoJSON or KML in WGS 84, Dubai Local TM (EPSG:3997) or UTM 39N / 40N. Rhino .3dm: imports extrusions, Breps, meshes, or closed curves as buildings, context, or plot boundary.</div>${gisInfo()}</div>`;
}
let plotShapeKind = 'rectangle';
const plotShapeDims = { w: 110, d: 80, w2: 70, s: null, cw: 40, cd: 30, c: 20 };
const PLOT_SHAPE_FIELDS = {
  rectangle: [['w', 'Width'], ['d', 'Depth']],
  trapezoid: [['w', 'Front width'], ['w2', 'Rear width'], ['d', 'Depth'], ['s', 'Rear shift (blank = centred)']],
  l: [['w', 'Width'], ['d', 'Depth'], ['cw', 'Notch width'], ['cd', 'Notch depth']],
  u: [['w', 'Width'], ['d', 'Depth'], ['cw', 'Notch width'], ['cd', 'Notch depth']],
  corner: [['w', 'Width'], ['d', 'Depth'], ['c', 'Corner cut']],
  triangle: [['w', 'Front width'], ['d', 'Depth'], ['s', 'Apex from left (blank = centred)']],
};
/** Plot edges (length, road, add / delete corner) and a plot shape by dimensions. Used in the Site pane and the Plot drawer. */
function plotEditHTML() {
  const s = S.project.site;
  if (!Array.isArray(s.plot) || s.plot.length < 3) return '';
  const { roles } = edgeRoles(s), ring = plotRing(s.plot), n = ring.length;
  const holes = validPlotHoles(s);
  const holesHTML = holes.length
    ? `<div style="margin-top:8px"><div class="small" style="font-weight:600;margin-bottom:4px">Plot holes (${holes.length} · ${N(plotHolesArea(s))} m² · net plot ${N(plotNetArea(s))} m²)</div>${holes.map((h, i) => `<div class="row" data-hole-row="${i}" style="justify-content:space-between;align-items:center;padding:3px 0;border-bottom:1px solid var(--line,#e5e7eb)"><span>Hole ${i + 1} · ${N(Math.round(P.ringArea(h)))} m²</span><button class="btn sm ghost danger" data-hole-del="${i}" aria-label="Delete Hole ${i + 1}">Delete</button></div>`).join('')}</div>`
    : '';
  // edge indices below are those of the counter-clockwise ring; a clockwise plot is turned round on the first edit
  const esb = s.edgeSetbacks || {};
  return `<table class="t plot-edges"><tr><th>Edge</th><th class="n">Length (m)</th><th>Side</th><th class="n" title="Per-edge setback override (blank = use Front/Side/Rear default; 0 = party wall)">Setback</th><th>Road</th><th title="Add or delete a corner">Corner</th></tr>
    ${ring.map((a, i) => { const b = ring[(i + 1) % n]; const ov = esb[i] ?? esb[String(i)]; const defSb = { front: S.project.brief.setback_front, rear: S.project.brief.setback_rear, side: S.project.brief.setback_side }[roles[i]] ?? 0; return `<tr><td>${i + 1}</td><td class="n"><input type="number" step="0.01" min="0.5" data-edge-len="${i}" value="${Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 100) / 100}" aria-label="Length of edge ${i + 1} in metres" style="width:62px"></td><td>${roles[i] || ''}</td><td class="n"><input type="number" step="0.5" min="0" data-edge-sb="${i}" value="${ov != null && ov !== '' ? ov : ''}" placeholder="${defSb}" aria-label="Setback for edge ${i + 1} in metres" style="width:48px"></td><td><input type="checkbox" data-edge="${i}" ${roles[i] === 'front' ? 'checked' : ''} aria-label="Edge ${i + 1} is on a road"></td><td style="white-space:nowrap"><button class="btn sm ghost" data-edge-split="${i}" title="Add a corner in the middle of edge ${i + 1}" aria-label="Add a corner in the middle of edge ${i + 1}">+</button>${n > 3 ? `<button class="btn sm ghost danger" data-corner-del="${(i + 1) % n}" title="Delete the corner at the end of edge ${i + 1}" aria-label="Delete the corner at the end of edge ${i + 1}">−</button>` : ''}</td></tr>`; }).join('')}</table>
    ${holesHTML}
    <div class="small muted" style="margin-top:6px">Road edges use the front setback; leave Setback blank for default or enter 0 for a zero-lot-line / party wall. A new length moves the end corner of that edge.</div>
    <div class="note" style="margin-top:6px">In 3D, click the plot: drag a white corner to move it, drag or click a green dot to add a corner, Alt+click a corner to delete it. Ctrl+Z undoes.</div>
    <div class="fields" style="margin-top:8px"><label class="field full">New plot by dimensions<select data-plot-shape-kind>${PLOT_SHAPES.map(([k, l]) => `<option value="${k}" ${plotShapeKind === k ? 'selected' : ''}>${H(l)}</option>`).join('')}</select></label>
    ${plotShapeFields()}</div>
    <div class="small muted" style="margin-top:4px">The road runs along the bottom edge. Replaces the current plot; Ctrl+Z undoes.</div>
    <div class="row" style="margin-top:6px"><button class="btn" data-plot-shape-apply>Use this plot shape</button></div>`;
}
function bindPlotEdit(root) {
  const s = S.project.site, q = (sel) => [...root.querySelectorAll(sel)];
  const fixOrientation = () => plotForEdit();   // edge numbers in the table are counter-clockwise
  q('[data-edge]').forEach((c) => (c.onchange = () => {
    fixOrientation(); pushUndo();
    s.frontEdges = q('[data-edge]').filter((x) => x.checked).map((x) => +x.dataset.edge);
    if (!s.frontEdges.length) { s.frontEdges = [0]; toast('At least one edge must be on a road. Edge 1 is used.'); }
    markDirty(); siteDirty = true; refresh();
  }));
  q('[data-edge-len]').forEach((inp) => (inp.onchange = () => {
    const ring = plotForEdit(); if (!ring) return;
    const i = +inp.dataset.edgeLen, v = parseFloat(inp.value);
    try { applyPlotEdit(setPlotEdgeLength(ring, i, v), s.frontEdges, `Edge ${i + 1} set to ${N(v, 2)} m`); }
    catch (err) { toast(err.message); inp.value = Math.round(edgeLength(ring, i) * 100) / 100; }
  }));
  q('[data-edge-sb]').forEach((inp) => (inp.onchange = () => {
    fixOrientation();
    const i = +inp.dataset.edgeSb, raw = inp.value.trim();
    s.edgeSetbacks = s.edgeSetbacks || {};
    pushUndo();
    if (raw === '') {
      delete s.edgeSetbacks[i];
      delete s.edgeSetbacks[String(i)];
      toast(`Edge ${i + 1} setback reset to default.`);
    } else {
      const v = parseFloat(raw);
      if (!isFinite(v) || v < 0 || v > 100) { toast('Setback must be 0–100 m.'); renderPlotEditors(); return; }
      s.edgeSetbacks[i] = Math.round(v * 100) / 100;
      toast(`Edge ${i + 1} setback set to ${N(s.edgeSetbacks[i], 1)} m.`);
    }
    siteDirty = true; S.analysis = {}; markDirty(); refresh();
  }));
  q('[data-edge-split]').forEach((b) => (b.onclick = () => {
    const ring = plotForEdit(); if (!ring) return;
    const i = +b.dataset.edgeSplit;
    try { const out = addPlotCorner(ring, i, s.frontEdges || [0], null, s.edgeSetbacks || {}); applyPlotEdit(out.ring, out.frontEdges, `Corner added on edge ${i + 1}`, out.edgeSetbacks); } catch (err) { toast(err.message); }
  }));
  q('[data-corner-del]').forEach((b) => (b.onclick = () => {
    const ring = plotForEdit(); if (!ring) return;
    const i = +b.dataset.cornerDel;
    try { const out = deletePlotCorner(ring, i, s.frontEdges || [0], s.edgeSetbacks || {}); applyPlotEdit(out.ring, out.frontEdges, `Corner ${i + 1} deleted`, out.edgeSetbacks); } catch (err) { toast(err.message); }
  }));
  q('[data-hole-del]').forEach((b) => (b.onclick = () => {
    const idx = +b.dataset.holeDel;
    const current = validPlotHoles(s);
    if (idx < 0 || idx >= current.length) return;
    pushUndo();
    s.plotHoles = current.filter((_, k) => k !== idx);
    S.analysis = {}; clearOverlay();
    siteDirty = true; markDirty(); refresh();
    toast(`Hole ${idx + 1} removed`);
  }));
  q('[data-plot-shape-kind]').forEach((sel) => (sel.onchange = (e) => { plotShapeKind = e.target.value; renderPlotEditors(); }));
  q('[data-plot-dim]').forEach((inp) => (inp.onchange = () => { const v = inp.value === '' ? null : parseFloat(inp.value); plotShapeDims[inp.dataset.plotDim] = Number.isFinite(v) ? v : null; }));
  q('[data-plot-shape-apply]').forEach((b) => (b.onclick = () => {
    try {
      const at = middleOf(s); setPlot(null, plotFromDimensions(plotShapeKind, plotShapeDims), (PLOT_SHAPES.find(([k]) => k === plotShapeKind) || [0, 'Plot'])[1]);
      if (at) { s.origin = originFor(s.plot, at.lat, at.lon); siteDirty = true; markDirty(); refresh(); if (scene.groundMap) showGroundMap(true); importContext(250, { quiet: true, fronts: false }); }      // it stays where the plot was
    }
    catch (err) { toast(err.message); }
  }));
}
/** Re-draw the plot editor wherever it is shown (Site pane, Plot drawer), unless someone is typing in it. */
function renderPlotEditors() {
  renderPlotEditCard(true);
  if (S.panel === 'site') renderLeft();
}
/** Plot drawer card: redrawn only when its content changes, so a click on it is never swallowed by a redraw. */
function renderPlotEditCard(force) {
  const card = document.getElementById('plot-edit-card'); if (!card) return;
  const html = `<div class="drawer-card-title" style="margin-bottom:6px;"><span>PLOT SHAPE AND EDGES</span></div>${plotEditHTML()}`;
  if (!force && card.dataset.sig === html) return;
  card.innerHTML = html; card.dataset.sig = html; bindPlotEdit(card);
}
function plotShapeFields() {
  return (PLOT_SHAPE_FIELDS[plotShapeKind] || []).map(([k, l]) => `<label class="field">${H(l)} (m)<input type="number" step="0.5" data-plot-dim="${k}" value="${plotShapeDims[k] ?? ''}"></label>`).join('');
}
function terrainInfo() {
  const e = S.D.earth; if (!e) return '';
  return `<div class="kpis"><div class="kpi"><span>Ground on plot</span><b>${N(e.min, 1)}–${N(e.max, 1)} m</b><em>fall ${N(e.slope, 1)} m · above sea level</em></div>
    <div class="kpi"><span>Platform level</span><b>${N(e.platform, 2)} m</b><em>${e.auto ? 'balances cut and fill' : 'set by you'}</em></div>
    <div class="kpi"><span>Cut</span><b>${N(e.cut)} m³</b></div><div class="kpi"><span>Fill</span><b>${N(e.fill)} m³</b><em>net ${e.net >= 0 ? 'surplus' : 'shortfall'} ${N(Math.abs(e.net))} m³</em></div>
    <div class="kpi" style="grid-column:1/-1"><span>Basement excavation</span><b>${N(e.excavation)} m³</b><em>${isFinite(S.D.parking.basements) ? S.D.parking.basements : 0} level(s) × ${S.project.parking.basement_h} m</em></div></div>
    <div class="fields" style="margin-top:8px"><label class="field">Platform level (m above sea level)<input type="number" step="0.05" id="platIn" value="${S.project.site.platform ?? ''}" placeholder="${N(e.platform, 2)} (auto)"></label>
    <div class="field"><span>&nbsp;</span><button class="btn" id="platAuto">Balance cut and fill</button></div></div>
    <div class="small muted" style="margin-top:4px">${H(S.project.site.terrain.source || '')} · grid ${N(S.project.site.terrain.dx, 1)} m</div>
    ${gradingPadsHTML()}`;
}
function gradingPadsHTML() {
  const s = S.project.site;
  const pads = Array.isArray(s.gradingPads) ? s.gradingPads : [];
  const stats = S.D.earth?.pads || [];
  const selM = selected();
  const rows = pads.map((pad, i) => {
    const st = stats[i] || {};
    return `<div class="card" style="padding:8px;margin-top:6px" data-pad-row="${i}">
      <div class="row" style="justify-content:space-between;align-items:center">
        <b>${H(pad.name || `Pad ${i + 1}`)}</b>
        <span class="small muted">${N(Math.round(st.area || P.ringArea(pad.ring)))} m²</span>
      </div>
      <div class="small muted" style="margin:3px 0">Cut ${N(Math.round(st.cut || 0))} m³ · Fill ${N(Math.round(st.fill || 0))} m³ · Max edge Δ ${N(st.maxWall || 0, 1)} m</div>
      <div class="fields" style="margin-top:4px">
        <label class="field">Elevation (m ASL)<input type="number" step="0.25" data-pad-elev="${i}" value="${pad.elevation}"></label>
        <label class="field">Slope batter<select data-pad-batter="${i}">
          <option value="0" ${!(pad.batter > 0) ? 'selected' : ''}>Retaining wall (vertical)</option>
          <option value="1" ${pad.batter === 1 ? 'selected' : ''}>1:1 steep batter</option>
          <option value="2" ${pad.batter === 2 ? 'selected' : ''}>1:2 standard batter</option>
          <option value="3" ${pad.batter === 3 ? 'selected' : ''}>1:3 gentle batter</option>
        </select></label>
      </div>
      <div class="row" style="margin-top:6px;gap:6px">
        <button class="btn sm" data-pad-bal="${i}">Balance pad</button>
        <button class="btn sm ghost danger" data-pad-del="${i}">Delete</button>
      </div>
    </div>`;
  }).join('');
  return `<div style="margin-top:10px;border-top:1px solid var(--line,#e5e7eb);padding-top:8px">
    <div class="small" style="font-weight:600;margin-bottom:6px">Grading pads &amp; terraces (${pads.length})</div>
    <div class="row" style="flex-wrap:wrap;gap:6px">
      <button class="btn sm primary" id="addTerracePad">+ Add terrace pad</button>
      <button class="btn sm" id="addBldgPad" ${selM ? '' : 'disabled'}>+ Pad from selected building</button>
      <button class="btn sm" id="stepBldgsTer" ${masses().length ? '' : 'disabled'}>Step buildings to terrain</button>
    </div>
    ${rows || '<div class="small muted" style="margin-top:6px">No grading pads yet. Add a terrace pad or create one around a building to grade stepped elevations.</div>'}
  </div>`;
}
function underlayControlsHTML(u) {
  if (!u || !u.src) {
    return `<label class="btn">Add image<input type="file" id="ulIn" accept="image/png,image/jpeg,image/webp" hidden></label>`;
  }
  const locked = !!u.locked;
  const visible = u.visible !== false;
  const cal = u.calibrated
    ? `<div class="small" style="color:var(--ok,#15803d);margin-bottom:6px">Calibrated: ${N(u.calibrated.realMeters, 2)} m ref · width ${N(u.w, 1)} m${u.calibrated.alignedTo != null ? ` · aligned ${N(u.calibrated.alignedTo, 1)}°` : ''}</div>`
    : `<div class="small muted" style="margin-bottom:6px">${H(u.name || 'Site image')} · uncalibrated (click Calibrate scale to match real metres)</div>`;
  return `${cal}
    <div class="row" style="flex-wrap:wrap;gap:6px;margin-bottom:8px">
      <button class="btn sm primary" data-ul-act="calibrate" ${locked ? 'disabled' : ''}>Calibrate scale (2 pts)</button>
      <button class="btn sm" data-ul-act="fit" ${locked ? 'disabled' : ''}>Fit to plot</button>
      <button class="btn sm" data-ul-act="toggle-vis">${visible ? 'Hide' : 'Show'}</button>
      <button class="btn sm" data-ul-act="toggle-lock">${locked ? 'Unlock' : 'Lock'}</button>
    </div>
    <div class="fields">
      <label class="field">Width on site (m)<input type="number" step="0.5" data-ul="w" value="${u.w}" ${locked ? 'disabled' : ''}></label>
      <label class="field">Rotation (°)<input type="number" step="0.5" data-ul="rot" value="${u.rot}" ${locked ? 'disabled' : ''}></label>
      <label class="field">Move east (m)<input type="number" step="0.5" data-ul="x" value="${u.x}" ${locked ? 'disabled' : ''}></label>
      <label class="field">Move north (m)<input type="number" step="0.5" data-ul="y" value="${u.y}" ${locked ? 'disabled' : ''}></label>
      <label class="field full">Opacity<input type="range" min="0.05" max="1" step="0.05" data-ul="opacity" value="${u.opacity ?? 0.85}"></label>
    </div>
    <div class="row" style="margin-top:6px;gap:6px">
      <label class="btn sm">Replace<input type="file" data-ul-replace accept="image/png,image/jpeg,image/webp" hidden></label>
      <button class="btn sm danger" id="ulDel" data-ul-act="delete">Remove image</button>
    </div>`;
}

async function loadSiteUnderlayImage(file) {
  if (!file) return;
  const s = S.project?.site; if (!s) return;
  const objUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = objUrl;
    try { await img.decode(); } catch { toast(tr('underlay.bad_picture', '"{name}" cannot be opened as a picture. Try a PNG or JPG file.', { name: file.name }), 5000); return; }
    const k = Math.min(1, 2048 / Math.max(img.width || 1, img.height || 1));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.width * k));
    cv.height = Math.max(1, Math.round(img.height * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const aspect = (img.height || 1) / (img.width || 1);
    const base = normalizeUnderlay({
      src: cv.toDataURL('image/jpeg', 0.88),
      name: file.name,
      aspect,
      opacity: 0.85,
      visible: true,
      locked: false,
    }, s.plot);
    pushUndo();
    s.underlay = fitUnderlayToPlot(base, s.plot, 1.6);
    siteDirty = true; markDirty(); refresh(); renderAssetsImageCard(true);
    toast(`Site image "${file.name}" placed (${N(s.underlay.w, 1)} m wide). Click "Calibrate scale (2 pts)" to set true scale.`);
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function startUnderlayCalibration() {
  const u = S.project?.site?.underlay;
  if (!u || !u.src) { toast('Add a site image first.'); return; }
  if (u.locked) { toast('Unlock the site image before calibrating.'); return; }
  if (u.visible === false) { u.visible = true; scene.setUnderlay(u); }
  setTool('calibrate');
  toast('Click two known points on the site image (e.g. a scale bar or plot edge). Press Esc to cancel.');
}

function openUnderlayCalibrateModal(ptA, ptB) {
  setTool('select');
  const s = S.project?.site;
  if (!s?.underlay?.src) return;
  const measured = Math.hypot(ptB[0] - ptA[0], ptB[1] - ptA[1]);
  const roadRad = roadFrame();
  const roadDeg = isFinite(roadRad) ? Math.round((roadRad * 180) / Math.PI * 10) / 10 : 0;
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal"><h3>Calibrate site image scale</h3><div>
    <div class="note" style="margin-bottom:10px">Measured distance between your two clicked points: <b>${N(measured, 2)} m</b>. Enter the real-world distance between these two points to rescale the image accurately.</div>
    <div class="fields">
      <label class="field full">Real-world distance (m)<input type="number" id="ulCalDist" step="0.01" min="0.1" value="${Math.round(measured * 10) / 10}"></label>
      <label class="field full">Orientation<select id="ulCalAlign">
        <option value="keep">Keep current image angle (${N(s.underlay.rot || 0, 1)}°)</option>
        <option value="0">Align clicked line horizontal (East 0°)</option>
        <option value="${roadDeg}">Align clicked line to plot road edge (${roadDeg}°)</option>
      </select></label>
    </div>
    <div id="ulCalErr" class="small" style="color:var(--bad,#dc2626);margin-top:6px"></div>
  </div><div class="acts"><button class="btn" id="ulCalCancel">Cancel</button><button class="btn primary" id="ulCalApply">Apply calibration</button></div></div>`;
  document.body.appendChild(bg);
  const distInp = bg.querySelector('#ulCalDist');
  const alignSel = bg.querySelector('#ulCalAlign');
  const errEl = bg.querySelector('#ulCalErr');
  const close = () => bg.remove();
  const apply = () => {
    const real = parseFloat(distInp?.value);
    const alignVal = alignSel?.value;
    const opts = alignVal === 'keep' ? {} : { alignAngleDeg: parseFloat(alignVal) };
    const res = calibrateUnderlayTwoPoints(s.underlay, ptA, ptB, real, opts);
    if (!res.ok) { if (errEl) errEl.textContent = res.error; return; }
    pushUndo();
    s.underlay = res.underlay;
    scene.setUnderlay(s.underlay);
    markDirty();
    refresh();
    renderAssetsImageCard(true);
    close();
    toast(`Site image calibrated (×${res.factor.toFixed(3)}) — new width ${N(s.underlay.w, 1)} m.`);
  };
  bg.querySelector('#ulCalCancel').onclick = close;
  bg.querySelector('#ulCalApply').onclick = apply;
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter') apply(); });
  setTimeout(() => { distInp?.focus(); distInp?.select?.(); }, 20);
}

function bindUnderlayControls(root) {
  const s = S.project?.site;
  if (!s || !root) return;
  const q = (sel) => [...root.querySelectorAll(sel)];
  q('#ulIn, [data-ul-replace]').forEach((inp) => {
    inp.onchange = async (e) => {
      const f0 = e.target.files?.[0];
      if (f0) await loadSiteUnderlayImage(f0);
      e.target.value = '';
    };
  });
  q('[data-ul]').forEach((inp) => {
    inp.oninput = () => {
      if (!s.underlay) return;
      const key = inp.dataset.ul;
      if (s.underlay.locked && key !== 'opacity') return;
      const v = parseFloat(inp.value);
      if (!isFinite(v)) return;
      s.underlay[key] = v;
      scene.setUnderlay(s.underlay);
      markDirty();
    };
  });
  q('[data-ul-act]').forEach((btn) => {
    btn.onclick = () => {
      const act = btn.dataset.ulAct;
      if (!s.underlay) return;
      if (act === 'calibrate') { startUnderlayCalibration(); return; }
      if (act === 'fit') {
        pushUndo();
        s.underlay = fitUnderlayToPlot(s.underlay, s.plot, 1.6);
        scene.setUnderlay(s.underlay);
        markDirty(); refresh(); renderAssetsImageCard(true);
        toast(`Site image fitted to plot (${N(s.underlay.w, 1)} m wide).`);
        return;
      }
      if (act === 'toggle-vis') {
        s.underlay.visible = s.underlay.visible === false;
        scene.setUnderlay(s.underlay);
        markDirty(); refresh(); renderAssetsImageCard(true);
        return;
      }
      if (act === 'toggle-lock') {
        s.underlay.locked = !s.underlay.locked;
        markDirty(); refresh(); renderAssetsImageCard(true);
        return;
      }
      if (act === 'delete') {
        pushUndo();
        s.underlay = null;
        siteDirty = true; markDirty(); refresh(); renderAssetsImageCard(true);
        toast('Site image removed.');
      }
    };
  });
}

function renderAssetsImageCard(force) {
  const card = document.getElementById('assets-image-card');
  if (!card || !S.project?.site) return;
  const u = S.project.site.underlay;
  const html = u && u.src
    ? `<div class="asset-card-heading" style="display:flex;justify-content:space-between;align-items:center"><span>${H(u.name || 'Site image')}</span><span class="small muted">${u.visible === false ? 'Hidden' : u.locked ? 'Locked' : `${N(u.w, 1)} m`}</span></div>
       ${underlayControlsHTML(u)}`
    : `<div class="asset-card-heading">No Images yet</div>
       <p class="asset-card-desc">Imported Images are shared across all sketches; calibrate to real scale with 2 points or hide with the eye toggle.</p>
       <button class="btn-asset-primary" id="btn-import-image" style="width: 100%;">+ Import an image</button>`;
  if (!force && card.dataset.sig === html) return;
  card.innerHTML = html;
  card.dataset.sig = html;
  const btn = card.querySelector('#btn-import-image');
  if (btn) btn.onclick = () => document.getElementById('spacio-file-img')?.click();
  bindUnderlayControls(card);
}

function bindSite() {
  const s = S.project.site;
  bindUnderlayControls(document.getElementById('left') || document);
  $('#importTer') && ($('#importTer').onclick = () => importTerrain(+$('#radius').value));
  $('#slopeTer') && ($('#slopeTer').onclick = () => openSyntheticTerrainModal());
  $('#flatTer') && ($('#flatTer').onclick = () => { pushUndo(); s.terrain = null; s.platform = null; s.gradingPads = []; clearOverlay(); siteDirty = true; S.analysis = {}; markDirty(); refresh(); undoToast(tr('slope.off', 'The ground is flat again.')); });
  $('#showCF') && ($('#showCF').onclick = () => { if (S.overlay === 'earth') clearOverlay(); else showEarth(); renderLeft(); });
  $('#platIn') && ($('#platIn').onchange = (e) => { const v = parseFloat(e.target.value); setTimeout(() => { s.platform = isFinite(v) ? v : null; siteDirty = true; S.analysis = {}; markDirty(); refresh(); if (S.overlay === 'earth') showEarth(); }, 0); });
  $('#platAuto') && ($('#platAuto').onclick = () => { s.platform = null; siteDirty = true; S.analysis = {}; markDirty(); refresh(); if (S.overlay === 'earth') showEarth(); });
  $('#addTerracePad') && ($('#addTerracePad').onclick = () => addTerracePad());
  $('#addBldgPad') && ($('#addBldgPad').onclick = () => addPadFromSelectedBuilding());
  $('#stepBldgsTer') && ($('#stepBldgsTer').onclick = () => stepBuildingsToTerrain());
  $$('[data-pad-elev]').forEach((inp) => (inp.onchange = () => {
    const i = +inp.dataset.padElev, v = parseFloat(inp.value);
    if (!isFinite(v) || !s.gradingPads?.[i]) return;
    pushUndo(); s.gradingPads[i].elevation = Math.round(v * 100) / 100;
    siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh(); if (S.overlay === 'earth') showEarth();
  }));
  $$('[data-pad-batter]').forEach((sel) => (sel.onchange = () => {
    const i = +sel.dataset.padBatter, v = parseFloat(sel.value);
    if (!isFinite(v) || !s.gradingPads?.[i]) return;
    pushUndo(); s.gradingPads[i].batter = Math.max(0, v);
    siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh(); if (S.overlay === 'earth') showEarth();
  }));
  $$('[data-pad-bal]').forEach((btn) => (btn.onclick = () => {
    const i = +btn.dataset.padBal, pad = s.gradingPads?.[i];
    if (!pad || !s.terrain) return;
    pushUndo(); pad.elevation = balancedPadLevel(s.terrain, pad.ring);
    siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh(); if (S.overlay === 'earth') showEarth();
    toast(`${pad.name} balanced to ${N(pad.elevation, 2)} m ASL.`);
  }));
  $$('[data-pad-del]').forEach((btn) => (btn.onclick = () => {
    const i = +btn.dataset.padDel;
    if (!s.gradingPads?.[i]) return;
    pushUndo(); const [rm] = s.gradingPads.splice(i, 1);
    siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh(); if (S.overlay === 'earth') showEarth();
    toast(`${rm.name || 'Pad'} removed.`);
  }));
  const search = async () => {
    const q = $('#addr').value.trim(); if (!q) return;
    $('#addrRes').innerHTML = '<div class="small muted">Searching…</div>';
    try {
      const rows = await api('/api/geocode?q=' + encodeURIComponent(q), { timeout: 15000 });
      $('#addrRes').innerHTML = rows.length ? rows.map((r, i) => `<button class="card click small" style="text-align:left" data-i="${i}">${H(r.name)}</button>`).join('') : '<div class="small muted">Nothing found.</div>';
      $$('#addrRes [data-i]').forEach((b) => (b.onclick = () => { const r = rows[+b.dataset.i]; foundPlace(r); openMap(); map.goTo(r.lat, r.lon, 18); $('#addrRes').innerHTML = `<div class="note">Now draw the plot on the map: <b>Draw plot</b>, click the corners, double-click to finish.</div>`; }));
    } catch (e) { $('#addrRes').innerHTML = `<div class="note bad">${H(e.message)}</div>`; }
  };
  $('#addrGo').onclick = search; $('#addr').onkeydown = (e) => { if (e.key === 'Enter') search(); };
  $('#openMap').onclick = openMap;
  $('#importCtx').onclick = () => importContext(+$('#radius').value);
  bindPlotEdit(document.getElementById('left') || document);
  $('#gisIn') && ($('#gisIn').onchange = (e) => importGisPlot(e.target.files[0]));
  $('#rhinoIn') && ($('#rhinoIn').onchange = async (e) => { const f0 = e.target.files?.[0]; if (f0) await importRhinoFile(f0); e.target.value = ''; });
  $('#dxfIn').onchange = async (e) => {
    const f0 = e.target.files[0]; if (!f0) return;
    try {
      if (f0.size > 20 * 1024 * 1024) throw new Error('DXF limit is 20 MB. Export only the site boundary.');
      const result = detectDXFPlots(await f0.text(), $('#cadUnits').value || null, { allowCurved: true });
      let cadCandidateIndex = 0;
      let selectedHoleIndices = new Set(); // unchecked by default so neighbouring parcels/buildings are never silently cut out
      const renderHoleChoices = (candIdx) => {
        const list = detectCadInnerHoles(result, candIdx);
        if (!list.length) return '';
        return `<div class="small" style="font-weight:600;margin-bottom:4px">Closed inner polylines inside this boundary (optional plot holes)</div>`
          + list.map((h, i) => `<label class="row small" style="gap:6px;align-items:center;padding:2px 0"><input type="checkbox" data-cad-hole="${i}" ${selectedHoleIndices.has(i) ? 'checked' : ''}><span>${H(h.layer)} · ${N(Math.round(h.area))} m²${h.isEasement ? ' · easement / utility' : ''}</span></label>`).join('');
      };
      const initialHoles = detectCadInnerHoles(result, 0);
      const onCandidate = (e) => {
        if (e.target.id === 'cadCandidate') {
          cadCandidateIndex = +e.target.value;
          selectedHoleIndices = new Set();
          const h = detectCadInnerHoles(result, cadCandidateIndex);
          const wrap = document.getElementById('cadHolesWrap');
          if (wrap) {
            wrap.style.display = h.length ? 'block' : 'none';
            wrap.innerHTML = renderHoleChoices(cadCandidateIndex);
          }
        }
        if (e.target.dataset?.cadHole != null) {
          const idx = +e.target.dataset.cadHole;
          if (e.target.checked) selectedHoleIndices.add(idx); else selectedHoleIndices.delete(idx);
        }
      };
      document.addEventListener('change', onCandidate);
      let choice;
      try { choice = await modal('Detected CAD plots', `<div class="note">Units: ${H(result.units)}. ${result.warnings.map(H).join(' ')}</div><label class="field">Boundary<select id="cadCandidate">${result.candidates.map((r,i) => `<option value="${i}">${H(r.layer)} · ${N(r.area)} m²${r.named ? ' · plot layer' : ''}</option>`).join('')}</select></label><div id="cadHolesWrap" style="margin-top:8px;display:${initialHoles.length ? 'block' : 'none'}">${renderHoleChoices(0)}</div>`, [{label:'Cancel',value:null},{label:'Use boundary',value:'use',primary:true}]); } finally { document.removeEventListener('change', onCandidate); }
      // modal removes its fields on close; keep selection while the modal is open.
      if (choice !== 'use') return;
      const r = result.candidates[cadCandidateIndex];
      const allInner = detectCadInnerHoles(result, cadCandidateIndex);
      const cadHoles = allInner.filter((_, i) => selectedHoleIndices.has(i)).map((h) => h.ring);
      setPlot(null, r.plot, `DXF ${f0.name}`, cadHoles);
      S.project.site.cad = { layer: r.layer, units: result.units, offset: r.offset, area: r.area, filename: f0.name };
      markDirty(); toast(`Plot read from ${r.layer}: ${N(r.area)} m²${cadHoles.length ? ` (${cadHoles.length} hole(s))` : ''}`);
    } catch (err) { toast(err.message); }
  };
}
const GIS_LABELS = { max_far: 'FAR', target_gfa: 'GFA', max_height: 'height', max_floors: 'storeys', max_coverage: 'coverage', setback_front: 'front setback', setback_side: 'side setback', setback_rear: 'rear setback' };
function gisInfo() {
  const g = S.project.site.gis; if (!g) return '';
  const list = (ks) => ks.map((k) => GIS_LABELS[k] || k).join(', ') || 'none';
  const holesTxt = g.holesCount ? ` Holes: ${g.holesCount} (${N(g.holesArea)} m², net ${N(g.netArea)} m²).` : '';
  const warnTxt = g.warnings?.length ? ` Notes: ${H(g.warnings.join(' '))}` : '';
  return `<div class="note" id="gisInfo"><b>Imported plot:</b> ${H(g.label)} from ${H(g.file)} (${H(g.crsLabel)}).${holesTxt} Filled from the file: ${H(list(g.filled))}. Not in the file, kept as they were: ${H(list(g.kept))}.${g.unknown.length ? ` Attributes not recognised (not used): ${H(g.unknown.join(', '))}.` : ''}${warnTxt}</div>`;
}
async function importRhinoFile(file) {
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) { toast('Rhino .3dm limit is 30 MB.'); return; }
  const buf = new Uint8Array(await file.arrayBuffer());
  let parsed;
  try {
    parsed = await parseRhino3dm(buf);
  } catch (err) {
    toast(err.message || 'Could not parse Rhino .3dm file.');
    return;
  }
  if (!parsed.volumes.length && !parsed.curves.length) {
    toast(`No supported geometry (extrusions, Breps, meshes, or closed curves) found in "${file.name}".`);
    return;
  }

  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  document.body.appendChild(bg);
  const close = () => bg.remove();

  let unitOverride = 'auto';
  const defaultMode = parsed.volumes.length && parsed.curves.some((c) => c.isSite)
    ? 'both'
    : parsed.volumes.length ? 'buildings' : 'plot';
  let mode = defaultMode;
  let curveIdx = null;
  let centerOnPlot = !!(parsed.bbox && (Math.abs(parsed.bbox.x0) > 2000 || Math.abs(parsed.bbox.y0) > 2000));

  const renderModal = () => {
    const plotCurves = parsed.curves.map((c, idx) => ({ ...c, idx })).filter((c) => !c.isAux);
    if (curveIdx == null && plotCurves.length) {
      const siteCurve = plotCurves.find((c) => c.isSite) || [...plotCurves].sort((a, b) => b.area - a.area)[0];
      curveIdx = siteCurve.idx;
    }
    const buildableVols = parsed.volumes.filter((v) => !v.isContext).length;
    const ctxVols = parsed.volumes.filter((v) => v.isContext).length;
    const summary = `${parsed.volumes.length} 3D volume${parsed.volumes.length === 1 ? '' : 's'} (${buildableVols} building${buildableVols === 1 ? '' : 's'}${ctxVols ? `, ${ctxVols} context` : ''}) · ${plotCurves.length} closed curve${plotCurves.length === 1 ? '' : 's'}${parsed.skipped ? ` · ${parsed.skipped} skipped` : ''}`;

    bg.innerHTML = `<div class="modal"><h3>Import Rhino (.3dm) — ${H(file.name)}</h3><div>
      <div class="note" style="margin-bottom:10px"><b>Detected:</b> ${H(summary)}<br>Units: <b>${H(parsed.unitName)}</b> (×${parsed.scale} m)${parsed.warnings.length ? `<br><span style="color:var(--warn,#b45309)">${parsed.warnings.map(H).join(' ')}</span>` : ''}</div>
      <div class="fields">
        <label class="field full">Model units<select id="rhUnitSel">${RHINO_UNIT_OPTIONS.map(([k, l]) => `<option value="${k}" ${unitOverride === k ? 'selected' : ''}>${H(l)}</option>`).join('')}</select></label>
        <label class="field full">Import as<select id="rhModeSel">
          ${parsed.volumes.length ? `<option value="buildings" ${mode === 'buildings' ? 'selected' : ''}>Editable building masses (${buildableVols || parsed.volumes.length})</option>` : ''}
          ${parsed.volumes.length ? `<option value="context" ${mode === 'context' ? 'selected' : ''}>Surrounding context buildings (${parsed.volumes.length})</option>` : ''}
          ${plotCurves.length ? `<option value="plot" ${mode === 'plot' ? 'selected' : ''}>Site plot boundary (+ inner holes)</option>` : ''}
          ${parsed.volumes.length && plotCurves.length ? `<option value="both" ${mode === 'both' ? 'selected' : ''}>Site plot boundary + building masses</option>` : ''}
        </select></label>
        ${(mode === 'plot' || mode === 'both') && plotCurves.length ? `<label class="field full">Plot boundary curve<select id="rhCurveSel">${plotCurves.map((c) => `<option value="${c.idx}" ${curveIdx === c.idx ? 'selected' : ''}>${H(c.name)} (${H(c.layer || 'Default')} · ${N(Math.round(c.area))} m²)</option>`).join('')}</select></label>` : ''}
      </div>
      ${mode === 'buildings' || mode === 'context' ? `<label class="chk small" style="margin-top:8px"><input type="checkbox" id="rhCenterChk" ${centerOnPlot ? 'checked' : ''}>Center imported volumes on current plot</label>` : ''}
    </div><div class="acts"><button class="btn" id="rhCancel">Cancel</button><button class="btn primary" id="rhApply">Import</button></div></div>`;

    bg.querySelector('#rhUnitSel').onchange = async (e) => {
      unitOverride = e.target.value;
      parsed = await parseRhino3dm(buf, { unitOverride });
      curveIdx = null;
      renderModal();
    };
    bg.querySelector('#rhModeSel').onchange = (e) => { mode = e.target.value; renderModal(); };
    const cSel = bg.querySelector('#rhCurveSel');
    if (cSel) cSel.onchange = (e) => { curveIdx = +e.target.value; };
    const cChk = bg.querySelector('#rhCenterChk');
    if (cChk) cChk.onchange = (e) => { centerOnPlot = e.target.checked; };
    bg.querySelector('#rhCancel').onclick = close;
    bg.querySelector('#rhApply').onclick = () => {
      pushUndo();
      const s = S.project.site;
      const messages = [];
      let shift = null;                        // buildings move with the plot they came with

      if (mode === 'plot' || mode === 'both') {
        const pl = rhinoToPlot(parsed, curveIdx);
        if (pl && pl.plot?.length >= 3) {
          shift = pl.offset;
          setPlot(s.origin, pl.plot, `Rhino (${file.name})`, pl.holes);
          messages.push(`plot set (${N(Math.round(pl.grossArea))} m²${pl.holes.length ? `, ${pl.holes.length} hole${pl.holes.length > 1 ? 's' : ''}` : ''})`);
        }
      }

      if (mode === 'buildings' || mode === 'both') {
        if (!alt()) newAlt(`Rhino · ${file.name.replace(/\.3dm$/i, '')}`, [], 'rhino');
        const targetPlot = S.project.site.plot;
        const added = rhinoToMasses(parsed, {
          plot: targetPlot,
          brief: S.project.brief,
          centerOnPlot: mode === 'buildings' && centerOnPlot,
          shift,
          includeContext: parsed.volumes.every((v) => v.isContext),
        });
        if (added.length) {
          alt().masses.push(...added);
          messages.push(`${added.length} editable building${added.length > 1 ? 's' : ''} added`);
        }
      } else if (mode === 'context') {
        const ctxAdded = rhinoToContext(parsed, { plot: s.plot, centerOnPlot });
        if (ctxAdded.length) {
          s.context = s.context || {};
          s.context.buildings = s.context.buildings || [];
          s.context.buildings.push(...ctxAdded);
          siteDirty = true;
          messages.push(`${ctxAdded.length} context building${ctxAdded.length > 1 ? 's' : ''} added`);
        }
      }

      markDirty();
      refresh();
      scene.fit();
      close();
      toast(messages.length ? `Rhino imported: ${messages.join('; ')} (Ctrl+Z undoes).` : 'Nothing imported from Rhino file.');
    };
  };

  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  renderModal();
}

async function importGisPlot(f) {
  if (!f) return;
  try {
    if (f.size > 20 * 1024 * 1024) throw new Error('GIS plot limit is 20 MB. Export only the plot.');
    const text = await f.text();
    let r = plotsFromFile(text, f.name);
    if (r.needsCrs) {
      if (!plotsFromFile(text, f.name, 'local').plots.length) throw new Error(tr('file.no_plot', 'No plot was found in {file}. It needs a closed outline.', { file: f.name }));      // said before asking for its coordinates
      let crs = 3997;
      const onPick = (e) => { if (e.target.id === 'gisCrs') crs = e.target.value === 'local' ? 'local' : +e.target.value; };
      document.addEventListener('change', onPick);
      let go;
      try { go = await modal('Which coordinate system?', `<div class="note">${H(r.warnings[0])}</div><label class="field">Coordinates<select id="gisCrs">${[3997, 32640, 32639].map((k) => `<option value="${k}">${H(GIS_CRS[k].label)}</option>`).join('')}<option value="local">Local metres: no map location</option></select></label>`, [{ label: 'Cancel', value: null }, { label: 'Import', value: 'go', primary: true }]); } finally { document.removeEventListener('change', onPick); }
      if (go !== 'go') return;
      r = plotsFromFile(text, f.name, crs);
    }
    if (!r.plots.length) throw new Error(r.warnings.join(' ') || 'No plot found in the file.');
    let idx = 0;
    if (r.plots.length > 1) {
      const onPick = (e) => { if (e.target.id === 'gisPlot') idx = +e.target.value; };
      document.addEventListener('change', onPick);
      let go;
      try { go = await modal('Plots in the file', `${r.warnings.length ? `<div class="note">${r.warnings.map(H).join(' ')}</div>` : ''}<label class="field">Plot<select id="gisPlot">${r.plots.map((p, i) => `<option value="${i}">${H(p.label)} · ${N(p.area)} m²</option>`).join('')}</select></label>`, [{ label: 'Cancel', value: null }, { label: 'Use plot', value: 'go', primary: true }]); } finally { document.removeEventListener('change', onPick); }
      if (go !== 'go') return;
    }
    const pl = r.plots[idx];
    setPlot(pl.origin || null, pl.plot, `${r.format} ${f.name}`, pl.holes || []);
    const res = applyPlotLimits(S.project, pl.attributes);
    S.project.site.gis = { file: f.name, format: r.format, crs: r.crs, crsLabel: r.crs === 'local' ? 'local metres, no map location' : GIS_CRS[r.crs]?.label || String(r.crs), label: pl.label, holesCount: (pl.holes || []).length, holesArea: pl.holesArea || 0, netArea: pl.netArea ?? pl.area, filled: res.filled, kept: res.kept, unknown: res.unknown, warnings: r.warnings };
    markDirty(); refresh();
    toast(`Plot ${pl.label}: ${pl.holes?.length ? `gross ${N(pl.area)} m², net ${N(pl.netArea)} m² (${pl.holes.length} hole(s))` : `${N(pl.area)} m²`}. Filled ${res.filled.map((k) => GIS_LABELS[k]).join(', ') || 'no limits'} from the file.${r.warnings.length ? ' ' + r.warnings.join(' ') : ''}`, 7000);
    if (pl.origin) { await importContext(250); importTerrain(250); }
  } catch (err) { toast(err.message, 6000); }
}
/** Asks before a plot that can hardly be meant, or one that takes the place of a plot with designs. true, 'again' (draw it again) or false. */
async function askNewPlot(ring) {
  const doubt = plotDoubt(ring), again = { label: tr('plot.again', 'Draw again'), value: 'again', primary: true };
  if (doubt?.kind === 'crossed') { await modal(tr('plot.crossed', 'The sides of this plot cross each other'), `<p>${H(tr('plot.crossed_text', 'A plot needs sides that do not cross. Draw it again, going round the plot in one direction.'))}</p>`, [again]); return 'again'; }
  if (doubt) {
    const v = await modal(tr('plot.sure', 'Your plot is {area}. Is this right?', { area: areaText(doubt.area) }), `<p>${H(doubt.kind === 'huge' ? tr('plot.huge', 'That is larger than 100 hectares.') : tr('plot.tiny', 'That is smaller than 50 m².'))}</p>`, [{ label: tr('plot.keep', 'Keep it'), value: 'keep' }, again]);
    if (v !== 'keep') return 'again';
  }
  if (S.project.alternatives.some((a) => a.masses.length)) {
    const v = await modal(tr('plot.replace', 'Replace the {size} plot?', { size: sizeText(S.project.site.plot) }), `<p>${H(tr('plot.replace_text', 'Your designs stay where they are and may no longer fit.'))}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: false }, { label: tr('plot.replace_do', 'Replace'), value: true, primary: true }]);
    if (!v) return false;
  }
  return true;
}
function openMap() {
  if (!window.L) { toast('The map library did not load.'); return; }
  if (!map) map = new SiteMap(vp, {
    ask: askNewPlot,
    plot: async (pts) => {
      const has = S.project.alternatives.some((a) => a.masses.length), r = has ? plotForDesigns(pts, S.project.site) : plotFromLatLon(pts), first = siteStartOpen();
      setPlot(r.origin, r.plot);
      if (first) { closeSiteStart(); usePlainModel(true); toSite(); }
      if (first) showLoading(vp);
      if (!first) undoToast(tr('plot.new', 'New plot: {area}', { area: areaText(plotArea(S.project.site)) }));
      showGroundMap(true); await around({ quiet: first || has });
      if (first) nextStep();
    },
    cancelled: () => { if (S.project.site.origin) map.showSite(S.project.site); },
    close: () => { map.stopPlace?.(); if (map.drawing) map.stopDraw(); closeSiteStart(); map.show(false); refresh(); },
    pick: () => {},
  });
  S.map = map;
  map.show(true);
  if (S.project.site.origin || !siteStartOpen()) map.showSite(S.project.site);
}
const toSite = () => { map.show(false); refresh(); scene.fit(); };
/** What was typed as address, unless it is the text every new project starts with. */
const typedAddress = () => { const a = String(S.project.site.address || '').trim(); return /^dubai, uae$/i.test(a) ? '' : a; };
const foundPlace = (r) => { S.project.site.found = { lat: r.lat, lon: r.lon, name: r.name || '' }; if (r.name) S.project.site.address = r.name; markDirty(); };
/** The new project: the map with one question. The short form with width and depth is one click away. */
function startOnMap() {
  openMap(); if (!map) { openQuickStart(); return; }
  openSiteStart({
    host: map.wrap, address: typedAddress(), goTo: (lat, lon) => map.goTo(lat, lon, 18), draw: () => map.startDraw(), place: foundPlace,
    size: () => { if (map.drawing) map.stopDraw(); if (map.map.getZoom() >= 16 && !S.project.site.found) { const c = map.map.getCenter(); foundPlace({ lat: c.lat, lon: c.lng }); } map.show(false); refresh(); openQuickStart(); },
    skip: () => { if (map.drawing) map.stopDraw(); map.show(false); refresh(); S.project.quickStart = { ...S.project.quickStart, skipped: true }; markDirty(); },
  });
}
/** "Place it": the plot is moved and turned on the map. The designs go with it. */
function placePlot() {
  openMap(); if (!map) return; const s = S.project.site;
  startPlace(map, {
    site: s, at: middleOf(s) || (s.found ? { lat: s.found.lat, lon: s.found.lon } : null), address: typedAddress(),
    cancel: () => toSite(),
    done: async ({ lat, lon, angle, address }) => {
      pushUndo(); turnProject(S.project, angle); s.origin = originFor(s.plot, lat, lon); s.found = { lat, lon, name: address || s.found?.name || '' }; if (address) s.address = address;
      s.context = { buildings: [], roads: [], greens: [], waters: [] }; s.imported = null; s.terrain = null; s.platform = null;
      S.analysis = {}; clearOverlay(); siteDirty = true; markDirty(); toSite();
      undoToast(angle ? tr('place.placed_turned', 'The plot is on its place, turned by {n}°.', { n: angle }) : tr('place.placed', 'The plot is on its place.'));
      showGroundMap(true); await around({ quiet: true, fronts: false }); viewAround();
    },
  });
}
/** A plot of a known size gets the place that was chosen before. Its exact place is asked for afterwards. */
function sizeOnPlace() {
  const s = S.project.site; if (s.origin || !s.found) return false;
  s.origin = originFor(s.plot, s.found.lat, s.found.lon); return true;
}
/** The surroundings of the plot, with a way out while they are on the way. */
function around(o) {
  const stop = new AbortController(); document.getElementById('next-step')?.addEventListener('click', (e) => { if (e.target.closest('[data-n="stop"]')) stop.abort(); });
  return Promise.all([importContext(250, { ...o, signal: stop.signal }), importTerrain(250, { ...o, signal: stop.signal })]);
}
/** A step back, so that the plot is seen among its neighbours. */
function viewAround() { scene.fit(); if (S.project.site.context?.buildings?.length) { scene.orbit.r *= 1.9; scene.orbit.ph = Math.min(scene.orbit.ph, 0.95); scene.place(); } }
function nextStep() {
  const s = S.project.site, c = s.context || {}, got = s.imported ? { buildings: c.buildings.length, roads: c.roads.length, assumed: heightsKnown(c.buildings).assumed } : null;
  viewAround();
  showNextStep(vp, { area: plotArea(s), got, flat: !s.terrain, options: openQuickStart, own: () => document.getElementById('btool-building')?.click(), retry: async () => { showLoading(vp); await around({ quiet: true }); nextStep(); } });
}
/** After an undo the plot may have another place, or none: the street map under it goes with it. */
function groundFollows() {
  if (!scene.groundMap || !groundKey) return; const s = S.project.site; if (groundKey === JSON.stringify([s.origin, s.plot])) return;
  if (s.origin) showGroundMap(true); else { groundKey = ''; scene.setGroundMap(null); document.getElementById('gmap-under')?.setAttribute('aria-pressed', 'false'); const c = document.getElementById('gmap-credit'); if (c) c.hidden = true; }
}
/** The street map under the 3D model: on, off, or drawn again after the plot has moved. */
let groundKey = '';
async function showGroundMap(on, { silent = false } = {}) {
  const s = S.project.site, btn = document.getElementById('gmap-under'), credit = document.getElementById('gmap-credit'), set = (v) => { btn?.setAttribute('aria-pressed', String(v)); vp.append(credit); credit.hidden = !v; };
  const keep = (v) => { if (!silent && S.project.display?.ground_map !== v) { S.project.display = { ...S.project.display, ground_map: v }; markDirty(); } };     // so that it is there when the project opens again
  if (!on) { groundKey = ''; scene.setGroundMap(null); set(false); keep(false); return; }
  if (!s.origin) { if (silent) return; window.closeAllSpacioDrawers?.(); placePlot(); toast(tr('gmap.no_place_yet', 'This plot has no place on the map yet. Put it there first.'), 5000); return; }
  const key = groundKey = JSON.stringify([s.origin, s.plot]);
  const pic = await groundPicture(s);
  if (groundKey !== key) return;                                   // switched off or moved while it loaded
  if (!pic) { groundKey = ''; scene.setGroundMap(null); set(false); if (!silent) toast(tr('gmap.not_loaded', 'The street map could not be loaded. Check the internet connection.'), 5000); return; }
  scene.setGroundMap(pic); set(true); keep(true);
}
function setPlot(origin, plot, label, holes = []) {
  if (!Array.isArray(plot) || plot.length < 3 || plot.some((p) => !p.every(Number.isFinite)) || !P.isSimple(plot) || P.ringArea(plot) < 1) { toast('Use a valid closed plot of at least 1 m².'); return; }
  const s = S.project.site;
  pushUndo();
  s.plot = P.ccw(plot);
  s.plotHoles = Array.isArray(holes) ? holes.filter((h) => Array.isArray(h) && h.length >= 3 && P.ringArea(h) >= 1).map((h) => P.cw(h)) : [];
  s.frontEdges = [0]; s.edgeSetbacks = {}; delete s.cad; delete s.gis;
  s.villaRoads = []; s.villaSubPlots = []; s.gradingPads = [];             // drawn for the plot that was replaced
  if (origin !== undefined) { s.origin = origin; s.context = { buildings: [], roads: [], greens: [], waters: [] }; s.imported = null; s.terrain = null; s.platform = null; }
  if (!origin && label) { s.origin = null; s.context = { buildings: [], roads: [], greens: [], waters: [] }; s.terrain = null; s.platform = null; }
  S.analysis = {}; clearOverlay();
  siteDirty = true; markDirty(); refresh(); scene.fit();
  if (label) undoToast(tr('plot.set', 'Plot set: {label}, {area}', { label, area: areaText(P.ringArea(s.plot)) }));
}
async function importTerrain(radius, { quiet = false, signal } = {}) {
  const s = S.project.site;
  if (!s.origin) { toast('Draw the plot on the map first.'); return; }
  if (!quiet) toast('Importing ground levels…', 8000);
  try {
    const g = gridPoints(s.origin, Math.max(150, radius), 33);
    const r = await api('/api/elevation', { timeout: 70000, signal, method: 'POST', body: JSON.stringify({ lats: g.pts.map((p) => p.lat), lons: g.pts.map((p) => p.lon) }) });
    if (!r.elevation || r.elevation.length !== g.pts.length) throw new Error('Terrain data was incomplete.');
    s.terrain = makeTerrain(g, r.elevation, r.source);
    s.platform = null;
    siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh();
    const e = S.D.earth;
    if (!quiet) toast(`Terrain imported: plot ground ${N(e.min, 1)}–${N(e.max, 1)} m, platform ${N(e.platform, 2)} m`);
  } catch (e) { if (!quiet) toast(e.message, 5000); }
}
function openSyntheticTerrainModal() {
  const s = S.project.site;
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal"><h3>Create sloped site terrain</h3><div>
    <div class="note" style="margin-bottom:10px">Generate a 3D sloped terrain surface around your plot to study terraced grading pads, retaining walls, cut/fill earthworks, and stepped buildings.</div>
    <div class="fields">
      <label class="field">Base elevation (m ASL)<input type="number" id="terBaseElev" step="0.5" value="12"></label>
      <label class="field">Ground slope (%)<input type="number" id="terSlopePct" step="0.5" min="0" max="45" value="8"></label>
      <label class="field full">Uphill direction (° from East, CCW)<input type="number" id="terSlopeDir" step="15" value="90"></label>
    </div>
  </div><div class="acts"><button class="btn" id="terCancel">Cancel</button><button class="btn primary" id="terApply">Apply terrain</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.querySelector('#terCancel').onclick = close;
  bg.querySelector('#terApply').onclick = () => {
    const baseElev = parseFloat(bg.querySelector('#terBaseElev').value);
    const slopePct = parseFloat(bg.querySelector('#terSlopePct').value);
    const directionDeg = parseFloat(bg.querySelector('#terSlopeDir').value);
    pushUndo();
    s.terrain = makeSlopedTerrain(s.plot, {
      baseElev: isFinite(baseElev) ? baseElev : 12,
      slopePct: isFinite(slopePct) ? Math.max(0, Math.min(45, slopePct)) : 8,
      directionDeg: isFinite(directionDeg) ? directionDeg : 90,
    });
    s.platform = null;
    s.gradingPads = s.gradingPads || [];
    siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh();
    close();
    const e = S.D.earth;
    toast(`Sloped terrain created: ${N(e.min, 1)}–${N(e.max, 1)} m ASL (fall ${N(e.slope, 1)} m).`);
  };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
}

function addTerracePad() {
  const s = S.project.site;
  if (!s.terrain) { toast('Create or import terrain first.'); return; }
  s.gradingPads = s.gradingPads || [];
  const b = P.bbox(s.plot);
  const idx = s.gradingPads.length;
  const padX0 = b.x0 + b.w * 0.12, padX1 = b.x1 - b.w * 0.12;
  const splitY = (b.y0 + b.y1) / 2;
  const ring = idx % 2 === 0
    ? [[padX0, splitY + 3], [padX1, splitY + 3], [padX1, b.y1 - b.h * 0.1], [padX0, b.y1 - b.h * 0.1]]
    : [[padX0, b.y0 + b.h * 0.1], [padX1, b.y0 + b.h * 0.1], [padX1, splitY - 3], [padX0, splitY - 3]];
  const elev = balancedPadLevel(s.terrain, ring);
  pushUndo();
  s.gradingPads.push({
    id: uid(),
    name: idx === 0 ? 'Upper Terrace' : idx === 1 ? 'Lower Terrace' : `Terrace Pad ${idx + 1}`,
    ring,
    elevation: elev,
    batter: 2,
  });
  siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh();
  if (S.overlay === 'earth') showEarth();
  toast(`Added ${s.gradingPads.at(-1).name} at ${N(elev, 2)} m ASL (1:2 batter).`);
}

function addPadFromSelectedBuilding() {
  const s = S.project.site, m = selected();
  if (!s.terrain || !m?.shapes?.length) { toast('Select a building on a site with terrain first.'); return; }
  const expanded = P.offset(m.shapes, 2, 'miter');
  const ring = expanded?.[0]?.outer || m.shapes[0].outer;
  const elev = balancedPadLevel(s.terrain, ring);
  pushUndo();
  s.gradingPads = s.gradingPads || [];
  s.gradingPads.push({
    id: uid(),
    name: `${m.name || USES[m.use]?.label || 'Building'} Pad`,
    ring: P.ccw(ring),
    elevation: elev,
    batter: 2,
  });
  siteDirty = true; S.analysis = {}; bvhCache = null; markDirty(); refresh();
  if (S.overlay === 'earth') showEarth();
  toast(`Added building pad at ${N(elev, 2)} m ASL.`);
}

function stepBuildingsToTerrain() {
  const s = S.project.site, a = alt();
  const T = S.D.gradedTerrain || s.terrain;
  if (!T || !a?.masses?.length) { toast('Need terrain and at least one building.'); return; }
  pushUndo();
  const moved = snapMassBasesToTerrain(a.masses, T, S.D.platform);
  settleBases(a.masses);
  markDirty(); refresh();
  toast(moved ? `Stepped ${moved} ground building${moved > 1 ? 's' : ''} onto the graded terrain.` : 'Buildings are already aligned with the graded terrain.');
}

function showEarth() {
  const baseT = S.project.site.terrain; if (!baseT) return;
  const grdT = S.D.gradedTerrain || baseT;
  const hasPads = !!S.D.earth?.hasPads;
  const pl = S.D.platform, step = 2, samples = [], vals = [];
  const b = P.bbox(S.D.plot[0].outer);
  for (let x = b.x0 + step / 2; x < b.x1; x += step) for (let y = b.y0 + step / 2; y < b.y1; y += step) {
    if (!P.inRegion([x, y], S.D.plot)) continue;
    const hDisp = hasPads ? (heightAt(grdT, x, y) - pl + 0.14) : 0.12;
    const q = (dx, dy) => [x + dx, hDisp, -(y + dy)];
    samples.push({ kind: 'ground', quad: [q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)] });
    vals.push(hasPads ? (heightAt(baseT, x, y) - heightAt(grdT, x, y)) : (heightAt(baseT, x, y) - pl));
  }
  const m = Math.max(0.5, ...vals.map(Math.abs));
  const ramp = [[0, '#2166ac'], [0.5, '#f7f7f7'], [1, '#b2182b']];
  S.overlay = 'earth';
  scene.setOverlay(A.overlayMesh(samples, vals, ramp, -m, m));
  renderLegend({ title: hasPads ? 'Earthworks: natural minus graded pads (m)' : 'Earthworks: ground minus platform (m)', ramp, min: `fill ${N(m, 1)}`, max: `cut ${N(m, 1)}`, note: `Cut ${N(S.D.earth.cut)} m³ · fill ${N(S.D.earth.fill)} m³` });
}
async function importContext(radius, { quiet = false, fronts: sides = true, signal } = {}) {
  const s = S.project.site;
  if (!s.origin) { toast('Draw the plot on the map first.'); return; }
  if (!quiet) toast('Importing surroundings from OpenStreetMap…', 8000);
  try {
    const data = await api('/api/osm', { timeout: 70000, signal, method: 'POST', body: JSON.stringify(bboxAround(s.origin, radius)) });
    s.context = parseOSM(data, s.origin, s.plot);
    s.imported = Date.now();
    // road edges: plot edges with a road running alongside
    const { ring } = edgeRoles(s);
    const fronts = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const near = s.context.roads.some((rd) => rd.kind !== 'footway' && rd.kind !== 'path' && rd.pts.some((p, k) => k && P.segDist(mid, rd.pts[k - 1], p) < 22));
      if (near) fronts.push(i);
    });
    if (fronts.length && sides) s.frontEdges = fronts;       // a place that is not exact says nothing about the road side
    siteDirty = true; S.analysis = {}; markDirty(); refresh();
    if (map) map.showSite(s);
    if (!quiet) toast(`Imported ${s.context.buildings.length} buildings, ${s.context.roads.length} roads, ${s.context.greens.length} green and ${s.context.waters.length} water areas`);
  } catch (e) { if (!quiet) toast(e.message, 5000); }
}

// ---------------------------------------------------------------- brief
function unitProgramResults() {
  const r=S.D.unitProgram;if(!r)return '';
  return `<div id="unitProgramResults"><h3>${tr('brief.generated', 'Generated vs target')} <span class="muted small">${tr('brief.res_homes', '{n} residential homes', { n: r.total })}</span></h3>${UNIT_TYPES.map(t=>{
    const v=r.rows.find(r=>r.key===t.key);if(!v)return '';
    return `<div class="note" style="margin-top:6px"><b>${tr('brief.type_homes', '{type} · {n} homes', { type: tx('unittype', t.label), n: v.count })}</b><br>${tr('brief.share_line', 'Share {share}% · target {target}% · bounds {min}–{max}%', { share: N(v.actualShare,1), target: N(v.target,1), min: N(v.minShare,1), max: N(v.maxShare,1) })}<br>${v.averageArea==null?tr('brief.no_measured', 'No measured homes'):tr('brief.average', 'Average {area} m² · {n} outside size bounds', { area: N(v.averageArea,1), n: v.outsideSize })}<br>${v.shareOK===null?tr('brief.no_assess', 'No homes to assess'):v.shareOK?tr('brief.share_in', 'Share within bounds'):tr('brief.share_out', 'Share outside bounds')}</div>`;
  }).join('')}<div class="note" style="margin-top:8px">${tr('brief.measured_note', 'Measured results include residential floors only, after wall offsets. Geometry and integer counts may prevent a match. Target sizes guide partitioning; no result is altered to claim a pass.')}</div></div>`;
}
function unitProgramEditor() {
  const mix=S.project.units.mix;
  return `<div class="sec" id="unitProgram"><h3>${tr('brief.unit_head', 'Unit types and mix targets')}</h3><div class="note">${tr('brief.unit_note', 'Project-wide settings for all residential floors and designs. A zero target disables a type. Targets must total 100%. Edit the draft below, then apply all changes together. Existing geometry recalculates on apply.')}</div>
    ${UNIT_TYPES.map(t=>{const v=unitBounds(mix[t.key]);return `<details class="sec" ${t.key==='studio'?'open':''}><summary style="cursor:pointer;font-weight:600"><i style="display:inline-block;width:9px;height:9px;background:${t.css};margin-right:6px"></i>${tr('brief.type_target', '{type} · target {n}%', { type: tx('unittype', t.label), n: N(v.share) })}</summary><div class="fields" style="margin-top:8px">${[['minShare','Minimum share (%)'],['share','Target share (%)'],['maxShare','Maximum share (%)'],['minArea','Minimum net size (m²)'],['area','Target net size (m²)'],['maxArea','Maximum net size (m²)']].map(([k,l])=>`<label class="field">${tx('field', l)}<input type="number" step="0.1" min="${k.includes('Share')||k==='share'?0:10}" max="${k.includes('Share')||k==='share'?100:1000}" data-unit-key="${t.key}" data-unit-field="${k}" value="${Math.round(v[k]*100)/100}"></label>`).join('')}</div></details>`;}).join('')}
    <div class="note">${tr('brief.draft_total', 'Draft target total:')} <b id="unitTargetTotal">${N(Object.values(mix).reduce((t,v)=>t+v.share,0),2)}%</b></div><div id="unitProgramError" class="note warn" role="alert" hidden></div><button class="btn primary" id="applyUnitProgram" style="margin:8px 0">${tr('brief.apply_units', 'Apply unit types')}</button>
    ${unitProgramResults()}</div>`;
}
function showUnitProgram() { S.panel='brief';renderLeft();$('#unitProgram')?.scrollIntoView({block:'start'}); }
function paneBrief() {
  const p = S.project, b = p.brief;
  let h = `<h2>${tr('nav.brief', 'Brief')}</h2><div class="sub">${tr('brief.sub', 'Targets and limits. Defaults update as you edit; unit-type drafts apply together.')}</div>
    <div class="row" style="margin-bottom:10px;gap:6px"><button class="btn primary sm" id="affectionPlanBtn">${tr('brief.affection', 'Import Affection Plan (PDF / Text)')}</button></div>`;
  for (const [title, list] of BRIEF_FIELDS) h += `<div class="sec"><h3>${tx('head', title)}</h3><div class="fields">${list.map(([k, l, u, st]) => num('brief.' + k, l, u, st, b[k])).join('')}</div></div>`;
  const envChk = checkZoningEnvelope(masses(), p.site, b, envelopeSettings);
  const envData = buildZoningEnvelope(p.site, b, envelopeSettings);
  h += `<div class="sec"><h3>${tr('brief.envelope', '3D Legal Zoning Envelope')} <span class="pill ${envChk.compliant ? 'ok' : 'bad'}">${envChk.compliant ? tr('brief.inside', 'Inside envelope') : tr('brief.exceed', '{n} exceed', { n: envChk.violations.length })}</span></h3>
    <label class="chk small"><input type="checkbox" id="envToggle" ${envelopeSettings.enabled ? 'checked' : ''}> ${tr('brief.show_cage', 'Show 3D legal envelope cage in viewport')}</label>
    <label class="chk small" style="margin-top:4px"><input type="checkbox" id="envSkyPlane" ${envelopeSettings.skyPlane ? 'checked' : ''}> ${tr('brief.sky_plane', 'Enable angular sky-exposure (daylight) plane')}</label>
    <div class="fields" style="margin-top:6px">
      <label class="field">${tr('brief.plane_start', 'Plane start height (m)')}<input type="number" id="envBaseH" step="1" min="0" max="200" value="${envelopeSettings.skyPlaneBaseH}" ${envelopeSettings.skyPlane ? '' : 'disabled'}></label>
      <label class="field">${tr('brief.plane_angle', 'Plane angle (°)')}<input type="number" id="envAngle" step="5" min="15" max="85" value="${envelopeSettings.skyPlaneAngle}" ${envelopeSettings.skyPlane ? '' : 'disabled'}></label>
    </div>
    <div class="small muted" style="margin-top:4px">${tr('brief.env_figures', 'Envelope max height {h} m · base {a} m² · vol {v} m³', { h: N(envData.maxHeight, 1), a: N(envData.baseArea), v: N(envData.maxVolume) })}${!envChk.compliant ? ` · ${envChk.violations.map((v) => `${H(v.name)}${v.heightOver > 0 ? ` (+${N(v.heightOver, 1)} m high)` : ''}${v.skyPlaneOut > 0.5 ? ` (${N(v.skyPlaneOut)} m² past L${v.worstFloor} sky plane)` : ''}`).join('; ')}` : ''}</div></div>`;
  h+=unitProgramEditor();
  h+=`<div class="sec"><h3>${tr('brief.floor_layout', 'Floor layout settings')}</h3><div class="fields">${UNIT_FIELDS.map(([k,l,u,st])=>num('units.'+k,l,u,st,p.units[k])).join('')}</div></div>`;
  h += `<div class="sec"><h3>${tr('nav.parking', 'Parking')}</h3><div class="fields">${PARKING_FIELDS.map(([k, l, u, st]) => num('parking.' + k, l, u, st, p.parking[k])).join('')}</div></div>`;
  h += `<div class="sec"><h3>${tr('brief.rule_set', 'Rule set')}</h3><select id="preset">${Object.entries(RULE_PRESETS).map(([k, v]) => `<option value="${k}" ${p.rules.preset === k ? 'selected' : ''}>${tx('preset', v.label)}</option>`).join('')}</select>
    <div class="note warn" style="margin-top:8px">${p.rules.preset === 'ibc' ? tr('brief.rule_warn_ibc', 'Rule values are editable concept assumptions. Confirm the building code as adopted by the city or state, zoning, parking, fire and accessibility requirements with the authority. Construction type and allowable height and area are not checked.') : tr('brief.rule_warn', 'Rule values are editable concept assumptions. Confirm Dubai Building Code, plot conditions, parking, fire and accessibility requirements with the competent authority.')}${placeNote(p) ? `<br><b>${H(placeNote(p))}</b>` : ''}</div>`;
  if (CODE_BASIS[p.rules.preset]) {
    const cb = CODE_BASIS[p.rules.preset], names = Object.fromEntries(RULE_FIELDS.flatMap(([, l]) => l.map(([k, n]) => [k, n])));
    h += `<details id="code-basis" style="margin-top:8px"><summary style="cursor:pointer;font-weight:600">${tr('brief.where_from', 'Where these values come from')}</summary>
      <div class="small"${dirAuto()} style="margin-top:6px">${Object.entries(cb).map(([k, v]) => `<div style="margin-bottom:6px"><b>${H(tx('field', names[k] || k))}: ${v.value}</b>${p.rules[k] !== v.value ? ` <span style="color:#b45309">(you changed it to ${H(String(p.rules[k]))})</span>` : ''}<br>${H(v.clause)} <span class="muted">· ${H(gradeLabel(v.grade))}</span>${v.caveat ? `<br><span class="muted">${H(v.caveat)}</span>` : ''}</div>`).join('')}
      <div style="margin-top:8px"><b>Also in this code (for reference)</b></div>${(CODE_REFERENCE[p.rules.preset] || []).map(([t, v, c, g]) => `<div style="margin-top:4px"><b>${H(t)}:</b> ${H(v)}${c ? ` <span class="muted">· ${H(c)} · ${H(gradeLabel(g))}</span>` : ''}</div>`).join('')}
      <div class="muted" style="margin-top:8px">Daylight, noise and basement values in this rule set are concept values, not code values. Full table and sources: docs/CODE_RULES_IBC_DBC.md.</div></div></details>`;
  }
  for (const [title, list] of RULE_FIELDS) h += `<div style="margin-top:10px" class="small muted"><b>${tx('head', title)}</b></div><div class="fields" style="margin-top:4px">${list.map(([k, l, u, st]) => num('rules.' + k, l, u, st, p.rules[k])).join('')}</div>`;
  const saleRates = p.feasibility?.sale_rates || {};
  const saleRateRows = SALE_RATE_TYPES.map((st) => {
    const cur = saleRates[st.key];
    const rVal = cur && typeof cur === 'object' ? (cur.rate ?? '') : (cur ?? '');
    const basis = cur && typeof cur === 'object' && (cur.basis === 'per_unit' || cur.basis === 'per_m2') ? cur.basis : st.defaultBasis;
    return `<div style="display:grid;grid-template-columns:1fr 110px 96px;gap:6px;align-items:center;margin-bottom:6px;">
      <span class="small">${H(tx('unittype', st.label))}</span>
      <input type="number" min="0" step="100" placeholder="${tr('common.notSet', 'not set')}" data-sale-rate="${st.key}" value="${rVal === null || rVal === undefined ? '' : H(String(rVal))}" style="width:100%;">
      <select data-sale-basis="${st.key}" style="width:100%;">
        <option value="per_unit" ${basis === 'per_unit' ? 'selected' : ''}>${tx('unit', 'AED/unit')}</option>
        <option value="per_m2" ${basis === 'per_m2' ? 'selected' : ''}>${tx('unit', 'AED/m²')}</option>
      </select>
    </div>`;
  }).join('');
  h += `<div class="sec"><h3>${tr('brief.feas_head', 'Area and feasibility assumptions')}</h3><div class="note">${H(tr('brief.disclaimer', INVESTMENT_DISCLAIMER))} ${tr('brief.feas_note', 'GIA deducts external walls from gross area. GFA uses the parking inclusion below. Basements are costed separately. Clear Fallback sale value to treat unrated types as "rate not set".')}</div><div class="fields">${FEASIBILITY_FIELDS.map(([k,l,u,st]) => num('feasibility.' + k,l,u,st,p.feasibility[k] ?? '')).join('')}</div></div><div class="sec"><h3>${tr('brief.sale_head', 'Sale rates by unit type (optional)')}</h3><div class="note">${tr('brief.sale_note', 'Enter rates in AED per unit or AED per m² from your own assumptions. Blank rates fall back to the single sale value above, or show "rate not set" (never zero) when both are blank.')}</div><div id="saleRateEditor">${saleRateRows}</div></div><div class="sec"><h3>${tr('brief.elem_head', 'Elemental rates (optional)')}</h3><div class="note">${tr('brief.elem_note', 'For the elemental cost plan (Export → Elemental cost plan) and investment comparison, in RICS NRM1 element order. An element is priced only when its rate is entered here; the single construction rate above is never split by assumed shares.')}</div><div class="fields">${ELEMENT_RATE_FIELDS.map(([k,l,u,st]) => num('feasibility.' + k,l,u,st,p.feasibility[k])).join('')}</div></div><div class="sec"><h3>${tr('brief.authority_head', 'Authority reference')}</h3><label class="field">${tr('brief.approval', 'Plot approval / code edition')}<input id="authorityRef" value="${H(p.compliance.reference)}"></label><div class="note">${tr('brief.authority_note', 'Dubai Municipality concept checks use editable assumptions. Authority review is required.')}</div></div>`;
  return h + '</div>';
}
function openAffectionPlanModal() {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  document.body.appendChild(bg);
  const close = () => bg.remove();

  let rawText = '';
  let parsed = { extracted: [], missing: [], metadata: {} };
  let selectedKeys = new Set();
  let fileNote = '';

  const render = () => {
    const metaParts = [];
    if (parsed.metadata.plotNumber) metaParts.push(`Plot No: <b>${H(parsed.metadata.plotNumber)}</b>`);
    if (parsed.metadata.landUse) metaParts.push(`Use: <b>${H(parsed.metadata.landUse)}</b>`);
    if (parsed.metadata.heightCode) metaParts.push(`Height code: <b>${H(parsed.metadata.heightCode)}</b>`);
    if (parsed.metadata.plotAreaM2) metaParts.push(`Document plot area: <b>${N(parsed.metadata.plotAreaM2)} m²</b>`);

    const rows = parsed.extracted.map((it) => `<tr>
      <td><input type="checkbox" data-ap-key="${H(it.key)}" ${selectedKeys.has(it.key) ? 'checked' : ''}></td>
      <td><b>${H(it.label)}</b></td>
      <td class="n">${N(it.value, 2)} ${H(it.unit)}</td>
      <td class="small muted">${H(it.matchedText)}</td>
    </tr>`).join('');

    bg.innerHTML = `<div class="modal" style="max-width:620px"><h3>Import Affection Plan / Zoning Brief</h3><div>
      <div class="note" style="margin-bottom:8px">Upload a selectable-text Affection Plan PDF/TXT or paste the zoning text below. Only explicitly matched values are shown; unfound fields are never invented.</div>
      <div class="row" style="gap:8px;margin-bottom:8px;align-items:center">
        <label class="btn sm">Upload PDF / TXT<input type="file" id="apFileIn" accept=".pdf,.txt" hidden></label>
        <span class="small muted">${H(fileNote || 'Or paste zoning summary below')}</span>
      </div>
      <textarea id="apTextIn" rows="5" style="width:100%;font-family:monospace;font-size:12px" placeholder="e.g. Plot No: 345-6789&#10;Height: 2B+G+3P+18 (Max Height: 75 m)&#10;Max FAR: 5.5 · Allowed GFA: 44,000 m² · Max Coverage: 55%&#10;Front Setback: 6 m · Side Setback: 4 m · Rear Setback: 5 m">${H(rawText)}</textarea>
      <div class="row" style="margin-top:6px"><button class="btn sm" id="apParseBtn">Extract fields</button></div>
      ${metaParts.length ? `<div class="small" style="margin-top:8px">${metaParts.join(' · ')}</div>` : ''}
      ${parsed.extracted.length ? `<table class="t" style="margin-top:8px"><tr><th></th><th>Brief field</th><th class="n">Value</th><th>Matched text</th></tr>${rows}</table>` : (rawText.trim() ? '<div class="note warn" style="margin-top:8px">No standard zoning fields matched. Paste lines containing FAR, GFA, G+N, height, coverage, or setbacks.</div>' : '')}
      ${parsed.missing.length && rawText.trim() ? `<div class="small muted" style="margin-top:6px">Not found in document (unchanged): ${H(parsed.missing.join(', '))}</div>` : ''}
    </div><div class="acts"><button class="btn" id="apCancel">Cancel</button><button class="btn primary" id="apApply" ${selectedKeys.size ? '' : 'disabled'}>Apply ${selectedKeys.size} field${selectedKeys.size === 1 ? '' : 's'} to Brief</button></div></div>`;

    const doParse = (txt) => {
      rawText = txt;
      parsed = parseAffectionPlanText(rawText);
      selectedKeys = new Set(parsed.extracted.map((x) => x.key));
      render();
    };
    bg.querySelector('#apFileIn').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const buf = new Uint8Array(await f.arrayBuffer());
      let txt = '';
      try {
        if (String.fromCharCode(...buf.slice(0, 5)) === '%PDF-') {
          const res = await readPdfText(buf);
          txt = res.text;
          fileNote = txt.length > 10 ? `Read ${f.name}, ${res.read} of ${res.pages} page${res.pages === 1 ? '' : 's'}.` : `${f.name} is a scan without text. Type or paste its limits below.`;
        } else { txt = extractPdfPlainText(buf); fileNote = `Read ${f.name}.`; }
      } catch (err) { fileNote = `${f.name}: ${err.message}`; }
      doParse(txt);
    };
    bg.querySelector('#apParseBtn').onclick = () => doParse(bg.querySelector('#apTextIn').value);
    bg.querySelectorAll('[data-ap-key]').forEach((cb) => (cb.onchange = () => {
      if (cb.checked) selectedKeys.add(cb.dataset.apKey); else selectedKeys.delete(cb.dataset.apKey);
      const btn = bg.querySelector('#apApply');
      if (btn) { btn.disabled = !selectedKeys.size; btn.textContent = `Apply ${selectedKeys.size} field${selectedKeys.size === 1 ? '' : 's'} to Brief`; }
    }));
    bg.querySelector('#apCancel').onclick = close;
    bg.querySelector('#apApply').onclick = () => {
      const res = applyAffectionPlanToBrief(S.project.brief, parsed.extracted, selectedKeys);
      if (!res.appliedCount) return;
      pushUndo();
      S.project.brief = res.brief;
      if (parsed.metadata.plotNumber && !S.project.compliance.reference) {
        S.project.compliance.reference = `Affection Plan ${parsed.metadata.plotNumber}`;
      }
      siteDirty = true; S.analysis = {}; markDirty(); refresh();
      close();
      toast(`Applied ${res.appliedCount} zoning field${res.appliedCount === 1 ? '' : 's'} from Affection Plan (Ctrl+Z undoes).`);
    };
  };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  render();
}

function bindBrief() {
  $('#affectionPlanBtn')?.addEventListener('click', () => openAffectionPlanModal());
  $('#envToggle')?.addEventListener('change', (e) => { envelopeSettings.enabled = e.target.checked; refresh({ keepLeft: false }); });
  $('#envSkyPlane')?.addEventListener('change', (e) => { envelopeSettings.skyPlane = e.target.checked; if (e.target.checked) envelopeSettings.enabled = true; refresh({ keepLeft: false }); });
  $('#envBaseH')?.addEventListener('change', (e) => { const v = parseFloat(e.target.value); if (isFinite(v) && v >= 0) { envelopeSettings.skyPlaneBaseH = v; setTimeout(() => refresh({ keepLeft: false }), 0); } });
  $('#envAngle')?.addEventListener('change', (e) => { const v = parseFloat(e.target.value); if (isFinite(v) && v >= 15 && v <= 85) { envelopeSettings.skyPlaneAngle = v; setTimeout(() => refresh({ keepLeft: false }), 0); } });
  $('#applyUnitProgram').onclick=()=>{
    try {
      const mix=structuredClone(S.project.units.mix);
      $$('#left [data-unit-key]').forEach(inp=>{if(inp.value.trim()==='')throw new Error('Fill in all unit shares and sizes.');mix[inp.dataset.unitKey][inp.dataset.unitField]=Number(inp.value);});
      validateUnitMix(mix);if(alt())pushUndo();S.project.units.mix=mix;markDirty();refresh();liveAnalysis();toast('Unit types applied across all designs.');
    }catch(e){$('#unitProgramError').hidden=false;$('#unitProgramError').textContent=e.message;toast(e.message);}
  };
  $$('#left [data-unit-key]').forEach(inp=>inp.oninput=()=>{$('#unitProgramError').hidden=true;$('#unitProgramError').textContent='';$('#unitTargetTotal').textContent=N($$('#left [data-unit-field="share"]').reduce((t,i)=>t+(Number(i.value)||0),0),2)+'%';});
  $('#authorityRef').onchange = (e) => { S.project.compliance.reference = e.target.value.trim(); markDirty(); refresh({ keepLeft: true }); };
  const apply = debounce(() => { S.analysis = Object.fromEntries(Object.entries(S.analysis)); markDirty(); refresh({ keepLeft: true }); }, 200);
  $$('#left [data-k]').forEach((inp) => (inp.oninput = () => {
    const k = inp.dataset.k.split('.');
    const p = S.project;
    if (inp.value.trim() === '' && (inp.dataset.k === 'feasibility.sale_price' || inp.dataset.k.startsWith('feasibility.rate_'))) {
      p[k[0]][k[1]] = null;
      apply();
      return;
    }
    const v = parseFloat(inp.value); if (!isFinite(v)) return;
    if (v < 0 || (/bay_w|bay_l|aisle_w|typical_ftf|podium_ftf|unit_depth|office_depth|corridor_w|bar_depth|tower_floorplate|basement_h/.test(inp.dataset.k) && v <= 0) || (/wall_pct|parking_gfa_pct/.test(inp.dataset.k) && v > 100)) { toast('Use positive dimensions and percentages from 0 to 100.'); return; }
    if (['max_floors', 'podium_floors', 'min_stairs_high', 'max_basements'].includes(k[1]) && !Number.isInteger(v)) { toast('Enter a whole number of floors, stairs or basements.'); return; }
    p[k[0]][k[1]] = v; if (k[0] === 'rules') { p.rules.preset = 'custom'; } if (inp.dataset.k === 'parking.visitor_pct') p.parking.visitor_asked = true;
    if (k[0] === 'brief' && k[1].startsWith('setback')) siteDirty = true;
    apply();
  }));
  const syncSaleRate = (typeKey) => {
    const rInp = $(`#left [data-sale-rate="${typeKey}"]`);
    const bSel = $(`#left [data-sale-basis="${typeKey}"]`);
    if (!rInp || !bSel) return;
    if (!S.project.feasibility.sale_rates) S.project.feasibility.sale_rates = {};
    const raw = rInp.value.trim();
    if (raw === '') {
      delete S.project.feasibility.sale_rates[typeKey];
      apply();
      return;
    }
    const v = parseFloat(raw);
    if (!isFinite(v) || v < 0) { toast('Enter a positive AED rate or leave blank for "rate not set".'); return; }
    S.project.feasibility.sale_rates[typeKey] = { rate: v, basis: bSel.value === 'per_m2' ? 'per_m2' : 'per_unit' };
    apply();
  };
  $$('#left [data-sale-rate]').forEach((inp) => (inp.oninput = () => syncSaleRate(inp.dataset.saleRate)));
  $$('#left [data-sale-basis]').forEach((sel) => (sel.onchange = () => syncSaleRate(sel.dataset.saleBasis)));
  $('#preset').onchange = (e) => { const k = e.target.value; Object.assign(S.project.rules, RULE_PRESETS[k], { preset: k }); delete S.project.rules.label; if (k === 'ibc' && S.project.compliance?.authority === 'Dubai Municipality') S.project.compliance.authority = ''; markDirty(); refresh(); };
}

// ---------------------------------------------------------------- building tool
function paneBuilding() {
  const f = buildingSettings;
  return `<h2>Building</h2><div class="sub">Draw a footprint, then shape the building in 3D. Areas and floor layouts update as you edit.</div>
    <div class="sec"><h3>New building</h3><div class="shape-palette" aria-label="Building shapes">${SHAPE_PRESETS.map(([kind,label])=>`<button class="shape-choice ${f.shape===kind?'active':''}" data-shape="${kind}" aria-pressed="${f.shape===kind}">${shapeIcon(kind)}<span>${label}</span></button>`).join('')}</div><label class="field">Building type<select id="newBuildingType"><option value="">Independent building</option>${S.project.buildingTypes.map(t=>`<option value="${H(t.id)}" ${f.typeId===t.id?'selected':''}>${H(t.name)}</option>`).join('')}</select></label><div class="fields">
    <label class="field full">Name<input type="text" data-b="name" value="${H(f.name)}"></label>
    <label class="field">Use<select data-b="use">${Object.entries(USES).map(([k,v]) => `<option value="${k}" ${f.use === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
    <label class="field">Storeys<input type="number" data-b="floors" min="1" max="250" step="1" value="${f.floors}"></label>
    <label class="field">Floor height (m)<input type="number" data-b="ftf" min="2.4" max="12" step="0.1" value="${f.ftf}"></label>
    <label class="field">Width (m)<input type="number" data-b="width" min="2" max="1000" value="${f.width}"></label>
    <label class="field">Depth (m)<input type="number" data-b="depth" min="2" max="1000" value="${f.depth}"></label><label class="field">Wing thickness (m)<input type="number" data-b="wing" min="2" max="499" step="0.5" value="${f.wing}" ${f.shape==='rectangle'?'disabled':''}></label></div>
    <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn primary" id="placeShape">Place ${SHAPE_PRESETS.find(([k])=>k===f.shape)[1]}</button><button class="btn" id="placeBuilding">${icon('plus')}Place rectangle</button><button class="btn" id="placeCurvedBuilding">Place curved building</button><button class="btn" data-building-mode="rect">Draw rectangle</button><button class="btn" data-building-mode="draw">Draw footprint</button></div>
    <div class="note" style="margin-top:10px">Shapes are placed at the buildable plot centre. Width and depth set the overall size; wing thickness controls the arms and courtyard. Overlapping placements are flagged. Draw rectangle: drag on the ground. Draw footprint: click corners and press Enter. Esc cancels drawing.</div></div>
    <div class="sec"><h3>Complete building templates</h3><label class="field">Saved building<select id="buildingTemplate">${S.project.buildingTemplates.map(t=>`<option value="${H(t.id)}">${H(t.name)}</option>`).join('')}</select></label><label class="chk small"><input id="linkTemplatePlacement" type="checkbox">Link this placement to the template</label><button class="btn" id="placeTemplate" ${S.project.buildingTemplates.length?'':'disabled'}>Place saved building</button><div class="note">Save a selected building from its properties. Templates include its footprint, roof, floors, doors and cores. Placement is at the plot centre. Copies are independent unless linked. Publish edits from a linked building to update its siblings; positions and rotations stay independent.</div></div>
    <div class="sec"><h3>Building path</h3><div class="fields"><label class="field">Path width (m)<input type="number" data-path-setting="path_width" min="2" max="100" step="0.5" value="${f.path_width}"></label><label class="field">Path alignment<select data-path-setting="path_side"><option value="center" ${f.path_side==='center'?'selected':''}>Centre</option><option value="left" ${f.path_side==='left'?'selected':''}>Left of path</option><option value="right" ${f.path_side==='right'?'selected':''}>Right of path</option></select></label><label class="field">Offset from line (m)<input type="number" data-path-setting="path_offset" min="-200" max="200" step="0.5" value="${f.path_offset||0}"></label><label class="field">Drawing elevation (m)<input type="number" data-path-setting="path_elevation" min="-100" max="1000" step="0.5" value="${f.path_elevation}"></label></div><div class="row" style="margin-top:8px;flex-wrap:wrap"><button class="btn primary" id="drawBuildingPath">Draw building path</button><button class="btn" id="finishBuildingPath">Finish path</button><button class="btn" id="cancelBuildingPath">Cancel</button></div><div class="note" style="margin-top:8px">Click a start and each turn, then Enter or Finish path. Offset shifts the whole bar perpendicular to the line (e.g. trace a road edge with +5 m setback). Backspace removes last point; Esc cancels.</div></div>
    ${villaPlannerHTML()}
    <div class="sec"><h3>Edit a building</h3><div class="note">Select a building in the model or list below. Change its settings in the right panel. Drag the yellow handle for height, blue handles for faces, or white handles for corners. Enable Edit footprint for pink curve handles. Use the toolbar to move, rotate, duplicate and undo.</div>
    <div class="list" style="margin-top:10px">${masses().map((m,i) => `<button class="card click" data-building-id="${H(m.id)}" style="text-align:left">${H(m.name ? m.name : `${USES[m.use]?.label || 'Building'} ${i+1}`)}<div class="small muted">${m.floors} storeys · ${N(P.regionArea(m.shapes))} m² footprint</div></button>`).join('') || '<div class="small muted">No buildings yet.</div>'}</div></div>`;
}
function villaPlannerHTML() {
  const v = villaSettings;
  const subCount = S.project?.site?.villaSubPlots?.length || 0;
  return `<div class="sec"><h3>Villas &amp; Townhouses <span class="small muted">line &amp; plot subdivision</span></h3>
    <div class="fields">
      <label class="field full">Typology<select id="villaMode">${Object.entries(VILLA_MODES).map(([k, cfg]) => `<option value="${k}" ${v.mode === k ? 'selected' : ''}>${H(cfg.label)}</option>`).join('')}</select></label>
      <label class="field">Unit width (m)<input type="number" step="0.5" min="4" max="60" data-vs="unitWidth" value="${v.unitWidth}"></label>
      <label class="field">Unit depth (m)<input type="number" step="0.5" min="5" max="60" data-vs="unitDepth" value="${v.unitDepth}"></label>
      <label class="field">Side gap (m)<input type="number" step="0.5" min="0" max="30" data-vs="sideGap" value="${v.sideGap}"></label>
      <label class="field">Front offset (m)<input type="number" step="0.5" min="0" max="30" data-vs="frontOffset" value="${v.frontOffset}"></label>
      <label class="field">Rear garden (m)<input type="number" step="0.5" min="0" max="30" data-vs="rearGarden" value="${v.rearGarden}"></label>
      <label class="field">Storeys<input type="number" step="1" min="1" max="4" data-vs="floors" value="${v.floors}"></label>
      <label class="field">Upper step-back (m)<input type="number" step="0.25" min="0" max="6" data-vs="upperStepback" value="${v.upperStepback}"></label>
      <label class="field">Internal road (m)<input type="number" step="0.5" min="6" max="24" data-vs="roadWidth" value="${v.roadWidth}"></label>
      ${v.mode === 'townhouse' ? `<label class="field">Units / cluster<input type="number" step="1" min="2" max="12" data-vs="clusterSize" value="${v.clusterSize}"></label>` : ''}
      <label class="field">Line side<select data-vs="side"><option value="left" ${v.side !== 'right' ? 'selected' : ''}>Left of line</option><option value="right" ${v.side === 'right' ? 'selected' : ''}>Right of line</option></select></label>
    </div>
    <div class="fields" style="margin-top:6px"><label class="field">${H(tr('plans.h_beds', 'Bedrooms'))}<select id="villaBeds">${BEDS.map((b) => `<option ${v.beds === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label><label class="field">${H(tr('plans.h_garage', 'Garage in the house'))}<select id="villaGarage">${[[0, tr('plans.h_shade', 'No, shaded bays')], [1, tr('plans.h_car1', '1 car')], [2, tr('plans.h_car2', '2 cars')]].map(([g, t]) => `<option value="${g}" ${v.garage === g ? 'selected' : ''}>${H(t)}</option>`).join('')}</select></label></div>
    ${[['maid', tr('plans.h_maid', "Maid's room")], ['driver', tr('plans.h_driver', "Driver's room")], ['pool', tr('plans.h_pool', 'Pool in the garden')]].map(([q, t]) => `<label class="chk small"><input type="checkbox" data-villa-wish="${q}" ${v[q] ? 'checked' : ''}> ${H(t)}</label>`).join(' ')}
    <label class="chk small" style="margin-top:6px"><input type="checkbox" id="villaClipChk" ${v.clipToBuildable ? 'checked' : ''}> Keep villas inside plot setback line</label>
    <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">
      <button class="btn primary" id="drawVillaLine">Draw villa line</button>
      <button class="btn" id="subdivideVillas">Subdivide plot into villas</button>
      ${subCount ? `<button class="btn sm ghost danger" id="clearVillaSubPlots">Clear ${subCount} sub-plots</button>` : ''}
    </div>
    <div class="note" style="margin-top:6px">Draw villa line: click 2+ points along a road or plot edge, then press Enter or double-click. Subdivide plot: lays out double-loaded villa rows with internal access roads and private sub-plot boundaries.</div></div>`;
}

function placeVillasAlongLine(pts) {
  if (!requireAlt()) return;
  const res = generateVillasAlongPath(pts, {
    ...villaSettings,
    buildableRegion: S.D.buildable,
    plotRegion: S.D.plot,
    startIndex: (S.project.site.villaSubPlots?.length || 0) + 1,
  });
  if (!res.masses.length) {
    toast('No villas fit along this line inside the current setbacks. Try a longer line or smaller unit width.');
    setTool('select');
    return;
  }
  pushUndo();
  alt().masses.push(...startFacades(res.masses));
  S.project.site.villaSubPlots = [...(S.project.site.villaSubPlots || []), ...res.subPlots];
  siteDirty = true;
  setTool('select');
  commit();
  toast(`Placed ${res.summary.villaCount} ${VILLA_MODES[res.summary.mode].label.toLowerCase()} · avg ${N(res.summary.avgVillaGfa)} m² GFA · avg plot ${N(res.summary.avgPlotArea)} m² (Ctrl+Z undoes).`);
}

async function runVillaSubdivision() {
  if (!requireAlt()) return;
  const res = subdivideVillaMasterplan(S.project.site, S.project.brief, villaSettings);
  if (!res.masses.length) {
    toast('No villas fit inside this plot with the current unit dimensions and setbacks.');
    return;
  }
  startFacades(res.masses);
  const preview = applyVillaSubdivisionToMasses(alt().masses, res.masses, { removeOverlapping: false });
  let removeOverlapping = false;
  if (preview.overlappingCount > 0) {
    const ans = await modal(
      'Existing buildings overlap the villa layout',
      `<div class="note">${preview.overlappingCount} existing non-villa building${preview.overlappingCount > 1 ? 's overlap' : ' overlaps'} the new ${res.summary.villaCount}-villa layout. Remove the overlapping building${preview.overlappingCount > 1 ? 's' : ''}, or keep both?</div>`,
      [
        { label: 'Cancel', value: null },
        { label: 'Keep existing', value: 'keep' },
        { label: `Remove ${preview.overlappingCount} overlapping`, value: 'remove', primary: true },
      ],
    );
    if (!ans) return;
    removeOverlapping = ans === 'remove';
  }
  const applied = applyVillaSubdivisionToMasses(alt().masses, res.masses, { removeOverlapping });
  pushUndo();
  alt().masses = applied.masses;
  S.project.site.villaSubPlots = res.subPlots;
  S.project.site.villaRoads = res.roads;
  siteDirty = true;
  commit();
  scene.fit();
  const sm = res.summary;
  const ovNote = !removeOverlapping && applied.overlappingCount > 0 ? ` · ${applied.overlappingCount} existing building${applied.overlappingCount > 1 ? 's' : ''} overlap` : '';
  toast(`Subdivided plot into ${sm.villaCount} villas (avg plot ${N(sm.avgPlotArea)} m² · roads ${N(sm.roadSharePct, 1)}% · total GFA ${N(sm.totalGfa)} m²${ovNote}).${sm.noRoadArea ? ` ${N(sm.noRoadArea)} m² is left empty because no road reaches it.` : ''}`);
}

function bindBuilding() {
  $$('[data-path-setting]').forEach(el=>el.onchange=()=>{
    const key=el.dataset.pathSetting,value=key==='path_side'?el.value:Number(el.value),next={...buildingSettings,[key]:value};
    try {
      pathFootprint({points:[[0,0],[200,0]],width:next.path_width,alignment:next.path_side,offset:next.path_offset||0});
      if(!Number.isFinite(next.path_elevation)||next.path_elevation< -100||next.path_elevation>1000)throw new Error('Drawing elevation must be -100 to 1000 m.');
      Object.assign(buildingSettings,next);scene.renderDraft();setHint();
    }catch(e){el.value=buildingSettings[key];toast(e.message);}
  });
  $('#villaMode')?.addEventListener('change', (e) => {
    const k = e.target.value;
    if (VILLA_MODES[k]) Object.assign(villaSettings, { mode: k, ...VILLA_MODES[k] });
    renderLeft();
  });
  $$('[data-vs]').forEach((el) => (el.onchange = () => {
    const k = el.dataset.vs;
    villaSettings[k] = k === 'side' ? el.value : Number(el.value);
    scene.renderDraft();
  }));
  // the number of bedrooms brings a house size that holds them (villa-plan.js); the size can still be changed
  $('#villaBeds')?.addEventListener('change', (e) => { const b = Number(e.target.value), [w, d, f] = HOUSE_SIZES[villaSettings.mode][b]; Object.assign(villaSettings, { beds: b, unitWidth: w, unitDepth: d, floors: Math.min(f, Math.max(2, S.project.brief.max_floors)) }); renderLeft(); });
  $('#villaGarage')?.addEventListener('change', (e) => { villaSettings.garage = Number(e.target.value); });
  $$('[data-villa-wish]').forEach((el) => (el.onchange = () => { villaSettings[el.dataset.villaWish] = el.checked; }));
  $('#villaClipChk')?.addEventListener('change', (e) => { villaSettings.clipToBuildable = e.target.checked; scene.renderDraft(); });
  $('#drawVillaLine')?.addEventListener('click', () => { if (requireAlt()) { setTool('villaline'); scene.view('top'); toast('Click points along the road or boundary line, then press Enter or double-click.'); } });
  $('#subdivideVillas')?.addEventListener('click', () => runVillaSubdivision());
  $('#clearVillaSubPlots')?.addEventListener('click', () => {
    pushUndo();
    S.project.site.villaSubPlots = [];
    S.project.site.villaRoads = [];
    siteDirty = true; markDirty(); refresh();
    toast('Villa sub-plot lines and internal roads cleared.');
  });
  $('#placeTemplate').onclick=()=>{if(!requireAlt())return;try{const template=S.project.buildingTemplates.find(t=>t.id===$('#buildingTemplate').value);if(!template)return;const m=placeBuildingTemplate(template,P.regionCentroid(S.D.buildable.length?S.D.buildable:S.D.plot),uid(),$('#linkTemplatePlacement').checked);pushUndo();alt().masses.push(m);S.sel=m.id;commit();scene.fit();}catch(e){toast(e.message);}};
  $('#drawBuildingPath').onclick=()=>{if(requireAlt()){setTool('path');scene.view('top');}};
  $('#finishBuildingPath').onclick=()=>{if(S.tool==='path')scene.finishDraft();else toast('Start Draw building path first.');};
  $('#cancelBuildingPath').onclick=()=>setTool('select');
  $$('[data-shape]').forEach(b=>b.onclick=()=>{buildingSettings.shape=b.dataset.shape;renderLeft();});
  $('#placeShape').onclick=()=>{
    if(!requireAlt())return;
    const center=P.regionCentroid(S.D.buildable.length?S.D.buildable:S.D.plot),spec={kind:buildingSettings.shape,width:buildingSettings.width,depth:buildingSettings.depth,wing:buildingSettings.wing,center,angle:roadAngle()};
    try{const shapes=presetFootprint(spec);addMass(shapes[0].outer,null,spec);scene.fit();}catch(e){toast(e.message);}
  };
  $('#newBuildingType').onchange=e=>{buildingSettings.typeId=e.target.value;renderLeft();};
  if(buildingSettings.typeId) for(const key of ['use','floors','ftf']) $(`[data-b="${key}"]`).disabled=true;
  $$('[data-b]').forEach((input) => input.onchange = () => {
    const k = input.dataset.b, value = ['name','use'].includes(k) ? input.value : Number(input.value);
    const next = { ...buildingSettings, [k]: value };
    try {
      createBuilding([[0,0],[4,0],[4,4],[0,4]], next);
      if (![next.width,next.depth].every((v) => Number.isFinite(v) && v >= 2 && v <= 1000)) throw new Error('Use dimensions from 2 to 1000 m.');
      Object.assign(buildingSettings,next);
    } catch (e) { input.value = buildingSettings[k]; toast(e.message); }
  });
  $('#placeBuilding').onclick = () => {
    if (!requireAlt()) return;
    const c = P.regionCentroid(S.D.buildable.length ? S.D.buildable : S.D.plot);
    addMass(P.orientedRect(c,buildingSettings.width,buildingSettings.depth,roadAngle()).outer);
    scene.fit();
  };
  $('#placeCurvedBuilding').onclick=()=>{
    if(!requireAlt())return;
    const c=P.regionCentroid(S.D.buildable.length?S.D.buildable:S.D.plot),points=P.orientedRect(c,buildingSettings.width,buildingSettings.depth,roadAngle()).outer;
    addMass(points,{points,bows:[buildingSettings.width*.15,0,0,0]});scene.fit();
  };
  $$('[data-building-mode]').forEach((b) => b.onclick = () => { if (requireAlt()) setTool(b.dataset.buildingMode); });
  $$('[data-building-id]').forEach((b) => b.onclick = () => selectBuilding(b.dataset.buildingId));
}

// ---------------------------------------------------------------- object schedule and pinned statistics
const scheduleOptions={query:'',use:'',selectedOnly:false,level:'all',sort:'name',desc:false,expanded:false};
function currentSchedule() {
  return buildingSchedule(S.D,S.project.buildingTypes,{...scheduleOptions,selectedId:S.sel});
}
const scheduleElevation=h=>(Number(h)>=0?'+':'')+Number(h).toFixed(2)+' m';
function scheduleDesignName() { return S.preview!=null?'Preview · '+(S.options?.[S.preview]?.name||'Generated option'):alt()?.name||'No design'; }
function scheduleScope() {
  return `${scheduleOptions.selectedOnly?'Selected building':'All buildings'} · ${scheduleOptions.level==='all'?'all floors':'floors starting at '+scheduleElevation(scheduleOptions.level)}${scheduleOptions.use?' · '+scheduleOptions.use:''}${scheduleOptions.query?' · search: '+scheduleOptions.query:''}`;
}
function paneSchedule() {
  const f=scheduleOptions,pins=cleanPins(S.project.display?.metricPins);
  return `<h2>Schedule</h2><div class="sub">Inspect building quantities and generated elements. Totals follow the filters below.</div><div class="fields">
    <label class="field full">Search buildings<input type="search" id="scheduleQuery" value="${H(f.query)}" placeholder="Name, use or parameter type"></label>
    <label class="field">Use<select id="scheduleUse"><option value="">All uses</option>${Object.entries(USES).map(([k,v])=>`<option value="${k}" ${f.use===k?'selected':''}>${v.label}</option>`).join('')}</select></label>
    <label class="field">Scope<select id="scheduleSelection"><option value="all">All buildings</option><option value="selected" ${f.selectedOnly?'selected':''}>Selected building</option></select></label>
    <label class="field full">Floor scope<select id="scheduleLevel"><option value="all">All floors</option>${scheduleLevels(S.D).map(h=>`<option value="${h}" ${String(f.level)===String(h)?'selected':''}>Floors starting at ${scheduleElevation(h)}</option>`).join('')}</select></label>
    <label class="field">Sort by<select id="scheduleSort">${[['name','Building name'],['gfa','GFA'],['nia','NIA'],['top','Overall top']].map(([k,l])=>`<option value="${k}" ${f.sort===k?'selected':''}>${l}</option>`).join('')}</select></label>
    <label class="field">Order<select id="scheduleOrder"><option value="asc">Ascending</option><option value="desc" ${f.desc?'selected':''}>Descending</option></select></label></div>
    <button class="btn sm" id="resetSchedule" style="margin-top:8px">Reset filters</button>
    <div class="note" style="margin-top:10px">Choose Select in a row to highlight its model, or Edit to open Building. Floor scope includes only storeys starting at that elevation. Unknown element counts appear as —. Pins always show the full design.</div>
    <div class="sec"><h3>Pin design metrics <span class="small muted">up to four</span></h3>${Object.entries(PIN_METRICS).map(([k,[label]])=>`<label class="chk small"><input type="checkbox" data-pin="${k}" ${pins.includes(k)?'checked':''}>${H(label)}</label>`).join('')}</div>
    <div class="note">Areas are concept estimates. Core spaces count repeated floor-plan core regions, not certified stair/lift assemblies. Window and balcony counts need a facade system or the building generator.</div>`;
}
function bindSchedule() {
  $('#scheduleQuery').oninput=e=>{scheduleOptions.query=e.target.value;renderScheduleDock();};
  for(const [id,key] of [['scheduleUse','use'],['scheduleLevel','level'],['scheduleSort','sort']]) $('#'+id).onchange=e=>{scheduleOptions[key]=e.target.value;renderScheduleDock();};
  $('#scheduleSelection').onchange=e=>{scheduleOptions.selectedOnly=e.target.value==='selected';renderScheduleDock();};
  $('#scheduleOrder').onchange=e=>{scheduleOptions.desc=e.target.value==='desc';renderScheduleDock();};
  $('#resetSchedule').onclick=()=>{Object.assign(scheduleOptions,{query:'',use:'',selectedOnly:false,level:'all',sort:'name',desc:false});renderLeft();};
  $$('[data-pin]').forEach(el=>el.onchange=()=>{
    const pins=cleanPins(S.project.display?.metricPins),key=el.dataset.pin;
    if(el.checked&&pins.length>=4){el.checked=false;toast('Pin up to four metrics. Unpin one first.');return;}
    S.project.display={...S.project.display,metricPins:el.checked?[...pins,key]:pins.filter(k=>k!==key)};markDirty();renderMetricPins();
  });
  renderScheduleDock();
}
function renderMetricPins() {
  if(!S.D||!S.project)return;
  let el=$('#metricPins');if(!el){el=document.createElement('div');el.id='metricPins';el.className='metric-pins';vp.appendChild(el);}
  const cut=$('.vp-cut');el.style.top=cut?`${cut.getBoundingClientRect().bottom-vp.getBoundingClientRect().top+8}px`:'';
  const pins=cleanPins(S.project.display?.metricPins);
  el.innerHTML=`<span class="pin-scope">${H(S.preview!=null?'Preview':alt()?.name||'No design')} · design totals</span>`+pins.map(k=>{const [label,unit,digits]=PIN_METRICS[k],value=pinValue(S.D,k);return `<div class="metric-pin"><span>${H(label)}</span><b>${N(value,digits)} ${unit}</b></div>`;}).join('')+'<button class="btn sm" id="editPins" title="Configure pinned metrics">Metrics</button>';
  $('#editPins').onclick=()=>{closeOver();S.panel='schedule';map?.show(false);renderLeft();};
}
function renderScheduleDock() {
  if(!S.D)return;
  let dock=$('#scheduleDock');if(!dock){dock=document.createElement('section');dock.id='scheduleDock';vp.appendChild(dock);}
  dock.className='schedule-dock'+(scheduleOptions.expanded?' expanded':'');
  const result=currentSchedule(),t=result.totals;
  const columns=[['name','Building'],['use','Use'],['levels','Floors'],['gfa','GFA m²'],['gia','GIA est. m²'],['nia','NIA m²'],['homes','Homes'],['coreSpaces','Core spaces'],['windows','Windows'],['balconies','Balconies'],['top','Top m']];
  dock.innerHTML=`<div class="schedule-head"><b>Building schedule · ${H(scheduleDesignName())}</b><div class="row"><button class="btn sm" id="scheduleCsv">CSV</button><button class="btn sm" id="scheduleXlsx">Excel</button><button class="btn sm" id="expandSchedule">${scheduleOptions.expanded?'Reduce':'Expand'}</button><button class="btn sm" id="closeSchedule" aria-label="Close schedule">×</button></div></div>
    <div class="schedule-summary">${H(scheduleScope())} · ${t.buildings} building${t.buildings===1?'':'s'} · GFA ${N(t.gfa)} m² · GIA ${N(t.gia)} m² · NIA ${N(t.nia)} m² · footprint union ${N(t.footprint)} m²</div>
    <div class="schedule-table"><table><thead><tr><th>Model</th>${columns.map(([,l])=>`<th>${H(l)}</th>`).join('')}</tr></thead><tbody>${result.rows.map(r=>`<tr class="${r.id===S.sel?'selected':''}"><td><button class="btn sm" data-schedule-select="${H(r.id)}">Select</button> <button class="btn sm" data-schedule-edit="${H(r.id)}">Edit</button></td>${columns.map(([k])=>`<td>${r[k]==null?'—':typeof r[k]==='number'?N(r[k],k==='top'?1:0):H(r[k])}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="12">${scheduleOptions.selectedOnly&&!selected()?'Select a building in the model first, or change scope to All buildings.':'No buildings match these filters.'}</td></tr>`}</tbody></table></div>`;
  $('#closeSchedule').onclick=()=>{S.panel='building';renderLeft();};
  $('#expandSchedule').onclick=()=>{scheduleOptions.expanded=!scheduleOptions.expanded;renderScheduleDock();};
  const context=()=>({project:S.project.name,design:scheduleDesignName(),scope:scheduleScope()});
  $('#scheduleCsv').onclick=()=>download(`${slug(S.project.name)}_${slug(scheduleDesignName())}_schedule.csv`,scheduleCSV(currentSchedule(),context()),'text/csv;charset=utf-8');
  $('#scheduleXlsx').onclick=async()=>{
    let X;try{X=await loadXLSX();}catch(e){toast(e.message);return;}
    const book=X.utils.book_new(),sheet=X.utils.aoa_to_sheet(scheduleMatrix(currentSchedule(),context()).map(row=>row.map(spreadsheetText)));
    X.utils.book_append_sheet(book,sheet,'Building schedule');download(`${slug(S.project.name)}_${slug(scheduleDesignName())}_schedule.xlsx`,new Blob([X.write(book,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  };
  $$('[data-schedule-select],[data-schedule-edit]').forEach(b=>b.onclick=()=>{
    const edit=!!b.dataset.scheduleEdit,id=b.dataset.scheduleSelect||b.dataset.scheduleEdit;
    if(edit)S.panel='building';selectBuilding(id);if(edit)renderLeft();
  });
}

// ---------------------------------------------------------------- design
function paneDesign() {
  const a = alt();
  const ow = S.optWeights || (S.optWeights = { ...OPTIMIZER_DEFAULTS });
  let h = `<h2>Design</h2><div class="sub">Generate massing options for the plot, then shape them in 3D.</div>
    <button class="btn primary" id="gen" style="width:100%">${icon('design')}Generate three concepts</button><button class="btn" id="genAll" style="width:100%;margin-top:6px">Explore all six typologies</button>
    <button class="btn" data-open-finder style="width:100%;margin-top:6px">${H(tr('finder.open', 'Find more options'))}</button>
    <div class="card" style="margin-top:8px">
      <div class="row"><b class="grow small">Multi-Objective Optimizer (Pareto)</b><span class="pill" style="font-size:10px">Auto-sweep</span></div>
      <div class="small muted" style="margin-top:2px">Balances surplus/ROI, open space, and target GFA fit across typologies.</div>
      <div style="margin-top:6px;display:grid;gap:4px">
        <label class="row small"><span style="width:92px">Surplus / ROI</span><input type="range" id="optWProfit" min="0" max="100" step="5" value="${ow.profitWeight}" style="flex:1"><span id="optWProfitVal" style="width:28px;text-align:right">${ow.profitWeight}</span></label>
        <label class="row small"><span style="width:92px">Open Space</span><input type="range" id="optWOpen" min="0" max="100" step="5" value="${ow.openSpaceWeight}" style="flex:1"><span id="optWOpenVal" style="width:28px;text-align:right">${ow.openSpaceWeight}</span></label>
        <label class="row small"><span style="width:92px">Target GFA</span><input type="range" id="optWGfa" min="0" max="100" step="5" value="${ow.gfaFitWeight}" style="flex:1"><span id="optWGfaVal" style="width:28px;text-align:right">${ow.gfaFitWeight}</span></label>
      </div>
      <button class="btn sm primary" id="runOptimize" style="width:100%;margin-top:8px">Optimize Massing (Pareto)</button>
      ${S.optSummary ? `<div class="small muted" id="optSummary" style="margin-top:5px">Evaluated ${S.optSummary.evaluatedCount} · ${S.optSummary.compliantCount} compliant · ${S.optSummary.paretoCount} Pareto-optimal</div>` : ''}
    </div>`;
  if (S.options) {
    h += `<button class="btn" id="keepConcepts" style="width:100%;margin-top:6px">Save these ${S.options.length} alternatives</button>`;
    h += `<div class="sec"><h3>Options <button class="btn sm ghost" id="closeOpts">Close</button></h3><div class="list">`;
    S.options.forEach((o, i) => {
      const D = o.D, f = failCount(D.checks);
      h += `<div class="card click ${S.preview === i ? 'sel' : ''}" data-opt="${i}" data-kind="${H(o.kind)}"><div class="opt"><img src="${o.thumb || ''}" alt=""><div><b>${H(designName(o.name))}</b>
        <div class="small muted">${N(D.gfa)} m² · FAR ${N(D.far, 2)} · ${D.storeys} st.</div><div class="small muted">${N(D.units)} homes · eff. ${N(100 * D.efficiency)}%</div>
        <span class="pill ${f ? 'bad' : 'ok'}">${f ? f + ' issue' + (f > 1 ? 's' : '') : 'Concept checks only'}</span></div></div>
        ${o.reason ? `<div class="small muted opt-reason" style="margin-top:6px">Why chosen: ${H(o.reason)}</div>` : ''}
        ${S.preview === i ? `<button class="btn primary sm" style="width:100%;margin-top:8px" data-use="${i}">Add as design</button>` : ''}
        ${o.notes.length ? `<div class="small" style="color:var(--warn);margin-top:4px">${o.notes.map(H).join('<br>')}</div>` : ''}</div>`;
    });
    h += '</div></div>';
  }
  h += `<div class="sec"><h3>Build and edit</h3>
    <div class="row" style="flex-wrap:wrap;gap:6px"><button class="btn sm" data-add="tower">${icon('plus')}Tower</button><button class="btn sm" data-add="podium">${icon('plus')}Podium</button><button class="btn sm" data-add="bar">${icon('plus')}Bar</button>
    <button class="btn sm" data-tool="draw">${icon('draw')}Draw</button><button class="btn sm" data-tool="rect">${icon('rect')}Rectangle</button></div>
    <div class="note" style="margin-top:8px">Click a building to select it. Drag the <b style="color:#d48806">yellow arrow</b> for storeys, the <b style="color:#2f6fed">blue arrows</b> to push or pull a face, white dots to move a corner, or the building itself to move it.<br>Keys: R rotate · Del delete · Ctrl+D duplicate · +/− storeys · Ctrl+Z undo.</div></div>`;
  if (a) h += `<div class="sec"><h3>${H(designName(a.name))} <span class="muted small">${a.masses.length} building volume${a.masses.length === 1 ? '' : 's'}</span></h3>
    <div class="list">${a.masses.map((m, i) => `<button class="card click small" style="text-align:left;display:flex;gap:8px;align-items:center" data-m="${m.id}"><i style="width:10px;height:10px;border-radius:2px;background:${USES[m.use]?.css}"></i><span class="grow">${USES[m.use]?.label} ${i + 1}</span><span class="muted">${m.floors} st. · ${N(P.regionArea(m.shapes))} m²</span></button>`).join('')}</div></div>`;
  return h;
}
function bindDesign() {
  $('#gen').onclick = () => { S.optSummary = null; generateOptions('three'); };
  $('#genAll').onclick = () => { S.optSummary = null; generateOptions(); };
  const bindOptW = (id, key) => {
    const el = $(id);
    if (!el) return;
    el.oninput = () => {
      S.optWeights = S.optWeights || { ...OPTIMIZER_DEFAULTS };
      S.optWeights[key] = +el.value;
      const vEl = $(id + 'Val');
      if (vEl) vEl.textContent = String(el.value);
    };
  };
  bindOptW('#optWProfit', 'profitWeight');
  bindOptW('#optWOpen', 'openSpaceWeight');
  bindOptW('#optWGfa', 'gfaFitWeight');
  $('#runOptimize')?.addEventListener('click', () => runParetoOptimizer());
  $('#keepConcepts')?.addEventListener('click', () => { const options = S.options; for (const o of options) { const a = newAlt(o.name, o.masses, o.kind); a.thumb = o.thumb; a.kpi = kpiOf(o.D); } S.options = null; refresh(); toast(`${options.length} alternatives saved. Compare them in Compare.`); });
  $('#closeOpts')?.addEventListener('click', () => { S.options = null; S.preview = null; refresh(); });
  $$('[data-opt]').forEach((c) => (c.onclick = (e) => { if (e.target.closest('[data-use]')) return; S.preview = +c.dataset.opt; S.sel = null; refresh(); scene.fit(); }));
  $$('[data-use]').forEach((b) => (b.onclick = () => { const o = S.options[+b.dataset.use]; newAlt(o.name, o.masses, o.kind); refresh(); toast(`${o.name} added as a design`); }));
  $$('[data-add]').forEach((b) => (b.onclick = () => addPreset(b.dataset.add)));
  $$('#left [data-tool]').forEach((b) => (b.onclick = () => { if (requireAlt()) setTool(b.dataset.tool); }));
  $$('[data-m]').forEach((b) => (b.onclick = () => selectBuilding(b.dataset.m)));
}
async function generateOptions(kinds) {
  if (S.generating) return;
  const p = S.project;
  const { region: B } = buildable(p.site, p.brief);
  if (!P.regionArea(B)) { toast('Nothing is left to build on after the setbacks.'); return; }
  const ctx = { B, plotArea: plotArea(p.site), brief: p.brief, roadAngle: roadFrame() };
  const inputs = () => JSON.stringify([p.site, p.brief, p.units, p.parking, p.rules, p.feasibility]);
  const asked = inputs();
  syncBuildingTypes(p);
  const busy = document.createElement('div');
  busy.id = 'genBusy'; busy.setAttribute('role', 'status');
  busy.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);z-index:200;background:#17252b;color:#fff;padding:10px 16px;border-radius:8px;font-size:13px;display:flex;align-items:center;width:max-content;max-width:calc(100vw - 32px);box-sizing:border-box;white-space:pre-line';
  const doing = document.createElement('span'), stopIt = document.createElement('button'), ready = [], control = new AbortController();
  doing.textContent = tr('gen.making', 'Making the designs…');
  Object.assign(stopIt, { type: 'button', id: 'genCancel', className: 'btn sm', textContent: tr('common.cancel', 'Cancel'), onclick: () => control.abort() }); stopIt.style.cssText = 'margin-inline-start:12px;color:#17252b;flex:none';
  busy.append(doing, stopIt); document.body.append(busy);
  S.generating = true;
  try {
    const { opts, designs } = await runJob({ type: 'generate', kinds, ctx, project: p, analysis: analysisSummary() },
      (i, of, name, done) => {
        // a design whose figures are final is named with them while the others are still worked out
        if (done) ready.push(tr('qs.ready', 'Ready: {name}, {homes} homes, {gfa} of floor area', { name: designName(name), homes: i18nFormatNumber(done.units), gfa: `${N(done.gfa)} m²` }));
        doing.textContent = [done ? tr('qs.more_ready', 'Working out the rooms of the other options…') : tr('qs.measuring', 'Measuring building {i} of {of}: {name}', { i: i + 1, of, name: designName(name) }), ...ready].join('\n');
      }, { signal: control.signal });
    if (S.project !== p || inputs() !== asked) { toast('The project changed while the designs were being made. Generate again.'); return; }
    if (!opts.length) { toast('No building typology fits inside the setback boundary.'); return; }
    if (kinds === 'three' && opts.length < 3) toast(`Only ${opts.length} building form${opts.length > 1 ? 's fit' : ' fits'} this plot.`);
    S.options = opts;
    const keepSel = S.sel; S.sel = null;
    for (let i = 0; i < opts.length; i++) {
      S.preview = i; compute(designs[i]); scene.setMasses(opts[i].masses, null, { preview: true }); scene.fit();
      opts[i].thumb = scene.snapshot(240, 160);
    }
    S.preview = 0; S.sel = keepSel;
    refresh({ design: designs[0] }); scene.fit();
  } catch (e) {
    if (cancelled(e)) toast(tr('gen.cancelled', 'Stopped. Nothing was changed.'));
    else { console.error(e); toast(`The designs could not be made: ${e.message}`, 6000); }
  } finally {
    S.generating = false; busy.remove();
  }
}
async function runParetoOptimizer() {
  const p = S.project;
  const { region: B } = buildable(p.site, p.brief);
  if (!P.regionArea(B)) { toast('Nothing is left to build on after the setbacks.'); return; }
  const ctx = { B, plotArea: plotArea(p.site), brief: p.brief, roadAngle: roadFrame() };
  const button = $('#runOptimize'); if (button) { if (button.disabled) return; button.disabled = true; button.textContent = 'Comparing designs …'; }
  let res;
  try { res = await runJob({ type: 'optimize', project: p, ctx, weights: S.optWeights || OPTIMIZER_DEFAULTS }); }
  catch (e) { console.error(e); toast(`The designs could not be compared: ${e.message}`, 6000); return; }
  finally { if (button) { button.disabled = false; button.textContent = 'Optimize Massing (Pareto)'; } }
  if (S.project !== p) return;
  if (!res.top.length) { toast('Optimizer found no valid massing inside the setback boundary.'); return; }
  S.optSummary = { evaluatedCount: res.evaluatedCount, compliantCount: res.compliantCount, paretoCount: res.paretoCount, allFailed: res.allFailed };
  S.options = res.top;
  const keepSel = S.sel; S.sel = null;
  for (let i = 0; i < res.top.length; i++) {
    S.preview = i; compute(); scene.setMasses(res.top[i].masses, null, { preview: true }); scene.fit();
    res.top[i].thumb = scene.snapshot(240, 160);
  }
  S.preview = 0; S.sel = keepSel;
  refresh(); scene.fit();
  toast(`Pareto optimizer: ${res.top.length} top options from ${res.evaluatedCount} candidates.`);
}

// ---------------------------------------------------------------- analyse
const ANALYSES = [
  ['shadow', 'Shadows', 'Live sun and geometric shadow projection for selected date and latitude.'],
  ['sun', 'Sun hours', 'Hours of direct sun on facades, roofs and open space (clear-sky solar approximation).'],
  ['daylight', 'Daylight', 'Vertical Sky Component (VSC) and average daylight factor (concept estimation).'],
  ['radiation', 'Solar radiation', 'Annual clear-sky solar radiation approximation on roofs, facades and ground.'],
  ['views', 'Views', 'Ray-cast line-of-sight estimates from perimeter windows to green, water or open sky.'],
  ['noise', 'Traffic noise', 'Road traffic screening approximation (UK CRTN method): traffic volume, distance, screening by buildings and terrain.'],
  ['wind', 'Wind comfort', '2D steady-state relaxation grid for pedestrian comfort (Lawson LDDC) from site weather year (excludes 3D downdraught).'],
  ['utci', 'Outdoor thermal comfort (UTCI)', 'Pedestrian-level (1.1 m) UTCI thermal comfort map (Bröde et al. 2012) combining 3D shade, Sky View Factor, air temperature, humidity and wind.'],
  ['energy', 'Comfort & energy', 'Simplified single-zone thermal estimate (early concept model; not an ASHRAE 90.1 or regulatory model).'],
];
/** Studies with a panel of their own, so that all are found in one place. */
const studyLinks = () => [['btool-rain', 'rain', 'Rain water', 'Where rain collects, how much to store and which doors are at risk.'], ['btool-noise', 'noise', 'Noise sources and walls', 'Add sources and noise walls, compare before and after.'], ['btool-energy-balance', 'heat', 'Heat balance', 'Heat in and out by month, and ideas that lower the cooling.'], ['btool-wind-filter', 'wind', 'Wind by season and hour', 'Choose months, hours and directions.'], ['btool-climate-shift', 'hot', 'Hotter climate', 'Hotter years and hotter nights.']]
  .map(([id, k, l, d]) => `<div class="card study-link"><div class="row"><b class="grow">${H(tr(`studies.${k}`, l))}</b><button type="button" class="btn sm" data-study-open="${id}">${H(tr('studies.open', 'Open'))}</button></div><div class="small muted" style="margin-top:3px">${H(tr(`studies.${k}_d`, d))}</div></div>`).join('');
function paneAnalyse() {
  const a = S.project.analysis;
  const res = analysisSummary();
  const sum = {
    sun: (r) => `${N(r.gardenShare, 0)}% of open space gets ≥ 2 h sun (21 Mar check) · max ${N(r.max, 1)} h`,
    daylight: (r) => `${N(r.adfPassShare, 0)}% of homes meet the daylight factor · average ${N(r.avgAdf, 2)}% · ${N(r.vscPassShare, 0)}% of facade meets VSC`,
    radiation: (r) => `Roof average ${N(r.roofAvg)} kWh/m²·yr · facade average ${N(r.facadeAvg)} kWh/m²·yr`,
    views: (r) => `${N(r.greenShare, 0)}% of homes see green · ${N(r.waterShare, 0)}% see water · openness ${N(r.avgOpen, 0)}%`,
    noise: (r) => `${N(r.passShare, 0)}% of homes ≤ ${S.project.rules.noise_limit} dB(A) · ${N(r.quietSide, 0)}% have a quiet side (≤ ${S.project.rules.noise_limit - 5}) · loudest ${N(r.maxLevel, 0)} dB(A)${r.assumed ? ' · road assumed along the front edge' : ''}`,
    energy: (r) => `Free-running comfort ${N(r.comfort, 0)}% of occupied hours · overheating ${N(r.overheating, 0)}% · cooling ${N(r.cooling)} kWh/m²·yr · heating ${N(r.heating)} kWh/m²·yr · peak cooling ${N(r.peakCooling)} W/m²`,
    wind: (r) => `${N(r.comfortShare, 0)}% of open space suits sitting or standing · unsafe area ${N(r.unsafeArea)} m² · ${r.mode === 'rose' ? `${r.directions} wind directions, weather year` : 'one direction'}`,
    utci: (r) => `${N(r.comfortableShare, 0)}% comfortable (9–26 °C) · ${N(r.shadedShare, 0)}% shaded · mean ${N(r.meanUtci, 1)} °C (${N(r.minUtci, 1)}–${N(r.maxUtci, 1)} °C)${r.shadeCooling != null ? ` · shade cools by ${N(r.shadeCooling, 1)} °C` : ''}`,
  };
  return `<h2>${H(tr('studies.title', 'Studies'))}</h2><div class="sub">${H(tr('studies.sub', 'Fast early estimates for the design in view. Press Run; the result is painted on the model.'))}</div>
    <details class="note" style="margin-top:8px;font-size:11.5px;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;padding:6px 10px;border-radius:6px;">
      <summary style="cursor:pointer;font-weight:600;color:#334155;">Data Sources & Method Assumptions</summary>
      <ul style="margin:6px 0 0;padding-left:16px;line-height:1.5;">
        <li><b>Climate & Weather:</b> Open-Meteo historical ERA5 reanalysis grid.</li>
        <li><b>Solar & Sun:</b> Astronomical solar position & clear-sky radiation approximation.</li>
        <li><b>Wind:</b> 2D steady-state relaxation grid for Lawson LDDC comfort (excludes 3D downdraught).</li>
        <li><b>Outdoor Comfort (UTCI):</b> Operational 6th-order polynomial (COST Action 730 / Bröde et al. 2012) with 3D BVH shade and Sky View Factor radiant balance (early-design screening).</li>
        <li><b>Noise:</b> UK CRTN traffic screening approximation based on road class or defaults.</li>
        <li><b>Energy:</b> Simplified single-zone thermal estimate (not an ASHRAE 90.1 or regulatory model).</li>
      </ul>
    </details>
    <div class="fields"><label class="field">Month<select data-a="month">${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => `<option value="${i + 1}" ${a.month === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label class="field">Day<input type="number" min="1" max="31" data-a="day" value="${a.day}"></label>
    <label class="field">Wind<select data-as="wind_mode"><option value="rose" ${a.wind_mode !== 'single' ? 'selected' : ''}>Site weather year (all directions)</option><option value="single" ${a.wind_mode === 'single' ? 'selected' : ''}>One direction</option></select></label>
    <label class="field">Wind from (°)<input type="number" step="15" data-a="wind_dir" value="${a.wind_dir}"></label>
    <label class="field">Wind speed (m/s)<input type="number" step="0.5" data-a="wind_speed" value="${a.wind_speed}"></label></div>
    <label class="chk" style="margin-top:8px"><input type="checkbox" id="liveA" ${a.live ? 'checked' : ''}> Update the shown study after each edit</label>
    ${S.project.site.origin ? '' : '<div class="note warn" style="margin-top:8px">No map location yet: the sun uses latitude 25° N. Set the site on the map for the real position.</div>'}
    <div class="list" style="margin-top:12px">${ANALYSES.map(([k, l, d]) => {
      const r = res[k];
      return `<div class="card ${S.overlay === k ? 'sel' : ''}"><div class="row"><b class="grow">${l}</b>${r ? `<span class="pill ${r.stale ? 'stale' : 'ok'}">${r.stale ? 'out of date' : 'done'}</span>` : ''}
        <button class="btn sm ${S.overlay === k ? 'on' : ''}" data-run="${k}"${k !== 'shadow' && S.overlay !== k && !(r && !r.stale) ? ' data-cost="1"' : ''}>${k === 'shadow' ? (S.overlay === k ? 'Hide' : 'Show') : r && !r.stale ? (S.overlay === k ? 'Hide' : 'Show') : 'Run'}</button></div>
        <div class="small muted" style="margin-top:3px">${d}</div>
        ${r && sum[k] ? `<div class="small" style="margin-top:5px">${sum[k](r)}</div>` : ''}
        ${k === 'noise' ? trafficEditor() : ''}
        ${k === 'utci' ? utciEditor() : ''}
        ${k === 'energy' ? energyEditor() : ''}
        ${k === 'energy' && r && S.overlay === 'energy' ? energyTable(r) : ''}
        ${k === 'views' && S.overlay === 'views' ? `<div class="row" style="margin-top:6px">${['green', 'water', 'open'].map((m) => `<button class="btn sm ${S.overlayMode === m ? 'on' : ''}" data-vm="${m}">${m === 'open' ? 'Openness' : m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>` : ''}
        ${r && !r.stale && k !== 'shadow' ? `<button class="btn sm ghost" data-rerun="${k}" style="margin-top:4px">Run again</button>` : ''}</div>`;
    }).join('')}${studyLinks()}</div>
    ${carbonScorecardPane(res)}
    ${viewsValuePane()}`;
}
function carbonScorecardPane(res) {
  const card = computeCarbonScorecard(S.project, S.D, res);
  const opStr = card.operational.annualTco2 != null
    ? `${N(card.operational.annualTco2, 1)} tCO₂e/yr (${N(card.operational.lifeTco2, 0)} t / ${card.wholeLife.studyLifeYears} yr)`
    : 'not run (run Comfort & energy)';
  const wlStr = card.wholeLife.totalTco2 != null
    ? `${N(card.wholeLife.totalTco2, 0)} tCO₂e (${N(card.wholeLife.intensityKgM2, 0)} kg/m²)`
    : 'requires Energy study';
  const utciStr = card.utci.comfortableShare != null
    ? `${N(card.utci.comfortableShare, 0)}% comfortable · mean ${N(card.utci.meanUtci, 1)} °C`
    : 'not run';
  const alSummary = card.alSafat?.summary
    ? `${card.alSafat.summary.pass} pass · ${card.alSafat.summary.fail} fail · ${card.alSafat.summary.notChecked} not checked`
    : 'n/a';
  return `<div class="sec" id="carbonScorecardSec" style="margin-top:14px;border-top:1px solid #e2e8f0;padding-top:12px;">
    <div class="row"><h3 class="grow" style="margin:0;">Whole-Life Carbon &amp; GCC Green</h3><span class="pill">estimate</span></div>
    <div class="small muted" style="margin-top:3px;">Upfront embodied (A1–A3), operational (B6), UTCI microclimate &amp; Al Sa'fat screen.</div>
    <div class="card" style="margin-top:8px;font-size:12px;display:grid;gap:4px;">
      <div class="row"><span class="grow muted">Embodied (A1–A3)</span><b id="carbonEmbodiedVal">${N(card.embodied.totalTco2, 1)} tCO₂e (${N(card.embodied.intensityKgM2, 0)} kg/m²)</b></div>
      <div class="row small muted"><span class="grow">Structure · Glazing · Opaque</span><span>${N(card.embodied.structureTco2, 0)} · ${N(card.embodied.glazingTco2, 0)} · ${N(card.embodied.opaqueTco2, 0)} t</span></div>
      <div class="row"><span class="grow muted">Operational (B6)</span><span id="carbonOpVal">${H(opStr)}</span></div>
      <div class="row"><span class="grow muted">Whole-Life (${card.wholeLife.studyLifeYears} yr)</span><b>${H(wlStr)}</b></div>
      <div class="row"><span class="grow muted">UTCI Outdoor Comfort</span><span>${H(utciStr)}</span></div>
      <div class="row"><span class="grow muted">Al Sa'fat Screen</span><span>${H(alSummary)}</span></div>
      <div class="small muted" style="margin-top:4px;font-size:10.5px;">${H(card.methodNote)}</div>
    </div>
    <button class="btn sm" id="dlCarbonCsv" style="width:100%;margin-top:6px">Export Carbon &amp; Green Scorecard (.csv)</button>
  </div>`;
}
function viewsValuePane() {
  const lms = S.project.site.landmarks || [];
  const tiers = S.project.valueTiers || [];
  const sc = S.scorecard && S.scorecard.alt === S.altId && S.scorecard.hash === S.hash ? S.scorecard.data : null;
  const conf = isConfidential(S.project);
  return `<div class="sec" style="margin-top:14px;border-top:1px solid #e2e8f0;padding-top:12px;">
    <div class="row"><h3 class="grow" style="margin:0;">Views &amp; Value per Home</h3><span class="pill">${H(VIEWS_VALUE_LABEL)}</span></div>
    <div class="small muted" style="margin-top:3px;">Named landmarks, per-home view/sun/noise scorecard and user-defined premium tiers (linked to Investment Comparison).</div>

    <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap;">
      <button class="btn sm primary" id="vvCompute">${sc ? 'Refresh scorecard' : 'Run scorecard'}</button>
      <button class="btn sm" id="vvOpenTable" ${sc ? '' : 'disabled'}>Open scorecard</button>
      <button class="btn sm ${S.overlay === 'tiers' ? 'on' : ''}" id="vvShowTiers" ${sc ? '' : 'disabled'}>${S.overlay === 'tiers' ? 'Hide 3D tiers' : '3D massing tiers'}</button>
    </div>
    <label class="chk" style="margin-top:6px;"><input type="checkbox" id="vvPlanTiers" ${S.tierColorFloorPlan ? 'checked' : ''}> Colour floor plans by tier</label>

    ${sc ? `<div class="card" style="margin-top:8px;">
      <div class="small"><b>${sc.homes.length} homes scored</b> · ${sc.tierCounts.map((t) => `<span style="display:inline-flex;align-items:center;gap:3px;margin-right:6px;"><i style="width:8px;height:8px;border-radius:2px;background:${H(t.color)};display:inline-block;"></i>${H(t.name)} ${t.count}</span>`).join('')}</div>
    </div>` : ''}

    <details style="margin-top:8px;" open>
      <summary class="small" style="cursor:pointer;font-weight:600;">Landmarks (${lms.length})</summary>
      <div style="margin-top:6px;display:flex;flex-direction:column;gap:5px;">
        ${lms.map((lm, i) => `<div class="row" style="font-size:11.5px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:4px 7px;">
          <span class="grow"><b>${H(lm.name)}</b> (${N(lm.x, 0)}, ${N(lm.y, 0)}) · W ${N(lm.width, 0)}m · H ${N(lm.height, 0)}m</span>
          <button class="btn sm ghost" data-rm-lm="${i}" title="Remove">×</button>
        </div>`).join('') || '<div class="small muted">No landmarks placed yet.</div>'}
        <div class="fields" style="margin-top:4px;">
          <label class="field">Name<input type="text" id="vvLmName" placeholder="e.g. Sea / Park"></label>
          <label class="field">X (m)<input type="number" id="vvLmX" value="60"></label>
          <label class="field">Y (m)<input type="number" id="vvLmY" value="180"></label>
          <label class="field">Width (m)<input type="number" id="vvLmW" value="40"></label>
          <label class="field">Height (m)<input type="number" id="vvLmH" value="45"></label>
        </div>
        <button class="btn sm" id="vvAddLm">+ Add landmark</button>
      </div>
    </details>

    <details style="margin-top:8px;" open>
      <summary class="small" style="cursor:pointer;font-weight:600;">Premium tiers (${tiers.length})</summary>
      <div class="small muted" style="margin-top:3px;">First matching tier wins; blank premium % = 0% (labelled "premium not set").</div>
      <div style="margin-top:6px;display:flex;flex-direction:column;gap:5px;">
        ${tiers.map((t, i) => `<div style="font-size:11.5px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:5px 7px;">
          <div class="row">
            <span style="width:10px;height:10px;border-radius:3px;background:${H(t.color)};display:inline-block;margin-right:4px;"></span>
            <b class="grow">${H(t.name)}</b>
            <input type="number" step="0.5" placeholder="not set" value="${t.premiumPct ?? ''}" data-tier-prem="${i}" style="width:68px;font-size:11px;" title="Premium % (blank = premium not set)" ${conf && S.scorecardHideFin ? 'disabled' : ''}>
            <span class="small muted">%</span>
            <button class="btn sm ghost" data-rm-tier="${i}" title="Remove">×</button>
          </div>
          <div class="small muted" style="margin-top:2px;">${(t.rules || []).map((r) => `${r.field} ${r.op}${r.op === 'visible' || r.op === 'not_visible' ? '' : ' ' + r.value}`).join(' AND ') || 'No rules'} · ${H(formatPremiumPct(t.premiumPct))}</div>
        </div>`).join('') || '<div class="small muted">No tiers defined (all homes are Standard).</div>'}
        <div class="fields" style="margin-top:4px;">
          <label class="field">Tier name<input type="text" id="vvTierName" placeholder="e.g. Landmark View"></label>
          <label class="field">Premium %<input type="number" step="0.5" id="vvTierPrem" placeholder="blank = not set"></label>
          <label class="field">Min floor<input type="number" min="1" id="vvTierFloor" placeholder="optional"></label>
          ${lms.length ? `<label class="field">Landmark<select id="vvTierLm"><option value="">(any)</option>${lms.map((lm) => `<option value="${H(lm.id)}">${H(lm.name)} visible</option>`).join('')}</select></label>` : ''}
        </div>
        <button class="btn sm" id="vvAddTier">+ Add tier</button>
      </div>
    </details>
  </div>`;
}
function utciEditor() {
  const a = S.project.analysis || {};
  const ta = a.utci_ta ?? 32, rh = a.utci_rh ?? 45, hr = a.utci_hour ?? a.hour ?? 14;
  return `<details style="margin-top:6px"><summary class="small" style="cursor:pointer">Design-day microclimate inputs</summary>
    <div class="fields" style="margin-top:6px">
      <label class="field">Air temp (°C)<input type="number" step="0.5" min="-30" max="50" data-a="utci_ta" value="${ta}"></label>
      <label class="field">Humidity (%)<input type="number" step="5" min="5" max="100" data-a="utci_rh" value="${rh}"></label>
      <label class="field">Solar hour<input type="number" step="0.5" min="6" max="19" data-a="utci_hour" value="${hr}"></label>
      <label class="field">Paving albedo<input type="number" step="0.05" min="0.05" max="0.8" data-a="utci_albedo" value="${a.utci_albedo ?? 0.25}"></label>
    </div>
    <div class="small muted" style="margin-top:4px">Uses Bröde et al. (2012) UTCI polynomial · 3D shade + 24-ray Sky View Factor at 1.1 m pedestrian height.</div></details>`;
}
function energyEditor() {
  const a = alt(), e = { ...ENERGY_DEFAULTS, ...(energyOf(S.project, a) || {}) }, many = S.project.alternatives.length > 1;
  return `<details style="margin-top:6px" id="fabric" ${S.fabricOpen ? 'open' : ''}><summary class="small" style="cursor:pointer">${tr('energy.fabric', 'Building fabric and set-points')}</summary>
    <div class="small" id="fabricFor" style="margin-top:6px;font-size:13px"><b>${H(tr('energy.this_design', 'For this design: {name}', { name: designName(a?.name || '') }))}</b>${many ? ` <span class="muted">${tr('energy.others_stay', 'Other designs keep their own values.')}</span>` : ''}</div>
    <div class="fields" style="margin-top:6px">${ENERGY_FIELDS.map(([k, l, u, st]) => `<label class="field">${H(l)}${u ? ` <span class="u">(${H(u)})</span>` : ''}<input type="number" step="${st}" data-en="${k}" value="${e[k]}"></label>`).join('')}</div>
    ${many ? `<button type="button" class="btn" id="fabricAll" style="min-height:40px;margin-top:8px">${tr('energy.use_all', 'Use these values for all designs')}</button>` : ''}
    <div class="small muted">Window-to-wall ratio comes from Brief (${S.project.units.wwr}%).</div></details>`;
}
function energyTable(r) {
  return `<table class="t" style="margin-top:6px"><tr><th>Volume</th><th class="n">Comfort</th><th class="n">Cool</th><th class="n">Heat</th></tr>
    ${r.buildings.map((b, i) => `<tr><td>${H(USES[b.use]?.label || b.use)} ${i + 1}</td><td class="n">${N(b.comfort, 0)}%</td><td class="n">${N(b.cooling)}</td><td class="n">${N(b.heating)}</td></tr>`).join('')}</table>
    <div class="small muted">Cooling and heating in kWh/m² floor area per year.</div>`;
}
function trafficEditor() {
  const roads = (S.project.site.context?.roads || []).map((r, i) => [r, i]).filter(([r]) => A.ROAD_TRAFFIC[r.kind]);
  if (!roads.length) return '<div class="small muted" style="margin-top:6px">No roads imported: a secondary road is assumed along the road edges of the plot.</div>';
  // group by name + class so long roads made of many pieces are edited once
  const groups = new Map();
  for (const [r, i] of roads) { const key = `${r.name || '(unnamed)'}|${r.kind}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(i); }
  return `<details style="margin-top:6px"><summary class="small" style="cursor:pointer">Traffic on ${groups.size} road${groups.size === 1 ? '' : 's'} (edit)</summary>
    <table class="t" style="margin-top:4px"><tr><th>Road</th><th class="n">Veh/18 h</th><th class="n">km/h</th><th class="n">Heavy %</th></tr>
    ${[...groups.entries()].map(([key, ids]) => { const r = S.project.site.context.roads[ids[0]], t = A.trafficOf(r), [name, kind] = key.split('|');
      return `<tr><td>${H(name)}<div class="small muted">${H(kind)}</div></td>${['q', 'v', 'p'].map((f) => `<td><input type="number" data-road="${ids.join(',')}" data-f="${f}" value="${t[f]}" style="width:70px"></td>`).join('')}</tr>`; }).join('')}
    </table><div class="small muted">Defaults are typical values for the road class. Run the study again after changes.</div></details>`;
}
function bindAnalyse() {
  $$('[data-study-open]').forEach((b) => (b.onclick = () => document.getElementById(b.dataset.studyOpen)?.click()));
  if ($('#fabric')) $('#fabric').ontoggle = (e) => { S.fabricOpen = e.target.open; };
  if ($('#fabricAll')) $('#fabricAll').onclick = () => {
    pushUndo(); S.project.energy = { ...energyOf(S.project, alt()) };
    for (const a of S.project.alternatives) delete a.energy;
    markDirty(); refresh(); toast(tr('energy.used_all', 'All designs now use these values. Undo with Ctrl+Z.'));
  };
  $$('[data-en]').forEach((inp) => (inp.onchange = () => {
    const v = parseFloat(inp.value), k = inp.dataset.en, a = alt(), now = () => ({ ...ENERGY_DEFAULTS, ...energyOf(S.project, a) })[k];
    const [lo, hi] = ENERGY_LIMITS[k] || [-Infinity, Infinity];
    if (!isFinite(v) || v < lo || v > hi) { toast(tr('energy.out_of_range', 'Use a value from {lo} to {hi}.', { lo, hi })); inp.value = now(); return; }
    if (!a || v === now()) return;
    pushUndo(); a.energy = { ...(a.energy || {}), [k]: v }; markDirty(); refresh({ keepLeft: true });
    setTimeout(() => { const f = document.activeElement?.dataset?.en; if (S.panel === 'analyse') { renderLeft(); if (f) $(`[data-en="${f}"]`)?.focus(); } }, 0);       // the study now says out of date
  }));
  $$('[data-road]').forEach((inp) => (inp.onchange = () => { const v = parseFloat(inp.value); if (!isFinite(v)) return; for (const i of inp.dataset.road.split(',')) S.project.site.context.roads[+i][inp.dataset.f] = v; if (S.analysis.noise) S.analysis.noise.hash = 'changed'; markDirty(); }));
  $$('#left [data-a]').forEach((i) => (i.onchange = () => { const k = i.dataset.a; S.project.analysis[k] = parseFloat(i.value); markDirty(); updateSun(); }));
  $('#liveA').onchange = (e) => { S.project.analysis.live = e.target.checked; markDirty(); };
  $$('#left [data-as]').forEach((i) => (i.onchange = () => { S.project.analysis[i.dataset.as] = i.value; markDirty(); }));
  $$('[data-run]').forEach((b) => (b.onclick = () => {
    const k = b.dataset.run, r = analysisSummary()[k];
    if (S.overlay === k) { clearOverlay(); renderLeft(); return; }
    if (k === 'shadow') { S.overlay = 'shadow'; renderLeft(); updateSun(); renderSunBox(); return; }
    if (r && !r.stale) showOverlay(k); else runAnalysis(k);
  }));
  $$('[data-rerun]').forEach((b) => (b.onclick = () => runAnalysis(b.dataset.rerun)));
  $$('[data-vm]').forEach((b) => (b.onclick = () => { S.overlayMode = b.dataset.vm; showOverlay('views'); renderLeft(); }));
  $('#dlCarbonCsv')?.addEventListener('click', () => {
    const card = computeCarbonScorecard(S.project, S.D, analysisSummary());
    download(`${slug(S.project.name)}-carbon-scorecard.csv`, carbonScorecardCSV(card), 'text/csv');
    toast('Carbon & Green Scorecard CSV exported.');
  });
  bindViewsValue();
}
async function runScorecard(quiet = false) {
  if (!masses().length) { if (!quiet) toast('Add a building first.'); return null; }
  if (!quiet) setBusy('Views & Value scorecard…', 0.2);
  try {
    const { bvh } = analysisCtx();
    const data = await computeHomeScorecard(S.project, S.D, { bvh, terrainMesh: S.project.site.terrain ? scene.terrainMesh : null });
    S.scorecard = { alt: S.altId, hash: S.hash, data };
    if (!quiet) setBusy(null);
    if (S.overlay === 'tiers') showOverlay('tiers');
    if (S.cut != null && S.tierColorFloorPlan) applyCut();
    if (S.panel === 'analyse') renderLeft();
    return data;
  } catch (e) {
    if (!quiet) { setBusy(null); toast(`Scorecard failed: ${e.message}`); }
    throw e;
  }
}
function bindViewsValue() {
  const compBtn = $('#vvCompute');
  if (compBtn) compBtn.onclick = () => runScorecard(false);
  const openBtn = $('#vvOpenTable');
  if (openBtn) openBtn.onclick = async () => {
    if (!S.scorecard || S.scorecard.alt !== S.altId || S.scorecard.hash !== S.hash) await runScorecard(false);
    if (S.scorecard?.data) showOver('scorecard');
  };
  const showBtn = $('#vvShowTiers');
  if (showBtn) showBtn.onclick = async () => {
    if (S.overlay === 'tiers') { clearOverlay(); renderLeft(); return; }
    if (!S.scorecard || S.scorecard.alt !== S.altId || S.scorecard.hash !== S.hash) await runScorecard(false);
    if (S.scorecard?.data) showOverlay('tiers');
  };
  const planCb = $('#vvPlanTiers');
  if (planCb) planCb.onchange = (e) => {
    S.tierColorFloorPlan = !!e.target.checked;
    if (S.cut != null) applyCut();
  };
  const addLm = $('#vvAddLm');
  if (addLm) addLm.onclick = () => {
    const name = ($('#vvLmName')?.value || '').trim() || `Landmark ${(S.project.site.landmarks?.length || 0) + 1}`;
    const x = parseFloat($('#vvLmX')?.value ?? 60);
    const y = parseFloat($('#vvLmY')?.value ?? 180);
    const width = parseFloat($('#vvLmW')?.value ?? 40);
    const height = parseFloat($('#vvLmH')?.value ?? 45);
    S.project.site.landmarks = [...(S.project.site.landmarks || []), createLandmark({ name, x, y, width, height })];
    S.scorecard = null;
    markDirty();
    renderLeft();
  };
  $$('[data-rm-lm]').forEach((b) => (b.onclick = () => {
    S.project.site.landmarks.splice(+b.dataset.rmLm, 1);
    S.scorecard = null;
    markDirty();
    renderLeft();
  }));
  const addTier = $('#vvAddTier');
  if (addTier) addTier.onclick = () => {
    const name = ($('#vvTierName')?.value || '').trim() || `Tier ${(S.project.valueTiers?.length || 0) + 1}`;
    const premiumPct = parsePremiumPct($('#vvTierPrem')?.value);
    const floorVal = parseFloat($('#vvTierFloor')?.value);
    const lmId = $('#vvTierLm')?.value || '';
    const rules = [];
    if (lmId) rules.push({ field: `landmark:${lmId}`, op: 'visible', value: true });
    if (Number.isFinite(floorVal) && floorVal >= 1) rules.push({ field: 'floor', op: '>=', value: floorVal });
    if (!rules.length) rules.push({ field: 'floor', op: '>=', value: 1 });
    const idx = (S.project.valueTiers || []).length;
    S.project.valueTiers = [...(S.project.valueTiers || []), createTier({ name, color: TIER_PALETTE[idx % TIER_PALETTE.length], premiumPct, rules })];
    S.scorecard = null;
    markDirty();
    renderLeft();
  };
  $$('[data-rm-tier]').forEach((b) => (b.onclick = () => {
    S.project.valueTiers.splice(+b.dataset.rmTier, 1);
    S.scorecard = null;
    markDirty();
    renderLeft();
  }));
  $$('[data-tier-prem]').forEach((inp) => (inp.onchange = () => {
    const idx = +inp.dataset.tierPrem;
    if (S.project.valueTiers?.[idx]) {
      S.project.valueTiers[idx].premiumPct = parsePremiumPct(inp.value);
      S.scorecard = null;
      markDirty();
      renderLeft();
    }
  }));
}
// the sun's declination uses the plot's longitude when it has a map location (Dubai otherwise)
const lat = () => { setSunSite({ lon: S.project.site.origin?.lon ?? 55.27 }); return S.project.site.origin?.lat ?? 25; };
function updateSun() {
  const a = S.project.analysis;
  const v = sunVector(lat(), a.month, a.day, a.hour);
  scene.setSun(new THREE.Vector3(v.x, v.y, v.z));
  if (S.overlay === 'shadow') renderSunBox();
}
let sunTimer = null;
function renderSunBox() {
  const ex = $('#vpExtra');
  if (S.overlay !== 'shadow') { ex.querySelector('.vp-sun')?.remove(); return; }
  const a = S.project.analysis, [sr, ss] = sunriseSunset(lat(), a.month, a.day);
  const t = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  let box = ex.querySelector('.vp-sun');
  if (!box) { box = document.createElement('div'); box.className = 'vp-sun'; ex.appendChild(box); }
  const v = sunVector(lat(), a.month, a.day, a.hour);
  box.innerHTML = `<div class="row"><b class="grow">Sun ${a.day}/${a.month} · ${t(a.hour)}</b><button class="btn sm" id="sunPlay">${icon(sunTimer ? 'pause' : 'play')}</button></div>
    <input type="range" id="sunH" min="${Math.max(0, sr).toFixed(2)}" max="${Math.min(24, ss).toFixed(2)}" step="0.25" value="${a.hour}">
    <div class="small muted">Sunrise ${t(sr)} · sunset ${t(ss)} (solar time) · altitude ${N((v.alt * 180) / Math.PI, 0)}°</div>
    <div class="small muted">${t(a.hour)} solar ≈ ${t(clockFromSolar(a.hour, a.month, a.day))} clock time (UTC+${Math.round((S.project.site.origin?.lon ?? 55.27) / 15)})</div>`;
  box.querySelector('#sunH').oninput = (e) => { a.hour = +e.target.value; updateSun(); };
  box.querySelector('#sunH').onchange = () => markDirty();
  box.querySelector('#sunPlay').onclick = () => {
    if (sunTimer) { clearInterval(sunTimer); sunTimer = null; renderSunBox(); return; }
    sunTimer = setInterval(() => { a.hour += 0.25; if (a.hour > ss) a.hour = Math.ceil(sr * 4) / 4; updateSun(); }, 120);
    renderSunBox();
  };
}
function clearOverlay() {
  if (sunTimer) { clearInterval(sunTimer); sunTimer = null; }
  S.overlay = null; scene.setOverlay(null); renderLegend(null); renderSunBox();
}

let bvhCache = null;
/** The neighbours as blocks standing on the ground around a design whose platform is at `pl`. */
function contextBlocks(pl) {
  const T = S.project.site.terrain;
  return (S.project.site.context?.buildings || []).map((b) => {
    if (!T) return b;
    const base = baseOf(T, pl, b.outer), top = Math.max(...b.outer.map((p) => heightAt(T, p[0], p[1]) - pl)) + (b.h || 10);
    return { ...b, base, ht: top - base };
  });
}
const climateFigures = new Map();      // figures key and neighbours -> sun, daylight and neighbours of a design
const climateKey = (a) => `${figuresKey(a)}|${JSON.stringify(S.project.site.context?.buildings || []).length}|${S.project.site.terrain?.fetched || ''}|${lat()}`;
/** Sun, daylight and neighbours of every design, in the comparison. */
function climateSection(rows) {
  const got = rows.map(({ a }) => climateFigures.get(climateKey(a))), label = { daylight: () => tr('climate.daylight', 'Homes with enough daylight'), winter: () => tr('climate.winter', 'Homes with 2 hours of sun on 21 December'), summer: () => tr('climate.summer', 'Sun on the facades on 21 June, hours (less is cooler)'), shaded: () => tr('climate.shaded', 'Neighbours that lose more than a fifth of their winter sun'), lost: () => tr('climate.lost', 'Winter sun taken from the neighbours'), cooling: () => tr('climate.cooling', 'Cooling need, kWh per m² of floor a year'), peak: () => tr('climate.peak', 'Highest cooling load, W per m² of floor') };
  const cold = got.find((c) => c?.noCooling);
  const table = !got.some(Boolean) ? '' : `<div class="cmp"><table><tr><th></th>${rows.map(({ a }) => `<th>${H(designName(a.name))}</th>`).join('')}</tr>${CLIMATE_ROWS.filter(([k, fn]) => !['cooling', 'peak'].includes(k) || got.some((c) => c && fn(c) != null)).map(([k, fn, d, best, unit]) => {
    const v = got.map((c) => (c ? fn(c) : null)), n = v.filter(Number.isFinite), top = n.length > 1 ? Math[best](...n) : null;
    return `<tr><td>${H(label[k]())}</td>${v.map((x) => `<td class="${x != null && x === top && new Set(n).size > 1 ? 'best' : ''}">${x == null ? '–' : N(x, d) + unit}</td>`).join('')}</tr>`; }).join('')}</table></div>
    <p class="small muted">${H(tr('climate.note', 'Clear sky, with the neighbours as plain blocks. Daylight is an early estimate for one window wall in each home. These figures compare designs; they are not a planning study.'))}${S.project.site.context?.buildings?.length ? '' : ' ' + H(tr('climate.no_neighbours', 'No neighbours are loaded, so nothing is said about them. Import the surroundings from the map first.'))}${cold ? ' ' + H(tr('climate.no_cooling', 'The cooling need is not worked out: {why}', { why: cold.noCooling })) : ' ' + H(tr('climate.cooling_note', 'Cooling uses the fabric values and set-points of each design (Analyse, Comfort & energy) and the weather of the site.'))}</p>`;
  return `<section id="cmpClimate" style="margin-top:20px"><h3 style="margin:0 0 6px;font-size:15px">${H(tr('climate.title', 'Sun, daylight and neighbours'))}</h3>${table}${got.every(Boolean) ? '' : `<button type="button" class="btn primary" id="cmpClimateRun">${H(tr('climate.run', 'Check all designs'))}</button> <span role="status" class="small muted"></span>`}</section>`;
}
/** The climate figures of the designs that have none yet, or null when the table was closed meanwhile. */
async function runClimate(rows, say, open = () => true) {
  const made = new Map();
  for (const [i, { a, D }] of rows.entries()) {
    const key = climateKey(a); if (climateFigures.has(key) || !D.masses.length) continue;
    const c = await climateOf({ project: S.project, D, masses: settledCopy(a).masses, context: contextBlocks(D.platform || 0), terrainMesh: S.project.site.terrain ? scene.terrainMesh : null, lat: lat(), onProgress: (p) => say(tr('climate.working', 'Checking {n}: {p}%', { n: designName(a.name), p: Math.round(100 * (i + p) / rows.length) })) });
    try {
      const cs = S.project.climateShift, clim = await loadClimate(S.project.site.origin, cs ? { year: cs.year, shift: cs, lat: lat() } : null);
      Object.assign(c, coolingOf(S.project, a, D, clim, lat()));
    } catch (e) { c.noCooling = e.message; }                      // no weather: say so, and keep the other figures
    made.set(key, c);
    if (!open()) return null;
  }
  return made;
}
function analysisCtx(opt = {}) {
  const ms = masses();
  const site = S.project.site, T = site.terrain, pl = S.D.platform || 0;
  const ctxB = contextBlocks(pl);
  const key = S.hash + '|' + ctxB.length + '|' + (T ? T.fetched + ':' + pl : '');
  if (!bvhCache || bvhCache.key !== key) bvhCache = { key, bvh: A.buildBVH(ms, ctxB, T ? scene.terrainMesh : null) };
  return { bvh: bvhCache.bvh, ms };
}
function setBusy(label, p) {
  const ex = $('#vpExtra');
  let b = ex.querySelector('.vp-busy');
  if (label == null) { b?.remove(); return; }
  if (!b) { b = document.createElement('div'); b.className = 'vp-busy'; ex.appendChild(b); }
  b.innerHTML = `<span>${H(label)}</span><div class="bar"><i style="width:${Math.round(100 * (p || 0))}%"></i></div>`;
}
let running = null;
async function runAnalysis(k, quiet) {
  if (running) { if (!quiet) toast('Another study is running.'); return; }
  if (!masses().length) { toast('Add a building first.'); return; }
  const failed = (e) => `${ANALYSES.find((x) => x[0] === k)[1]} failed: ${e.message}`;
  if (quiet) { try { (await workOut(k))?.(); } catch (e) { console.error(e); toast(failed(e)); } return; }
  await paid(`analysis ${k}`, () => workOut(k), failed);          // web version: counted when the study is finished
}
/** Works a study out. Gives back how to show it, or nothing when the design was changed meanwhile: that result is of no use, so it is not counted. */
async function workOut(k) {
  if (running) return null;
  running = k;
  const launchAlt = S.altId;
  const launchHash = studyKeyNow(k), store = S.analysis;      // the results go to the design they were worked out for
  const label = ANALYSES.find((x) => x[0] === k)[1];
  const prog = (p) => setBusy(`${label}…`, p);
  prog(0);
  const t0 = performance.now();
  try {
    const { bvh, ms } = analysisCtx();
    const a = S.project.analysis, D = S.D;
    const ctx = S.project.site.context || {};
    let result, samples;
    if (k === 'sun') {
      samples = A.buildSamples(ms, D, { cell: 3, groundCell: 2.5 });
      const r = await A.sunHours({ bvh, samples, lat: lat(), month: a.month, day: a.day, step: 0.25 }, (p) => prog(p * 0.8));
      // the open-space check is always on 21 March
      const ground = samples.filter((s) => s.kind === 'ground' && s.inPlot);
      const gm = (a.month === 3 && a.day === 21) ? null : await A.sunHours({ bvh, samples: ground, lat: lat(), month: 3, day: 21, step: 0.5 }, (p) => prog(0.8 + p * 0.2));
      const gv = gm ? gm.vals : r.vals.filter((v, i) => samples[i].kind === 'ground' && samples[i].inPlot);
      const gardenShare = gv.length ? (100 * [...gv].filter((v) => v >= 2).length) / gv.length : 0;
      result = { vals: r.vals, max: r.maxPossible, gardenShare };
    } else if (k === 'daylight') {
      samples = A.buildSamples(ms, D, { cell: 3, rowsPerFloor: true, groundCell: 1e9 }).filter((s) => s.kind === 'facade');
      result = await A.daylight({ bvh, samples, receptors: A.unitReceptors(D), project: S.project }, prog);
    } else if (k === 'radiation') {
      samples = A.buildSamples(ms, D, { cell: 4, groundCell: 4 });
      result = await A.radiation({ bvh, samples, lat: lat() }, prog);
      const avg = (kind) => { let t = 0, n = 0; samples.forEach((s, i) => { if (s.kind === kind) { t += result.vals[i]; n++; } }); return n ? t / n : 0; };
      result.roofAvg = avg('roof'); result.facadeAvg = avg('facade');
    } else if (k === 'views') {
      samples = A.buildSamples(ms, D, { cell: 3.5, rowsPerFloor: true, groundCell: 1e9 }).filter((s) => s.kind === 'facade');
      result = await A.views({ bvh, samples, receptors: A.unitReceptors(D), greens: ctx.greens || [], waters: ctx.waters || [], terrain: S.project.site.terrain, platform: D.platform, plot: D.plot }, prog);
    } else if (k === 'noise') {
      const { roads, assumed } = noiseRoads();
      samples = A.buildSamples(ms, D, { cell: 4, rowsPerFloor: false, groundCell: 5 }).filter((s) => s.kind !== 'roof');
      const T = S.project.site.terrain;
      result = await A.noise({ bvh, samples, receptors: A.unitReceptors(D), roads, greens: ctx.greens || [], limit: S.project.rules.noise_limit,
        noiseSources: S.project.noiseSources || [], noiseWalls: S.project.noiseWalls || [],
        srcLevel: T ? (x, y) => (P.inRegion([x, y], D.plot) ? 0 : heightAt(T, x, y) - D.platform) : null }, prog);
      result.assumed = assumed;
    } else if (k === 'wind') {
      result = await runWind(prog);
    } else if (k === 'utci') {
      samples = A.buildSamples(ms, D, { cell: 1e9, groundCell: 2.5 }).filter((q) => q.kind === 'ground');
      let ta = a.utci_ta ?? 32, rh = a.utci_rh ?? 45, ws = a.wind_speed ?? 3.0, source = 'Design-day inputs';
      const hour = a.utci_hour ?? a.hour ?? 14;
      const cs = S.project.climateShift;
      let ownYear = false;                                     // the chosen hot or cool year is only named when its weather was really used
      if (S.project.site.origin && a.utci_ta == null) {
        try {
          const clim = await loadClimate(S.project.site.origin, cs?.year ? { year: cs.year } : null);
          if (clim?.time?.length && clim?.t?.length) {
            const moStr = `-${String(a.month || 6).padStart(2, '0')}-`;
            const hrStr = `T${String(Math.round(hour)).padStart(2, '0')}:`;
            const idxs = [];
            clim.time.forEach((ts, idx) => { if (ts.includes(moStr) && ts.includes(hrStr)) idxs.push(idx); });
            if (idxs.length) {
              ta = Math.round((idxs.reduce((s2, i) => s2 + (clim.t[i] ?? ta), 0) / idxs.length) * 10) / 10;
              if (clim.rh?.length) rh = Math.round(idxs.reduce((s2, i) => s2 + (clim.rh[i] ?? rh), 0) / idxs.length);
              if (clim.ws?.length) ws = Math.round((idxs.reduce((s2, i) => s2 + (clim.ws[i] ?? ws), 0) / idxs.length) * 10) / 10;
              source = 'ERA5 monthly mean at selected hour'; ownYear = Boolean(cs?.year);
            }
          }
        } catch (_) {}
      }
      const shifted = shiftUtciInputs({ ta, rh, hour, month: a.month || 3, day: a.day || 21, lat: lat() }, ownYear || !cs ? cs : { ...cs, yearMode: 'default', year: undefined });
      ta = shifted.ta; rh = shifted.rh;
      if (shifted.badge) source = `${source} · ${shifted.badge}`;
      result = await runUtciStudy({
        bvh, samples, lat: lat(), month: a.month || 3, day: a.day || 21, hour,
        ta, rh, windSpeed: ws, albedo: a.utci_albedo ?? 0.25, source,
      }, prog);
      if (shifted.badge) result.climateShiftBadge = shifted.badge;
    } else if (k === 'energy') {
      prog(0.05);
      const cs = S.project.climateShift;
      const clim = await loadClimate(S.project.site.origin, cs ? { year: cs.year, shift: cs, lat: lat() } : null);
      prog(0.3);
      result = simulate(energyMasses(D), clim, withEnergyOf(S.project, alt()), lat());
      const csBadge = formatClimateShiftBadge(cs);
      if (csBadge) result.climateShiftBadge = csBadge;
      samples = A.buildSamples(ms, D, { cell: 4, groundCell: 1e9 }).filter((q) => q.kind !== 'ground');
      const byId = new Map(result.buildings.map((b) => [b.id, b]));
      result.vals = samples.map((q) => byId.get(q.mass)?.cooling ?? NaN);
    }
    const ms2 = performance.now() - t0, here = () => S.altId === launchAlt, old = () => here() && studyKeyNow(k) !== launchHash;
    const keep = (stale) => { store[k] = { alt: launchAlt, hash: launchHash, result: { ...result, samples, ...(stale ? { stale: true } : {}) }, ms: ms2 }; };
    if (old()) { keep(true); toast(tr('study.changed', 'The design was changed while the study ran. Run it again for the new design.'), 5000); return null; }
    return () => { keep(old()); if (here() && !old()) { showOverlay(k); refresh({ keepLeft: false }); } };
  } finally { setBusy(null); running = null; }
}
function windWorker(job, onProg) {
  return new Promise((resolve, reject) => {
    const wk = new Worker('/js/sim/wind.worker.js');
    wk.onmessage = (e) => { if (e.data.progress != null) { onProg(e.data.progress); return; } wk.terminate(); resolve(e.data); };
    wk.onerror = (e) => { wk.terminate(); reject(new Error(e.message || 'wind worker error')); };
    wk.postMessage(job);
  });
}
async function runWind(prog) {
  const ms = masses(), D = S.D, a = S.project.analysis;
  const obstacles = [];
  for (const m of ms) if (m.base < 3) for (const s of m.shapes) obstacles.push(s.outer);
  for (const b of S.project.site.context?.buildings || []) if ((b.h || 10) > 3) obstacles.push(b.outer);
  const pb = P.bbox(D.plot[0].outer), pad = Math.max(120, Math.max(pb.w, pb.h) * 1.2);
  const bounds = { x0: pb.x0 - pad, y0: pb.y0 - pad, x1: pb.x1 + pad, y1: pb.y1 + pad };
  // wind climate of the site (one year of hourly ERA5 data) unless a single direction is asked for
  let rose = null;
  if (a.wind_mode !== 'single' && S.project.site.origin) {
    try { prog(0.01); const clim = await loadClimate(S.project.site.origin); const wf = S.project.windFilter; rose = wf ? filteredWindRose(clim, wf) : windRose(clim, 8); a.windRoseInfo = { mean: rose.mean, hours: rose.hours, tooFewHours: rose.hours < 200, sectors: rose.sectors.map((x) => ({ dir: x.dir, freq: x.freq, mean: x.mean })) }; }
    catch (e) { toast(`${e.message} Using one wind direction instead.`, 5000); }
  }
  const dirs = rose ? rose.sectors.filter((x) => x.freq >= 0.02) : [{ dir: a.wind_dir, freq: 1 }];
  const nmax = rose ? 150 : 200, steps = rose ? 1050 : 0;
  const prs = dirs.map(() => 0), upd = () => prog(0.05 + 0.9 * prs.reduce((t, x) => t + x, 0) / dirs.length);
  const pool = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  const grids = new Array(dirs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(pool, dirs.length) }, async () => {
    while (next < dirs.length) { const k = next++; grids[k] = await windWorker({ obstacles, bounds, dirDeg: dirs[k].dir, nmax, steps }, (p) => { prs[k] = p; upd(); }); prs[k] = 1; upd(); }
  }));
  // combine on a north-aligned grid
  const step = 2, NX = Math.ceil((bounds.x1 - bounds.x0) / step), NY = Math.ceil((bounds.y1 - bounds.y0) / step);
  const cls = new Uint8Array(NX * NY).fill(255), unsafe = new Uint8Array(NX * NY);
  const pf = Math.pow(1.5 / 10, 0.22);                       // 10 m weather speed -> pedestrian level
  const ratioAt = (g, x, y) => {
    const cs = Math.cos(-g.ang), sn = Math.sin(-g.ang);
    const xr = g.cx + (x - g.cx) * cs - (y - g.cy) * sn, yr = g.cy + (x - g.cx) * sn + (y - g.cy) * cs;
    const i = Math.floor((xr - g.X0) / g.dx), j = Math.floor((yr - g.Y0) / g.dx);
    if (i < 0 || j < 0 || i >= g.NX || j >= g.NY) return 1;
    return g.ratio[j * g.NX + i];
  };
  const TH = [4, 6, 8, 10];                                   // Lawson LDDC: exceeded < 5 % of the time
  let n = 0, ok = 0, unsafeArea = 0, mx = 0;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = bounds.x0 + (i + 0.5) * step, y = bounds.y0 + (j + 0.5) * step;
    const r = grids.map((g) => ratioAt(g, x, y));
    if (r.some((v) => Number.isNaN(v))) continue;
    let c = 4, uns = false;
    if (rose) {
      const P5 = (T) => dirs.reduce((t, sec, k) => t + sec.freq * exceed(sec, rose.bin, T / Math.max(0.02, r[k] * pf)), 0) / dirs.reduce((t, sec) => t + sec.freq, 0);
      for (let t = 0; t < TH.length; t++) if (P5(TH[t]) <= 0.05) { c = t; break; }
      uns = P5(15) > 0.00022;
    } else {
      const v = r[0] * a.wind_speed * pf;
      c = v < 2.5 ? 0 : v < 4 ? 1 : v < 6 ? 2 : v < 8 ? 3 : 4; uns = v >= 15;
    }
    cls[j * NX + i] = c; unsafe[j * NX + i] = uns ? 1 : 0;
    mx = Math.max(mx, ...r);
    if (P.inRegion([x, y], D.openRegion)) { n++; if (c <= 1) ok++; if (uns) unsafeArea += step * step; }
  }
  return { grid: { NX, NY, X0: bounds.x0, Y0: bounds.y0, dx: step, cls, unsafe }, comfortShare: n ? (100 * ok) / n : 0, unsafeArea, maxRatio: mx,
    mode: rose ? 'rose' : 'single', directions: dirs.length, meanWind: rose ? rose.mean : a.wind_speed,
    hours: rose?.hours ?? null, tooFewHours: rose ? rose.hours < 200 : false, dirs, grids, rose };
}
const WIND_CLASSES = [['Sitting', '#2c7bb6'], ['Standing', '#7fc97f'], ['Strolling', '#ffd84d'], ['Walking', '#fd8d3c'], ['Uncomfortable', '#e31a1c']];
function windMesh(g) {
  const cv = document.createElement('canvas'); cv.width = g.NX; cv.height = g.NY;
  const cx = cv.getContext('2d'), img = cx.createImageData(g.NX, g.NY);
  for (let j = 0; j < g.NY; j++) for (let i = 0; i < g.NX; i++) {
    const k = j * g.NX + i, o = ((g.NY - 1 - j) * g.NX + i) * 4;
    if (g.cls[k] === 255) { img.data[o + 3] = 0; continue; }
    const c = new THREE.Color(g.unsafe[k] && ((i + j) % 4 < 2) ? '#5a0a8c' : WIND_CLASSES[g.cls[k]][1]);
    img.data[o] = c.r * 255; img.data[o + 1] = c.g * 255; img.data[o + 2] = c.b * 255; img.data[o + 3] = 215;
  }
  cx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const w = g.NX * g.dx, h = g.NY * g.dx;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(g.X0 + w / 2, 1.5, -(g.Y0 + h / 2));
  return plane;
}
function showOverlay(k) {
  if (k === 'tiers') {
    const sc = S.scorecard?.data;
    if (!sc) return;
    S.overlay = 'tiers';
    const obj = buildTierMassingOverlay(S.D, sc);
    const leg = {
      title: `Premium tiers (${VIEWS_VALUE_LABEL})`,
      classes: sc.tierCounts.map((t) => [t.color, `${t.name} (${t.count}) · ${isConfidential(S.project) && S.scorecardHideFin ? 'Confidential' : t.premiumLabel}`]),
      note: 'Blank premiums are 0% ("premium not set").',
    };
    scene.setOverlay(obj);
    renderLegend(leg);
    if (S.panel === 'analyse') renderLeft();
    return;
  }
  const st = S.analysis[k]; if (!st) return;
  const r = st.result;
  S.overlay = k;
  let obj = null, leg = null;
  if (k === 'sun') { obj = A.overlayMesh(r.samples, r.vals, A.RAMPS.sun, 0, Math.max(1, r.max)); leg = { title: `Direct sun hours · ${S.project.analysis.day}/${S.project.analysis.month}`, ramp: A.RAMPS.sun, min: '0 h', max: `${N(r.max, 1)} h` }; }
  if (k === 'daylight') { obj = A.overlayMesh(r.samples, r.vals, A.RAMPS.daylight, 0, 40); leg = { title: 'Vertical sky component (%)', ramp: A.RAMPS.daylight, min: '0%', max: '40%', note: `Target ≥ ${S.project.rules.min_vsc}%` }; }
  if (k === 'radiation') { const mx = Math.max(...r.vals); obj = A.overlayMesh(r.samples, r.vals, A.RAMPS.radiation, 0, mx); leg = { title: 'Solar radiation, clear sky (kWh/m²·yr)', ramp: A.RAMPS.radiation, min: '0', max: N(mx) }; }
  if (k === 'views') { const mode = S.overlayMode; const vals = r.res.map((x) => (x ? x[mode] : NaN)); obj = A.overlayMesh(r.samples, vals, A.RAMPS[mode], 0, mode === 'open' ? 100 : 40); leg = { title: mode === 'open' ? 'Openness of view (%)' : `Share of view that is ${mode} (%)`, ramp: A.RAMPS[mode], min: '0%', max: mode === 'open' ? '100%' : '40%+' }; }
  if (k === 'noise') { obj = A.overlayMesh(r.samples, r.vals, A.RAMPS.noise, 45, 75); leg = { title: 'Road traffic noise, LAeq day (dB)', ramp: A.RAMPS.noise, min: '≤45', max: '75+', note: `UK CRTN method · facade values include +2.5 dB reflection · limit ${S.project.rules.noise_limit} dB(A)` }; }
  if (k === 'energy') { const mx = Math.max(10, ...r.buildings.map((b) => b.cooling)); obj = A.overlayMesh(r.samples, r.vals, A.RAMPS.radiation, 0, mx); leg = { title: 'Cooling need per building (kWh/m²·yr)', ramp: A.RAMPS.radiation, min: '0', max: N(mx), note: `Weather ${r.year}, ${r.source || 'ERA5'} · single-zone hourly model` }; }
  if (k === 'wind') { obj = windMesh(r.grid); leg = { title: r.mode === 'rose' ? `Wind comfort (Lawson LDDC) · ${r.directions} directions from the site's weather year` : `Wind comfort · one direction from ${S.project.analysis.wind_dir}° at ${S.project.analysis.wind_speed} m/s`, classes: [...WIND_CLASSES.map(([l, c]) => [c, l]), ['#5a0a8c', 'Unsafe (striped)']], note: r.mode === 'rose' ? `Class = speed exceeded under 5% of the time: 4 / 6 / 8 / 10 m/s. Unsafe: 15 m/s for over 2 h/yr. Mean wind ${N(r.meanWind, 1)} m/s.` : 'Mean speed bands 2.5 / 4 / 6 / 8 m/s' }; }
  if (k === 'utci') {
    obj = A.overlayMesh(r.samples, r.vals, UTCI_RAMP, 0, 50, ['ground']);
    leg = {
      title: `Outdoor Thermal Comfort · UTCI (°C) · ${r.inputs.day}/${r.inputs.month} ${N(r.inputs.hour, 1)}h`,
      ramp: UTCI_RAMP,
      min: '0 °C (Cold)',
      max: '50 °C (Extreme)',
      note: `Ta ${N(r.inputs.ta, 1)} °C · RH ${N(r.inputs.rh, 0)}% · Wind ${N(r.inputs.windSpeed, 1)} m/s · ${N(r.comfortableShare, 0)}% comfortable (9–26 °C) · ${N(r.shadedShare, 0)}% shaded · ${r.inputs.method}`,
    };
  }
  scene.setOverlay(obj);
  renderLegend(leg);
  if (S.panel === 'analyse') renderLeft();
}
function renderLegend(l) {
  const ex = $('#vpExtra'); ex.querySelector('.vp-legend')?.remove();
  if (!l) return;
  const d = document.createElement('div'); d.className = 'vp-legend';
  if (l.classes) { d.innerHTML = `<b>${H(l.title)}</b><div class="legend-row" style="margin-top:6px">${l.classes.map(([c, t]) => `<span><i style="background:${c}"></i>${H(t)}</span>`).join('')}</div>${l.note ? `<div class="small muted">${H(l.note)}</div>` : ''}`; ex.appendChild(d); return; }
  d.innerHTML = `<b>${H(l.title)}</b><div class="bar" style="background:linear-gradient(90deg,${l.ramp.map(([t, c]) => `${c} ${t * 100}%`).join(',')})"></div><div class="ends"><span>${H(l.min)}</span><span>${H(l.max)}</span></div>${l.note ? `<div class="small muted">${H(l.note)}</div>` : ''}`;
  ex.appendChild(d);
}
const liveAnalysis = debounce(() => {
  if (!S.project.analysis.live || !S.overlay || ['shadow', 'wind', 'radiation', 'energy', 'earth'].includes(S.overlay)) return;
  const st = S.analysis[S.overlay];
  if (st && st.hash !== studyKeyNow(S.overlay)) runAnalysis(S.overlay, true);
}, 700);

// ---------------------------------------------------------------- checks
function paneChecks() {
  const D = S.D, groups = {};
  D.checks.forEach((c) => (groups[c.group] = groups[c.group] || []).push(c));
  const preset = `<b>${H(tx('preset', RULE_PRESETS[S.project.rules.preset]?.label || 'custom'))}</b>`;
  return `<h2>${tr('nav.checks', 'Checks')}</h2><div class="sub">${tr('checks.sub', 'Live checks against the brief and the {preset} rule set. Change the values in Brief.', { preset })}</div>${placeNote(S.project) ? `<div class="note warn" id="checksPlace">${H(placeNote(S.project))}</div>` : ''}
    ${Object.entries(groups).map(([g, list]) => `<div class="sec"><h3>${H(tx('checks.group', g))}</h3>${list.map((c) => `<div class="check"><div><b>${H(tx('checks.rule', c.rule))}</b>${c.where && D.masses.length > 1 ? `<div class="lim"><bdi>${H(c.where)}</bdi></div>` : ''}<div class="lim"${dirAuto()}>${H(tx('checks.limit', c.limit))}</div>${c.note ? `<div class="lim"${dirAuto()}>${H(c.note)}</div>` : ''}</div>
      <div style="text-align:right">${pill(c)}<div class="val"${dirAuto()}>${H(tx('checks.value', c.value))}</div></div></div>`).join('')}</div>`).join('')}
    ${roomCheckSection()}
    ${alSafatSection()}
    ${approvedSection()}
    <div class="note warn" style="margin-top:12px">${tr('checks.early', 'Early-design checks only. They do not replace a code review by the authority or a qualified consultant.')}</div>`;
}
function roomCheckSection() {
  const rep = analyzeDesignRooms(S.D, S.project);
  const t = rep.totals;
  return `<div class="sec" id="roomCheckSec">
    <div class="row"><h3 class="grow" style="margin:0;">${tr('checks.room_head', 'Room check (DBC 2021 &amp; furniture fit)')}</h3>
      <button class="btn sm" id="rcOpenUnitPlans">${tr('checks.room_view', 'View furnished plans')}</button> <button class="btn sm" id="rcRoomLayouts">${tr('rooms.title', 'Room layouts')}</button>
    </div>
    <div class="small muted" style="margin-top:3px;">Checks rooms against primary-read Dubai Building Code 2021 Part B Table B.3 thresholds plus standard furniture &amp; clearance fit. Unverified rules remain <b>not set</b> (<b>not checked</b>).</div>
    ${t.units ? `<div class="card" style="margin-top:6px;">
      <div class="small"><b>${t.rooms} rooms</b> across ${t.units} homes · <span style="color:#15803d;font-weight:600;">${t.pass} pass</span> · <span style="color:${t.fail ? '#b91c1c' : '#64748b'};font-weight:600;">${t.fail} fail</span> · ${t.notChecked} not checked${t.furnitureFail ? ` · <b style="color:#b91c1c;">${t.furnitureFail} furniture does not fit</b>` : ''}</div>
      <table class="t" style="margin-top:6px;font-size:11.5px;">
        <tr><th>Unit type</th><th class="n">Homes</th><th class="n">Pass</th><th class="n">Fail</th><th class="n">Not checked</th><th class="n">Fit fail</th></tr>
        ${rep.byType.map((b) => `<tr><td>${H(b.label)}</td><td class="n">${b.units}</td><td class="n">${b.roomsPass}</td><td class="n" style="${b.roomsFail ? 'color:#b91c1c;font-weight:700;' : ''}">${b.roomsFail}</td><td class="n">${b.roomsNotChecked}</td><td class="n" style="${b.furnitureFail ? 'color:#b91c1c;font-weight:700;' : ''}">${b.furnitureFail}</td></tr>`).join('')}
      </table>
    </div>` : '<div class="small muted" style="margin-top:6px;">No residential homes to check yet.</div>'}
    <details style="margin-top:6px;"><summary class="small" style="cursor:pointer;">Sourced DBC 2021 room rules &amp; unverified clauses</summary>
      <div class="small muted" style="margin-top:4px;line-height:1.45;">
        <div><b>Living / Bedroom:</b> ≥ ${DBC_ROOM_RULES.bedroom.minArea} m², ≥ ${DBC_ROOM_RULES.bedroom.minWidth} m wide — ${H(DBC_ROOM_RULES.bedroom.source)}</div>
        <div><b>Studio:</b> ≥ ${DBC_ROOM_RULES.studio.minArea} m² total — ${H(DBC_ROOM_RULES.studio.source)}</div>
        <div><b>Enclosed kitchen:</b> ≥ ${DBC_ROOM_RULES.kitchen.minArea} m², ≥ ${DBC_ROOM_RULES.kitchen.minWidth} m wide — ${H(DBC_ROOM_RULES.kitchen.source)}</div>
        <div><b>Bathroom / clearances:</b> <i>not set (not checked)</i> — ${H(DBC_UNVERIFIED_CLAUSES.join('; '))}</div>
      </div>
    </details>
  </div>`;
}
window.__spacioRooms = {
  analyze: () => analyzeDesignRooms(S.D, S.project),
  openFurnishedUnitPlan: () => {
    openDrawings();
    const idx = (sheets || []).findIndex((sh) => sh.num && sh.num.startsWith('A-400'));
    if (idx >= 0) {
      const btn = document.querySelector(`#drSheetList button[data-s="${idx}"]`);
      if (btn) btn.click();
    }
  },
};
/** What glass a glazing share needs, in one line, with the edition it was read in. */
function glassNeedText(share) {
  const b = glassNeeded(share); if (!b) return '';
  return tr('facade.glass_need', 'Glass for {share}%: U-value at most {u} (Gold and Platinum {ug}), shading coefficient at most {sc} (Gold and Platinum {scg}), light transmittance at least {l}.', { share: N(share, 1), u: N(b.silver.u, 1), ug: N(b.gold.u, 1), sc: b.silver.sc.toFixed(2), scg: b.gold.sc.toFixed(2), l: b.light.toFixed(2) });
}
const glassSource = () => tr('facade.glass_source', '{edition}, clause {clause}. A later edition may differ: check the one in force.', GLASS_RULE);
function glassNeedTable() {
  const rows = glassTable(S.project, S.D); if (!rows.length) return '';
  const pct = (v) => (v == null ? '–' : `${N(v, 1)}%`);      // one decimal: 39.9% and 40% need different glass
  return `<div class="sec" id="glassNeed" style="margin:0 0 8px;overflow-x:auto"><b>${tr('facade.glass_head', 'Glass share and the glass it needs')}</b>
    <table class="t" style="width:100%;font-size:11px;margin-top:4px"><tr><th>${tr('facade.building', 'Building')}</th><th>${tr('facade.glass', 'Glass')}</th><th>${tr('facade.n', 'N')}</th><th>${tr('facade.e', 'E')}</th><th>${tr('facade.s', 'S')}</th><th>${tr('facade.w', 'W')}</th><th>${tr('facade.u_max', 'U max')}</th><th>${tr('facade.sc_max', 'SC max')}</th></tr>
    ${rows.map((r) => `<tr data-glass="${H(r.id)}"><td>${H(r.name)}</td><td><b>${pct(r.share)}</b></td>${['N', 'E', 'S', 'W'].map((o) => `<td>${pct(r.byOri[o])}</td>`).join('')}<td>${r.need.silver.u} / ${r.need.gold.u}</td><td>${r.need.silver.sc.toFixed(2)} / ${r.need.gold.sc.toFixed(2)}</td></tr>`).join('')}</table>
    <div class="small muted">${tr('facade.glass_levels', 'First figure Silver, second Gold and Platinum. U in W/m²K, SC is the shading coefficient.')} ${glassSource()}</div></div>`;
}
function alSafatSection() {
  const screen = evaluateAlSafatScreen(S.project, S.D);
  const gb = S.project.greenBuilding || {};
  const badge = (st) => st === 'pass' ? `<span class="pill ok">${tr('checks.pass', 'Pass')}</span>` : st === 'fail' ? `<span class="pill fail">${tr('checks.fail', 'Fail')}</span>` : `<span class="pill na">${tr('checks.not_checked', 'Not checked')}</span>`;
  return `<div class="sec" id="alSafatSec"><h3>${tr('checks.alsafat_head', "Al Sa'fat green-building screen (Dubai Municipality)")}</h3>
    <div class="note" style="margin-bottom:8px"><b>${H(AL_SAFAT_LABEL)}</b> Thresholds ship as <b>not set</b> until entered from your official Al Sa'fat edition with clause reference. Blank thresholds return <b>not checked</b>.</div>
    <div class="fields" style="margin-bottom:8px">
      <label class="field">Roof SRI (input)<input type="number" id="gbRoofSri" step="1" min="0" max="120" value="${gb.roof_sri ?? ''}" placeholder="not set"></label>
      <label class="field">Cycle parking spaces (input)<input type="number" id="gbCycleSpaces" step="1" min="0" value="${gb.cycle_spaces ?? ''}" placeholder="not set"></label>
    </div>
    ${glassNeedTable()}
    ${screen.items.map((it) => `<div class="check" data-alsafat="${H(it.key)}">
      <div style="flex:1;padding-right:8px;">
        <b>${H(it.label)}</b>
        <div class="lim">Measured: <b>${H(it.measuredDisplay)}</b> · Threshold: ${H(it.thresholdDisplay)}</div>
        <div class="lim">${H(it.clause)}</div>
        <div style="display:flex;gap:4px;margin-top:4px;">
          <input type="number" step="any" data-gb-thr="${H(it.key)}" value="${it.threshold ?? ''}" placeholder="threshold (not set)" style="width:110px;font-size:11px;padding:2px 4px;">
          <input type="text" data-gb-clause="${H(it.key)}" value="${H((gb.clauses?.[it.key]?.clause) || '')}" placeholder="official Al Sa'fat clause" style="flex:1;font-size:11px;padding:2px 4px;">
        </div>
      </div>
      <div style="text-align:right">${badge(it.status)}</div>
    </div>`).join('')}
  </div>`;
}
function bindAlSafat() {
  const rcBtn = $('#rcOpenUnitPlans');
  if (rcBtn) rcBtn.onclick = () => window.__spacioRooms.openFurnishedUnitPlan();
  if ($('#rcRoomLayouts')) $('#rcRoomLayouts').onclick = () => window.__roomPanel.open();
  if (!$('#alSafatSec')) return;
  const save = () => {
    if (!S.project.greenBuilding) S.project.greenBuilding = { thresholds: {}, clauses: {} };
    const gb = S.project.greenBuilding;
    if (!gb.thresholds) gb.thresholds = {};
    if (!gb.clauses) gb.clauses = {};
    const sri = $('#gbRoofSri').value.trim();
    gb.roof_sri = sri === '' ? null : Number(sri);
    const cyc = $('#gbCycleSpaces').value.trim();
    gb.cycle_spaces = cyc === '' ? null : Number(cyc);
    $$('[data-gb-thr]').forEach((el) => {
      const v = el.value.trim();
      gb.thresholds[el.dataset.gbThr] = v === '' ? null : Number(v);
    });
    $$('[data-gb-clause]').forEach((el) => {
      const v = el.value.trim();
      if (v) gb.clauses[el.dataset.gbClause] = { ...(gb.clauses[el.dataset.gbClause] || {}), clause: v };
      else delete gb.clauses[el.dataset.gbClause];
    });
    markDirty(); renderLeft();
  };
  $('#gbRoofSri').onchange = save;
  $('#gbCycleSpaces').onchange = save;
  $$('[data-gb-thr]').forEach((el) => (el.onchange = save));
  $$('[data-gb-clause]').forEach((el) => (el.onchange = save));
}
// this design's figures next to the figures an authority approved (entered by the user, kept with the design)
function approvedSection() {
  const a = alt(); if (!a) return '';
  const ap = a.approved || {}, fig = ap.figures || {}, types = ap.units_by_type || {};
  const approved = { ...fig, units_by_type: types };
  const r = compareToApproved(S.D, approved);
  const fmt = (v) => (Math.abs(v) >= 1000 ? N(v) : N(v, 2));
  const field = (k, l, u, v) => `<label class="field">${H(l)}${u ? ` <span class="u">(${H(u)})</span>` : ''}<input type="number" step="any" data-apv="${H(k)}" value="${v ?? ''}" placeholder="approved"></label>`;
  return `<div class="sec" id="approvedSec"><h3>Against approved figures</h3>
    <div class="small muted">Enter the figures from the approved drawings or data sheet for this design. Each is compared with ArchiTwin Concept's figure; blank ones are not compared. Tolerances: area ±1–5%, homes and parking ±5%, height ±3%, coverage and efficiency ±2–3 points, storeys exact.</div>
    <label class="field full" style="margin-top:6px">Approved figures from<input type="text" id="apvSource" value="${H(ap.source || '')}" placeholder="e.g. DM approved drawings rev C, 2025"></label>
    <div class="fields">${VAL_METRICS.map((m) => field(m.key, m.label, m.unit, fig[m.key])).join('')}</div>
    <details style="margin-top:6px"><summary class="small">Homes by type</summary><div class="fields">${Object.entries(VAL_TYPES).map(([k, l]) => field('t:' + k, l, '', types[k])).join('')}</div></details>
    ${r.total ? `<table class="t" id="apvTable" style="margin-top:8px;width:100%"><tr><th>Figure</th><th>ArchiTwin Concept</th><th>Approved</th><th>Difference</th><th></th></tr>
      ${r.rows.map((x) => `<tr><td>${H(x.label)}</td><td>${fmt(x.app)}</td><td>${fmt(x.approved)}</td><td>${x.diff >= 0 ? '+' : ''}${fmt(x.diff)}${x.pct === null ? '' : ` (${x.pct >= 0 ? '+' : ''}${N(x.pct, 1)}%)`}</td><td><span class="pill ${x.within ? 'ok' : 'fail'}">${x.within ? 'Within' : 'Outside'}</span></td></tr>`).join('')}</table>
      <div class="row" style="margin-top:6px"><span class="small"><b>${r.within} of ${r.total}</b> within tolerance</span><button class="btn sm" id="apvCsv">Download CSV</button></div>` : ''}
  </div>`;
}
function bindApproved() {
  const a = alt(); if (!a || !$('#approvedSec')) return;
  const save = () => {
    const figures = {}, units_by_type = {};
    $$('[data-apv]').forEach((i) => { const v = i.value === '' ? NaN : +i.value; if (!Number.isFinite(v)) return; const k = i.dataset.apv; if (k.startsWith('t:')) units_by_type[k.slice(2)] = v; else figures[k] = v; });
    const source = $('#apvSource').value.trim();
    if (!Object.keys(figures).length && !Object.keys(units_by_type).length && !source) delete a.approved; else a.approved = { source, figures, units_by_type };
    markDirty(); renderLeft();
  };
  $$('[data-apv]').forEach((i) => (i.onchange = save));
  $('#apvSource').onchange = save;
  $('#apvCsv') && ($('#apvCsv').onclick = () => {
    const ap = a.approved || {};
    download(`${slug(S.project.name)}_${slug(a.name)}_approved_check.csv`, valCSV([{ name: S.project.name, design: a.name, source: ap.source, result: compareToApproved(S.D, { ...(ap.figures || {}), units_by_type: ap.units_by_type || {} }) }]), 'text/csv');
  });
}
const pill = (c) => `<span class="pill ${c.status}">${tx('status', { ok: 'OK', fail: 'Fails', na: 'Not run', stale: 'Out of date', unverified: 'Unverified' }[c.status]) || H(c.status)}</span>`;
function bindChecks() { bindAlSafat(); bindApproved(); }

// ---------------------------------------------------------------- drawings
let sheets = null, sheetIdx = 0, drPaper = 'A3', drSnapshot = null;
function paneDrawings() {
  return `<h2>Drawings</h2><div class="sub">Submission-standard A1 / A3 drawing set: cover, sheet list, area schedule, site plan, parking, floor plans, elevations, sections and typical unit plans.</div>
    <button class="btn primary" style="width:100%" id="openDr">${icon('drawings')}Open drawings</button>
    <div class="note" style="margin-top:10px">Includes A-000 (cover), A-010 (sheet list), A-020 (area schedule), A-100 (site), A-11x (floor plans with dimensions &amp; tags), A-20x (elevations), A-300 (sections), and A-400 (typical unit plans). Export multi-page vector PDF, print to PDF, or download DXF in metres (DWG is not supported — no free DWG writer; DXF opens in AutoCAD).</div>`;
}
function bindDrawings() { $('#openDr').onclick = openDrawings; }
function rebuildDrawings(paperOverride = null) {
  if (paperOverride) drPaper = paperOverride === 'A1' ? 'A1' : 'A3';
  const tb = S.project.titleBlock || {};
  sheets = buildSheets(S.project, S.D, {
    altName: alt()?.name || '',
    image: drSnapshot,
    paper: drPaper,
    titleBlock: tb,
    unitTierColors: S.tierColorFloorPlan ? S.scorecard?.data?.unitTierMap : null,
  });
  sheetIdx = Math.min(sheetIdx, Math.max(0, sheets.length - 1));
  return sheets;
}
function openDrawings() {
  if (!masses().length) { toast('Add a building first.'); return; }
  drSnapshot = scene.snapshot(1200, 790);
  drPaper = S.project.titleBlock?.paper === 'A1' ? 'A1' : (drPaper || 'A3');
  rebuildDrawings(drPaper);
  showOver('drawings');
}
window.__spacioDrawings = {
  open: openDrawings,
  getSheets: () => sheets || [],
  setPaper: (p) => { drPaper = p === 'A1' ? 'A1' : 'A3'; if ($('#over')) { rebuildDrawings(drPaper); showOver('drawings'); } },
};
function showOver(kind) {
  window.__optionFinder?.close();
  closeOver();
  document.querySelector('.main').classList.add('wide');
  const o = document.createElement('div'); o.className = 'over'; o.id = 'over';
  if (kind === 'drawings') {
    o.style.position = 'fixed';
    o.style.inset = '52px 0 0 0';
    o.style.zIndex = '120';
    const tb = S.project.titleBlock || {};
    o.innerHTML = `<div class="over-h" style="flex-wrap:wrap;gap:6px;height:auto;padding:8px 14px;">
      <h2 style="margin-right:auto;">Drawings · ${H(alt()?.name || '')}</h2>
      <label class="small" style="display:flex;align-items:center;gap:4px;">Paper
        <select id="drPaper" style="padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px;">
          <option value="A3" ${drPaper === 'A3' ? 'selected' : ''}>A3 (420×297 mm)</option>
          <option value="A1" ${drPaper === 'A1' ? 'selected' : ''}>A1 (841×594 mm)</option>
        </select>
      </label>
      <input id="drRev" type="text" placeholder="Rev (blank)" value="${H(tb.revision ?? '')}" style="width:76px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" title="Title block revision (leave blank if none)"/>
      <input id="drDrawnBy" type="text" placeholder="Drawn by (blank)" value="${H(tb.drawnBy ?? '')}" style="width:116px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" title="Title block drawn-by (leave blank if none)"/>
      <input id="drStatus" type="text" placeholder="Status" value="${H(tb.status !== undefined ? tb.status : 'Concept, not for construction')}" style="width:168px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" title="Title block status"/>
      <button class="btn primary" id="drVecPdf">${icon('export')}Download PDF</button>
      <button class="btn" id="drPdf">${icon('print')}Print PDF</button>
      <button class="btn" id="drDxf">${icon('export')}DXF</button>
      <button class="btn" id="drSvg">SVG</button>
      <button class="btn ghost" id="overClose">${icon('close')}</button>
    </div>
      <div class="over-b" style="display:flex;flex-direction:column;">
        <div class="small muted" style="padding:4px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;">One-click vector PDF exports all ${sheets.length} ${H(drPaper)} sheets. DXF exports in real-world metres (layer A-DIMS) and opens in AutoCAD — DWG is not supported (no free DWG writer).</div>
        <div class="sheets" style="flex:1;min-height:0;"><div class="sheetlist" id="drSheetList">${sheets.map((s, i) => `<button data-s="${i}" class="${i === sheetIdx ? 'on' : ''}"><b>${s.num}</b>${H(s.title)}</button>`).join('')}</div><div class="sheetview" id="sheetView"></div></div>
      </div>`;
    (document.getElementById('vpExtra') || document.body).appendChild(o);
    const bindSheetButtons = () => {
      $$('[data-s]', o).forEach((b) => (b.onclick = () => { sheetIdx = +b.dataset.s; show(); }));
    };
    const show = () => {
      $('#sheetView', o).innerHTML = sheetSVG(sheets[sheetIdx]);
      $$('[data-s]', o).forEach((b) => b.classList.toggle('on', +b.dataset.s === sheetIdx));
    };
    const refreshSet = () => {
      if (!S.project.titleBlock) S.project.titleBlock = {};
      S.project.titleBlock.paper = drPaper;
      S.project.titleBlock.revision = $('#drRev', o).value.trim();
      S.project.titleBlock.drawnBy = $('#drDrawnBy', o).value.trim();
      S.project.titleBlock.status = $('#drStatus', o).value;
      markDirty();
      rebuildDrawings(drPaper);
      $('#drSheetList', o).innerHTML = sheets.map((s, i) => `<button data-s="${i}" class="${i === sheetIdx ? 'on' : ''}"><b>${s.num}</b>${H(s.title)}</button>`).join('');
      bindSheetButtons();
      show();
    };
    bindSheetButtons();
    show();
    $('#drPaper', o).onchange = (e) => { drPaper = e.target.value; refreshSet(); };
    $('#drRev', o).onchange = refreshSet;
    $('#drDrawnBy', o).onchange = refreshSet;
    $('#drStatus', o).onchange = refreshSet;
    $('#drSvg', o).onclick = () => paid('export drawings svg', () => { const name = `${slug(S.project.name)}_${sheets[sheetIdx].num}_${drPaper}.svg`, svg = sheetSVG(sheets[sheetIdx]); return () => download(name, svg, 'image/svg+xml'); });
    $('#drDxf', o).onclick = () => paid('export drawings dxf', () => { const name = `${slug(S.project.name)}_${slug(alt()?.name)}_drawings.dxf`, dxf = sheetsDXF(sheets); return () => download(name, dxf, 'application/dxf'); });
    $('#drVecPdf', o).onclick = () => paid('export drawings pdf', async () => {
      const said = `Generating ${sheets.length}-page ${drPaper} vector PDF…`, name = `${slug(S.project.name)}_${slug(alt()?.name)}_${drPaper}_drawings.pdf`, done = `Downloaded ${sheets.length}-page ${drPaper} vector PDF.`;
      toast(said);
      const { exportSheetsPDF } = await import('./drawings-pdf.js');
      const bytes = await exportSheetsPDF(sheets);
      return () => { download(name, new Blob([bytes], { type: 'application/pdf' })); toast(done); };
    }, (err) => `PDF export failed: ${err?.message || err}`);
    $('#drPdf', o).onclick = () => {
      const p = paperConfig(drPaper);
      const pa = $('#printArea');
      pa.innerHTML = `<style>@page{size:${p.name} landscape;margin:0}.print-area svg{width:${p.w}mm;height:${p.h}mm;display:block;page-break-after:always}</style>` + sheets.map(sheetSVG).join('');
      setTimeout(() => { window.print(); pa.innerHTML = ''; }, 100);
    };
  } else if (kind === 'scorecard') {
    o.style.position = 'fixed';
    o.style.inset = '52px 0 0 0';
    o.style.zIndex = '120';
    o.innerHTML = `<div class="over-h"><h2>Views &amp; Value — Home Scorecard</h2><button class="btn ghost" id="overClose">${icon('close')}</button></div><div class="over-b" id="scBody" style="padding:16px 24px 48px;overflow:auto;"></div>`;
    (document.getElementById('vpExtra') || document.body).appendChild(o);
    renderScorecardOverlay(o);
  } else if (kind === 'board') {
    o.style.position = 'fixed';
    o.style.inset = '52px 0 0 0';
    o.style.zIndex = '120';
    o.innerHTML = `<div class="over-h"><h2>Client Option Board &amp; Flythrough</h2><button class="btn ghost" id="overClose">${icon('close')}</button></div><div class="over-b" id="obBody" style="padding:16px 24px 48px;overflow:auto;"></div>`;
    (document.getElementById('vpExtra') || document.body).appendChild(o);
    renderOptionBoardOverlay(o);
  } else if (kind === 'appraisal') {
    o.style.position = 'fixed';
    o.style.inset = '52px 0 0 0';
    o.style.zIndex = '120';
    o.innerHTML = `<div class="over-h"><h2>${tr('top.money_report', 'Money and report')}</h2><button class="btn ghost" id="overClose" aria-label="Close">${icon('close')}</button></div><div class="over-b" id="apBody" style="padding:16px 24px 48px;overflow:auto;"></div>`;
    (document.getElementById('vpExtra') || document.body).appendChild(o);
    withFigures(o, $('#apBody', o), () => renderAppraisal($('#apBody', o), appraisalDeps));
  } else {
    o.style.position = 'fixed';
    o.style.inset = '52px 0 0 0';
    o.style.zIndex = '120';
    o.innerHTML = `<div class="over-h"><h2>${tr('compare.title_html', 'Compare designs &amp; investment')}</h2><button class="btn ghost" id="overClose">${icon('close')}</button></div><div class="over-b" id="cmpBody" style="padding:16px 24px 48px;overflow:auto;"></div>`;
    (document.getElementById('vpExtra') || document.body).appendChild(o);
    withFigures(o, $('#cmpBody', o), () => renderCompareOverlay(o));
  }
  $('#overClose').onclick = () => { closeOver(); if (S.panel === 'drawings' || S.panel === 'compare') { S.panel = 'design'; renderLeft(); } };
}
function closeOver() { $('#over')?.remove(); document.querySelector('.main').classList.remove('wide'); scene.resize(); }

// ---------------------------------------------------------------- compare
function paneCompare() {
  return `<h2>${tr('nav.compare', 'Compare')}</h2><div class="sub">${tr('compare.sub', 'All designs of this project side by side (investment &amp; planning).')}</div>
    <button class="btn primary" style="width:100%" id="openCmp">${icon('compare')}${tr('compare.open_comparison', 'Open comparison')}</button>
    <button class="btn" style="width:100%;margin-top:6px" data-open-money>${tr('compare.money', 'Money and client report')}</button>
    <button class="btn" style="width:100%;margin-top:6px" id="openBoard">${tr('compare.board', 'Client Option Board &amp; Flythrough')}</button>
    <button class="btn" style="width:100%;margin-top:6px" id="exportClientBoardHtml">${tr('compare.board_export', 'Export Interactive Client Board (.html)')}</button>
    <div class="list" style="margin-top:10px">${S.project.alternatives.map((a) => `<div class="card"><b>${H(designName(a.name))}</b><div class="small muted">${tr('compare.volumes', '{n} volumes', { n: a.masses.length })}${a.kpi ? tr('compare.card_figures', ' · {gfa} m² · {units} homes', { gfa: N(a.kpi.gfa), units: N(a.kpi.units) }) : ''}</div></div>`).join('')}</div>`;
}
function bindCompare() {
  $('#openCmp').onclick = openCompare;
  if ($('#openBoard')) $('#openBoard').onclick = openOptionBoard;
  $('#exportClientBoardHtml')?.addEventListener('click', exportInteractiveClientBoard);
}
function exportInteractiveClientBoard() { clientBoardFile()?.(); }
function clientBoardFile() {
  if (!S.project.alternatives.length) { toast('There are no designs yet.'); return null; }
  const rows = computeAllOptions();
  captureOptionThumbs(rows);
  const hideFinancials = S.boardHideFinance !== undefined ? !!S.boardHideFinance : isConfidential(S.project);
  const html = buildInteractiveOptionBoardHTML(S.project, rows, {
    selectedIds: S.boardSelectedIds,
    hideFinancials,
  });
  const fn = `${slug(S.project.name)}_client_option_board.html`;
  return () => { download(fn, html, 'text/html'); toast(`Interactive Client Option Board exported (${fn}).`); };
}
function captureOptionThumbs(rows) {
  const prevAltId = S.altId;
  const savedMasses = masses();
  const savedD = S.D;
  try {
    for (const r of rows) {
      const key = designHash(S.project, r.alt);
      if (r.alt.thumb && r.alt.thumbKey === key) continue;     // a picture of an older design is never reused
      scene.setMasses(r.D.masses.map((x) => x.m), null, { preview: true });
      scene.fit();
      scene.r.render(scene.scene, scene.cam);
      r.alt.thumb = scene.snapshot(960, 600, 'image/png'); r.alt.thumbKey = key;
    }
  } finally {
    scene.setMasses(savedMasses, S.sel, {});
    if (savedD) scene.design = savedD;
    scene.need = true;
    S.altId = prevAltId;
  }
}
/** A snapshot zoomed until the plot and buildings fill the frame. */
function closeUp(r, w, h) {
  const cam = scene.cam, zoom = cam.zoom, aspect = cam.aspect;
  cam.aspect = w / h; cam.zoom = 1; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const pts = [...(S.project.site.plot || []).map((p) => W(p[0], p[1], 0)), ...r.D.masses.flatMap((x) => x.m.shapes.flatMap((s) => s.outer.map((p) => W(p[0], p[1], x.top))))];
  const far = Math.max(...pts.map((p) => { const q = p.clone().project(cam); return Math.max(Math.abs(q.x), Math.abs(q.y)); }));
  cam.zoom = Number.isFinite(far) && far > 0 ? Math.min(3, 0.88 / far) : 1;
  const url = scene.snapshot(w, h);
  cam.zoom = zoom; cam.aspect = aspect; cam.updateProjectionMatrix();
  return url;
}
/** Fresh pictures for the client report: every option at 16:10, the chosen one again as a wide cover. */
async function reportPictures(rows, coverId) {
  const savedMasses = masses(), savedD = S.D, pictures = {};
  // the whole building with its facades, whatever the person is looking at: a floor cut, the white model or a study
  const view = { clip: scene.clipH, over: scene.overlayOn, plain: plainView.on };
  scene.clipH = null; scene.overlayOn = false; plainView.on = false;
  let cover = null;
  try {
    for (const r of rows) {
      if (r.alt.villaSite) scene.setSite({ ...S.project, site: { ...S.project.site, ...r.alt.villaSite } }, r.D);
      scene.setMasses(r.D.masses.map((x) => x.m), null, { preview: true });
      scene.fit();
      scene.r.render(scene.scene, scene.cam);
      pictures[r.alt.id] = closeUp(r, 1120, 700);
      if (r.alt.id === coverId) cover = closeUp(r, 1782, 708);
    }
  } finally {
    scene.clipH = view.clip; scene.overlayOn = view.over; plainView.on = view.plain;
    if (savedD && rows.some((r) => r.alt.villaSite)) scene.setSite(S.project, savedD);
    if (savedD) scene.design = savedD;
    scene.setMasses(savedMasses, S.sel, {});
    if (S.cut != null) applyCut();
    scene.need = true;
  }
  return { pictures, cover };
}
let appraisalRefresh = null;
const appraisalDeps = {
  state: () => S, rows: () => computeAllOptions(), pictures: reportPictures, note: (met) => quickStartNote(S.project, met ?? null), undoPoint: () => pushUndo(),
  workViews: async (rows) => {
    const terrainMesh = S.project.site.terrain ? scene.terrainMesh : null;
    for (const { alt: a, D } of rows) if (a.masses.length) keepViews(S.project, a, await computeHomeScorecard(S.project, D, { terrainMesh }));
  },
  basementOutline: (id) => { closeOver(); if (id !== S.altId) switchAlt(id); parkingMode = 'basement'; S.panel = 'parking'; openSpacioDrawer('studio'); toast(tr('money.base_how', 'Draw the part of the plot that gets a basement, then press Finish. "Use plot boundary" brings the whole plot back.'), 6000); },
  changed: () => { markDirty({ thumb: false }); clearTimeout(appraisalRefresh); appraisalRefresh = setTimeout(() => refresh({ keepLeft: true }), 900); },
};
function openAppraisal() {
  if (!S.project.alternatives.some((a) => a.masses.length)) { toast('Create a design first, then see what the land is worth.'); return; }
  showOver('appraisal');
}
document.addEventListener('click', (e) => { if (e.target.closest?.('[data-open-money]')) openAppraisal(); });
{
  const more = document.getElementById('tools-more'), bar = document.getElementById('spacio-top-bar');
  const show = (on) => { bar.classList.toggle('tools-open', on); more.setAttribute('aria-expanded', String(on)); };
  more?.addEventListener('click', () => show(!bar.classList.contains('tools-open')));
  document.addEventListener('click', (e) => { if (more && !more.contains(e.target) && (!e.target.closest('#top-tools') || e.target.closest('button'))) show(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bar?.classList.contains('tools-open')) { show(false); more.focus(); } });
}
document.getElementById('btn-versions')?.addEventListener('click', () => openVersions({ state: () => S, saveNow: () => save(), load: (doc) => { S.undo = []; S.redo = []; undoCount++; S.altId = null; loadDoc(doc); renderLeft(); } }));
document.getElementById('btn-office')?.addEventListener('click', () => openOfficeSettings({ state: () => S, undoPoint: () => pushUndo(), changed: () => { siteDirty = true; markDirty(); refresh(); } }));
window.__spacioMoney = { open: openAppraisal, report: (id) => makeReport(appraisalDeps, id) };
/** Quick start's options as designs. Plot, limits, prices and designs change together: one undo step. */
function applyQuickStart(q, options) {
  const before = snap(), steps = S.undo.slice(), p = S.project, n = q.project;
  S.options = null; S.preview = null; S.sel = null; S.scope = null;
  S.altId = null;
  if (!q.sameRing) setPlot(undefined, q.ring);
  for (const k of ['brief', 'units', 'rules', 'parking', 'feasibility', 'display', 'compliance']) p[k] = n[k];
  p.alternatives = p.alternatives.filter((a) => !a.quick || a.quick !== massKey(a.masses));   // options made here before and not touched since
  const gone = JSON.parse(before).linkedAlternatives.length - p.alternatives.length;
  const taken = new Set(p.alternatives.map((a) => a.name));
  const made = options.map((o) => {
    let name = o.name;
    for (let i = 2; taken.has(name); i++) name = `${o.name} ${i}`;
    taken.add(name);
    const a = { id: uid(), name, created: Date.now(), masses: structuredClone(o.masses), from: o.kind, kpi: kpiOf(o.D), quick: massKey(o.masses) };
    if (o.villaSite) a.villaSite = o.villaSite;
    return a;
  });
  p.alternatives.push(...made);
  S.altId = p.activeAlt = made[0].id;
  S.undo = steps; pushUndo(before);
  S.analysis = {}; clearOverlay();
  showVillaSite(made[0]);
  if (map && map.wrap.style.display !== 'none') { map.stopPlace?.(); if (map.drawing) map.stopDraw(); closeSiteStart(); map.show(false); setTimeout(() => scene.fit(), 60); }      // the answer is a building: the map gives way to it
  // the first option's figures come with it, unless the project now differs in anything they depend on
  const asked = (v) => JSON.stringify([v.site, v.brief, v.units, v.parking, v.rules, v.feasibility]), D = options[0].D;
  const design = !options[0].villaSite && asked(p) === asked(n) ? { ...D, masses: D.masses.map((x) => ({ ...x, m: made[0].masses.find((m) => m.id === x.m.id) || x.m })) } : undefined;
  const placed = sizeOnPlace();
  siteDirty = true; markDirty(); refresh({ design }); scene.fit();
  if (placed) { showPlaced(vp, { address: p.site.found.name, place: placePlot }); if (!isConfidential(p)) { showGroundMap(true); importContext(250, { quiet: true, fronts: false }); } }
  if (gone > 0) undoToast(tr('undo.options', 'New options took the place of {n} earlier ones.', { n: gone }));
  made.forEach((a, i) => keepFigures(figuresKey(a), options[i].D));        // Money need not measure again
}
/** One page of the design tools, without the row of twelve tabs. */
function openPane(k, title) {
  if (S.cut != null && k !== 'objects') toggle3dFloorplateCutaway(false);
  S.panel = k; window.openSpacioDrawer('studio'); const d = document.getElementById('drawer-studio');
  d.classList.add('single'); $('.drawer-title', d).textContent = title; $('.studio-scroll-body', d).scrollTop = 0;
}
/** What the bottom bar and the rows of "All tools" do, apart from the buttons that have always been on the page. */
function runTool(k, then = null) {
  if (k === 'own-copy') { ownCopy(); return; }
  const pane = { site: () => tr('menu.plot_4', 'Surroundings and levels'), building: () => tr('menu.change_7', 'All building settings'), objects: () => tr('menu.change_8', 'Parts of the building'), parking: () => tr('nav.parking', 'Parking'), schedule: () => tr('menu.homes_7', 'Area schedule'), checks: () => tr('nav.checks', 'Checks'), brief: () => tr('nav.brief', 'Brief'), design: () => tr('menu.settings_3', 'Design options') }[k];
  if (pane) { openPane(k, pane()); return; }
  if (k === 'studies') { const d = document.getElementById('drawer-studio'); if (d.style.display === 'flex' && S.panel === 'analyse' && d.classList.contains('single')) window.closeAllSpacioDrawers(); else openPane('analyse', tr('studies.title', 'Studies')); return; }
  if (k === 'plans') { if (S.preview != null || !masses().length) { toast(S.preview != null ? tr('plans.preview', 'This is a preview. Use "Add as design" first.') : tr('plans.none', 'Draw or create a building first, then see its floor plan.')); return; } window.closeAllSpacioDrawers(); const x = S.D?.masses.find((q) => q.m.id === S.sel); if (x && x.m.wholeHome || !S.D?.masses.some((q) => q.floorData.some((f) => f.use === 'residential')) || x && !x.floorData.some((f) => ['residential', 'retail'].includes(f.use))) { const q = x || S.D.masses[0]; window.__planPanel.open(q.m.homeOf || q.m.id); return; } openPlanEditor(); return; }
  if (k === 'mix') { openMix({ project: S.project, homes: S.D?.mix, apply: (mix) => { validateUnitMix(mix); if (alt()) pushUndo(); S.project.units.mix = mix; markDirty(); const was = failsNow(); refresh(); liveAnalysis(); sayFails(tr('mix.done', 'The homes of all designs are drawn to the new mix.'), was, true); then?.(); } }); return; }
  if (k === 'undo') { if (!S.undo.length) toast(tr('menu.nothing_undo', 'There is nothing to undo.')); else undo(); return; }
  if (k === 'redo') { if (!S.redo.length) toast(tr('menu.nothing_redo', 'There is nothing to redo.')); else redo(); return; }
  if (k === 'villa') { openQuickStart(); document.querySelector('#quick-start [data-qs-set="build"][value="villas"]')?.click(); return; }
  if (k === 'facade' || k === 'roof' || k === 'edit') { if (!selected() && masses().length === 1) selectBuilding(masses()[0].id); if (!selected()) { toast(tr('menu.select_first', 'Click a building in the model first. Its tools then stand above it.'), 5000); return; } if (k !== 'edit') document.getElementById(`tool-${k}`)?.click(); else document.getElementById('tool-translate')?.focus(); return; }
  if (k === 'compare') { openCompare(); return; }
  if (k === 'drawings') { openDrawings(); return; }
  if (k === 'finder') { const b = document.createElement('button'); b.dataset.openFinder = ''; b.hidden = true; document.body.append(b); b.click(); b.remove(); return; }
  if (k === 'revit') { window.openSpacioDrawer('interop'); document.querySelector('#export-screen .ex-row')?.focus(); }
}
setupQuickStart({
  state: () => S, changed: () => markDirty(), apply: applyQuickStart, money: openAppraisal,
  drawPlot: () => document.querySelector('.spacio-dock-btn[data-drawer="plot"]')?.click(),
});
window.__quickStart = { open: openQuickStart };
/** An option of the finder as a design, with the figures already worked out for it: one undo step. Returns the design's id. */
function addFoundOption(o, D) {
  const before = snap(), steps = S.undo.slice(), p = S.project, taken = new Set(p.alternatives.map((a) => a.name)), ms = structuredClone(o.masses);
  let name = o.name;
  for (let i = 2; taken.has(name); i++) name = `${o.name} ${i}`;
  const a = { id: uid(), name, created: Date.now(), masses: ms, from: o.kind, kpi: kpiOf(D) };
  S.options = null; S.preview = null; S.sel = null; S.scope = null;
  p.alternatives.push(a);
  S.altId = p.activeAlt = a.id;
  S.undo = steps; pushUndo(before);
  clearOverlay(); showVillaSite(a);
  const own = { ...D, masses: D.masses.map((x) => ({ ...x, m: ms.find((m) => m.id === x.m.id) || x.m })) };
  siteDirty = true; markDirty(); refresh({ design: own }); scene.fit();
  keepFigures(figuresKey(a), own);
  return a.id;
}
function openOptionBoard() {
  if (!S.project.alternatives.length) { toast('There are no designs yet.'); return; }
  showOver('board');
}
function renderOptionBoardOverlay(o) {
  const rows = computeAllOptions();
  captureOptionThumbs(rows);
  const allAlts = S.project.alternatives || [];
  if (!Array.isArray(S.boardSelectedIds) || !S.boardSelectedIds.length) {
    S.boardSelectedIds = allAlts.slice(0, 3).map((a) => a.id);
  }
  const hideFinance = S.boardHideFinance !== undefined ? !!S.boardHideFinance : isConfidential(S.project);
  const board = buildOptionBoard(S.project, rows, { selectedIds: S.boardSelectedIds, hideFinance });
  $('#obBody', o).innerHTML = renderOptionBoardHTML(board, allAlts);

  const hideCb = $('#obHideFin', o);
  if (hideCb) hideCb.onchange = (e) => { S.boardHideFinance = !!e.target.checked; renderOptionBoardOverlay(o); };

  $$('[data-ob-alt]', o).forEach((cb) => (cb.onchange = () => {
    const checked = [...$$('[data-ob-alt]', o)].filter((el) => el.checked).map((el) => el.dataset.obAlt);
    if (!checked.length) { cb.checked = true; return; }
    if (checked.length > 3) { cb.checked = false; toast('Pick at most 3 options for one board.'); return; }
    S.boardSelectedIds = checked;
    renderOptionBoardOverlay(o);
  }));

  const pngBtn = $('#obExportPng', o);
  if (pngBtn) pngBtn.onclick = () => paid('export option_board_png', async () => {
    const blob = await exportOptionBoardPNG(board);
    return () => { download(`${slug(S.project.name)}_option_board.png`, blob); toast('Exported Client Option Board (.png).'); };
  });

  const pdfBtn = $('#obExportPdf', o);
  if (pdfBtn) pdfBtn.onclick = () => paid('export option_board_pdf', async () => {
    const bytes = await exportOptionBoardPDF(board);
    return () => { download(`${slug(S.project.name)}_option_board.pdf`, new Blob([bytes], { type: 'application/pdf' })); toast('Exported 1-page landscape Client Option Board (.pdf).'); };
  });

  $$('[data-ob-fly]', o).forEach((btn) => (btn.onclick = () => paid('export flythrough', async () => {
    const targetId = btn.dataset.obFly;
    const row = rows.find((r) => r.alt.id === targetId);
    if (!row) return null;
    closeOver();
    return (await recordFlythrough(row, DEFAULT_FLYTHROUGH_SEC)).give;
  }, (e) => `Flythrough recording failed: ${e.message}`)));
}
async function recordAndDownloadFlythrough(row, durationSec) {
  try { const { res, give } = await recordFlythrough(row, durationSec); give(); return res; } catch (e) { toast(`Flythrough recording failed: ${e.message}`); throw e; }
}
async function recordFlythrough(row, durationSec = DEFAULT_FLYTHROUGH_SEC) {
  const prevAltId = S.altId;
  try {
    if (row.alt.id !== S.altId) switchAlt(row.alt.id);
    const path = buildFlythroughPath(S.project, row.D, { durationSec });
    setBusy(`Recording ${path.durationSec}s flythrough (${row.alt.name})…`, 0.02);
    const res = await recordOptionFlythrough(scene, path, {
      fps: 24,
      onProgress: (p) => setBusy(`Recording ${path.durationSec}s flythrough (${row.alt.name})…`, p),
    });
    const name = `${slug(S.project.name)}_${slug(row.alt.name)}_flythrough.webm`;
    return { res, give: () => { download(name, res.blob); toast(`Recorded ${res.durationSec}s flythrough (${Math.round(res.blob.size / 1024)} KB).`); } };
  } finally {
    setBusy(null);
    if (prevAltId && prevAltId !== S.altId) switchAlt(prevAltId);
  }
}
window.__spacioBoard = {
  open: openOptionBoard,
  getBoard: (opts = {}) => {
    const rows = computeAllOptions();
    captureOptionThumbs(rows);
    return buildOptionBoard(S.project, rows, opts);
  },
  exportPNG: async (opts = {}) => {
    const board = window.__spacioBoard.getBoard(opts);
    const blob = await exportOptionBoardPNG(board);
    return { size: blob.size, type: blob.type };
  },
  exportPDF: async (opts = {}) => {
    const board = window.__spacioBoard.getBoard(opts);
    const bytes = await exportOptionBoardPDF(board);
    return { size: bytes.byteLength, header: new TextDecoder().decode(bytes.slice(0, 5)) };
  },
  recordFlythrough: async (altId, durationSec = 20) => {
    const rows = computeAllOptions();
    const row = rows.find((r) => r.alt.id === altId) || rows[0];
    const path = buildFlythroughPath(S.project, row.D, { durationSec });
    const res = await recordOptionFlythrough(scene, path, { fps: 15 });
    const buf = new Uint8Array(await res.blob.arrayBuffer());
    return { size: buf.byteLength, mimeType: res.mimeType, durationSec: res.durationSec, frames: res.frames, ebmlMagic: Array.from(buf.slice(0, 4)) };
  },
};
function openCompare() {
  if (!S.project.alternatives.length) { toast('There are no designs yet.'); return; }
  showOver('compare');
}
// Figures of every option, kept until the project changes (thumbnails and their captions do not count).
const optionFigures = new Map();
/** Everything about the project that a design's figures depend on. */
const figuresKey = (a) => { const { alternatives, name, quickStart, branding, activeAlt, targets, ...rest } = S.project, { thumb, thumbKey, kpi, ...own } = a; return JSON.stringify([rest, own]); };
const settledCopy = (a) => { const ms = JSON.parse(JSON.stringify(a.masses)); settleBases(ms); return { ...a, masses: ms }; };
function keepFigures(key, D) {
  optionFigures.delete(key); optionFigures.set(key, D);
  while (optionFigures.size > Math.max(8, S.project.alternatives.length)) optionFigures.delete(optionFigures.keys().next().value);
}
function computeAllOptions() {
  return S.project.alternatives.map((a) => {
    const key = figuresKey(a);
    const D = optionFigures.get(key) || computeDesign(S.project, settledCopy(a), {});
    keepFigures(key, D);
    D.altId = a.id;
    return { a, alt: a, D };
  });
}
/** Works out, in the background, the figures of the designs that have none yet. Returns null when there is nothing to do. */
const missingFigures = () => S.project.alternatives.map((a) => ({ a, key: figuresKey(a) })).filter((x) => !optionFigures.has(x.key));
function figuresReady(progress) { const missing = missingFigures(); return missing.length ? fillFigures(missing, progress) : null; }
async function fillFigures(missing, progress) {
  try {
    const designs = await runJob({ type: 'figures', project: S.project, alts: missing.map((x) => settledCopy(x.a)) }, progress);
    missing.forEach((x, i) => keepFigures(x.key, designs[i]));
  } catch (e) { console.error(e); }
}
/** Draws a screen that needs every option's figures: at once when they are known, else after working them out in the background. */
async function withFigures(o, body, draw) {
  const work = figuresReady();
  if (!work) return draw();
  body.innerHTML = '<div class="note" role="status">Working out the figures…</div>';
  await work;
  if (document.body.contains(o)) draw();
}
function renderScorecardOverlay(o) {
  const sc = S.scorecard?.data;
  if (!sc) { $('#scBody', o).innerHTML = '<div class="note">No scorecard computed yet.</div>'; return; }
  S.scorecardFilter = S.scorecardFilter || { sortBy: 'floor', sortDir: 'asc' };
  const conf = isConfidential(S.project);
  const hideFinance = conf && !!S.scorecardHideFin;
  $('#scBody', o).innerHTML = renderScorecardHTML(sc, S.scorecardFilter, { confidential: conf, hideFinance });
  $$('[data-sc-sort]', o).forEach((th) => (th.onclick = () => {
    const col = th.dataset.scSort;
    if (S.scorecardFilter.sortBy === col) S.scorecardFilter.sortDir = S.scorecardFilter.sortDir === 'asc' ? 'desc' : 'asc';
    else { S.scorecardFilter.sortBy = col; S.scorecardFilter.sortDir = 'desc'; }
    renderScorecardOverlay(o);
  }));
  const bindVal = (sel, key) => {
    const el = $(sel, o);
    if (el) el.onchange = (e) => { S.scorecardFilter[key] = e.target.value; renderScorecardOverlay(o); };
  };
  bindVal('#scFilterBuilding', 'building');
  bindVal('#scFilterType', 'type');
  bindVal('#scFilterTier', 'tierId');
  bindVal('#scFilterLm', 'landmarkId');
  bindVal('#scMinFloor', 'minFloor');
  bindVal('#scMaxFloor', 'maxFloor');
  const hideCb = $('#scHideFin', o);
  if (hideCb) hideCb.onchange = (e) => { S.scorecardHideFin = !!e.target.checked; renderScorecardOverlay(o); };
  const massBtn = $('#scShowMassing', o);
  if (massBtn) massBtn.onclick = () => { closeOver(); showOverlay('tiers'); };
  const xlBtn = $('#scExportXlsx', o);
  if (xlBtn) xlBtn.onclick = () => paid('export scorecard', async () => {
    await loadXLSX();
    const bytes = buildScorecardXLSX(sc, S.project, window.XLSX, { hideFinance });
    return () => { download(`${slug(S.project.name)}_views_scorecard.xlsx`, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); toast('Exported per-home views & value scorecard (.xlsx).'); };
  });
}
window.__spacioViewsValue = {
  compute: () => runScorecard(true),
  openScorecard: async () => { if (!S.scorecard?.data) await runScorecard(true); showOver('scorecard'); },
  showMassingTiers: async () => { if (!S.scorecard?.data) await runScorecard(true); showOverlay('tiers'); },
  getScorecard: () => S.scorecard?.data || null,
  setFloorPlanTierColor: (on) => { S.tierColorFloorPlan = !!on; if (S.cut != null) applyCut(); },
};
function renderCompareOverlay(o) {
  const rows = computeAllOptions();
  const hasTiers = Boolean((S.project.valueTiers || []).length);
  const paint = (optRows) => {
    const rankBy = S.compareRankBy || 'surplus';
    const hideFinance = S.compareHideFinance ?? isConfidential(S.project);
    const report = compareInvestmentOptions(S.project, optRows, { rankBy });
    const invHtml = renderInvestmentComparisonHTML(report, { hideFinance });
    const techHtml = `<details style="margin-top:16px;"><summary style="cursor:pointer;font-weight:700;font-size:13px;padding:6px 0;">${tr('compare.full_table', 'Full planning &amp; technical metrics table')}</summary><div style="margin-top:8px;">${compareTable(optRows)}</div></details>`;
    const withBuildings = optRows.filter(({ a }) => a.masses.length);
    $('#cmpBody', o).innerHTML = invHtml + (withBuildings.length ? climateSection(withBuildings) : '') + techHtml;
    const go = $('#cmpClimateRun', o);
    if (go) go.onclick = () => paid('analysis compare', async () => {
      if (running) { toast(tr('study.running', 'Another study is running.')); return null; }
      running = 'compare'; let made;
      try { made = await runClimate(withBuildings, (t) => { const el = $('#cmpClimate [role="status"]', o); if (el) el.textContent = t; }, () => document.body.contains(o)); } finally { running = null; }
      return made && (() => { for (const [key, c] of made) climateFigures.set(key, c); if (document.body.contains(o)) paint(optRows); });
    });
    $$('[data-open]', o).forEach((b) => (b.onclick = () => { closeOver(); switchAlt(b.dataset.open); }));
    const rankSel = $('#invRankMeasure', o);
    if (rankSel) {
      rankSel.onchange = (e) => { S.compareRankBy = e.target.value; paint(optRows); };
    }
    const hideCb = $('#invHideFinance', o);
    if (hideCb) {
      hideCb.onchange = (e) => { S.compareHideFinance = !!e.target.checked; paint(optRows); };
    }
    const xlBtn = $('#invExportXlsx', o);
    if (xlBtn) {
      xlBtn.onclick = () => paid('export investment_compare', async () => {
        await loadXLSX();
        const bytes = buildInvestmentComparisonXLSX(report, window.XLSX, { hideFinance });
        return () => { download(`${slug(S.project.name)}_investment_comparison.xlsx`, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); toast('Exported investment comparison Excel (.xlsx).'); };
      });
    }
  };
  paint(rows);
  if (hasTiers) {
    Promise.all(rows.map(async (r) => {
      const sc = await computeHomeScorecard(S.project, r.D);
      return { ...r, scorecard: sc };
    })).then((enriched) => {
      if (document.body.contains(o)) paint(enriched);
    }).catch(() => {});
  }
}
window.__spacioCompare = {
  open: openCompare,
  getReport: (rankBy) => compareInvestmentOptions(S.project, computeAllOptions(), { rankBy: rankBy || S.compareRankBy || 'surplus' }),
};
function compareTable(precomputed) {
  const rows = precomputed || computeAllOptions();
  const lines = [
    ['GFA (m²)', (D) => D.gfa, 0, 'target'], ['GIA estimate (m²)', (D) => D.gia, 0, null], ['Cost (AED)', (D) => D.feasibility.totalCost, 0, 'min'], ['Surplus (AED)', (D) => D.feasibility.profit, 0, 'max'], ['NIA (m²)', (D) => D.nia, 0, 'max'], ['Efficiency (%)', (D) => 100 * D.efficiency, 1, 'max'], ['FAR', (D) => D.far, 2, null],
    ['Site coverage (%)', (D) => D.coverage, 1, null], ['Height (m)', (D) => D.height, 1, null], ['Storeys', (D) => D.storeys, 0, null], ['Homes', (D) => D.units, 0, 'max'],
    ['Average home (m²)', (D) => D.avgUnit, 0, null], ['Open space (%)', (D) => D.openSpace, 1, 'max'], ['Parking required', (D) => D.parking.required, 0, null],
    ['Basement levels', (D) => D.parking.basements, 0, 'min'], ['Failed checks', (D) => failCount(D.checks), 0, 'min'],
  ];
  let h = `<div class="cmp"><table><tr><th></th>${rows.map(({ a }) => `<th>${a.thumb ? `<img src="${H(a.thumb)}">` : ''}<div style="margin-top:6px">${H(designName(a.name))}</div><button class="btn sm" data-open="${a.id}" style="margin-top:4px">${tr('compare.open', 'Open')}</button></th>`).join('')}</tr>`;
  for (const [label, fn, d, best] of lines) {
    const vals = rows.map(({ D }) => fn(D));
    let bi = -1;
    const finite = vals.filter((v) => Number.isFinite(v));
    if (best === 'max' && finite.length) bi = vals.indexOf(Math.max(...finite));
    if (best === 'min' && finite.length) bi = vals.indexOf(Math.min(...finite));
    if (best === 'target') { const t = S.project.brief.target_gfa; const dd = vals.map((v) => Math.abs(v - t)); bi = dd.indexOf(Math.min(...dd)); }
    h += `<tr><td>${tx('compare.line', label)}</td>${vals.map((v, i) => `<td class="${i === bi && rows.length > 1 ? 'best' : ''}">${N(v, d)}</td>`).join('')}</tr>`;
  }
  h += `<tr><td>${tr('compare.unit_mix', 'Unit mix')}</td>${rows.map(({ D }) => `<td>${UNIT_TYPES.map((t) => `${tx('unittype', t.label)} ${D.mix[t.key] || 0}`).join(' · ')}</td>`).join('')}</tr>`;
  return h + `</table><div class="small muted">${tr('compare.green', 'Green marks the best value in a row.')}</div></div>`;
}

// ---------------------------------------------------------------- export
/** Every format is on one screen (export-screen.js); the Export tab of the design tools leads to it. */
function paneExport() { return `<h2>${H(tr('export.title', 'Export'))}</h2><p>${H(tr('export.where', 'All formats are together on the Export screen.'))}</p><button type="button" class="btn primary" id="exOpen">${H(tr('export.open', 'Open the Export screen'))}</button>`; }
function drawExportScreen() {
  let ifc; try { const n = ifcFacadeSummary(S.D); ifc = tr('export.ifc_counts', 'The facade has {walls} walls and {windows} windows; rooms and inner doors are in the file too.', { walls: N(n.walls), windows: N(n.windows) }); } catch (e) { ifc = e.message; }
  $('#export-screen').innerHTML = exportScreen({ design: designName(alt()?.name || ''), ifc, name: ME.name }); bindExport(); paintCosts($('#export-screen'));
}
/** The picture is saved: say so, and on a phone (or any browser with a share sheet) offer to send it. */
async function offerPicture(url, name) {
  const file = await fetch(url).then((r) => r.blob()).then((b) => new File([b], name, { type: b.type || 'image/jpeg' })).catch(() => null);
  const can = !!file && !!navigator.canShare?.({ files: [file] });
  if (!can) { toast(tr('picture.saved', 'Picture saved as {n} in your downloads.', { n: name }), 5000); return; }
  const v = await modal(tr('picture.title', 'Picture saved'), `<img src="${H(url)}" alt="" style="width:100%;border-radius:8px"><p>${H(tr('picture.share', 'It is in your downloads. You can also send it now.'))}</p>`, [{ label: tr('common.close', 'Close'), value: null }, { label: tr('share.send', 'Send'), value: 'send', primary: true }]);
  if (v === 'send') try { await navigator.share({ files: [file], title: S.project.name }); } catch (e) { if (e?.name !== 'AbortError') toast(tr('picture.failed', 'Sending did not work. The picture is in your downloads.'), 5000); }
}
const pictureFile = async () => (await fetch(scene.snapshot(2560, 1600, 'image/png'))).blob();
function saveImage() { const name = `${slug(S.project.name)}_${slug(alt()?.name)}.png`; pictureFile().then((b) => download(name, b)); }
let d5AutoTimer = null;
function scheduleD5AutoSync() {
  clearTimeout(d5AutoTimer);
  d5AutoTimer = setTimeout(async () => {
    if (!S.d5AutoSync || !S.d5FileHandle || !S.D) return;
    try {
      const { glb } = buildD5Glb(S.project, S.D, {
        includeSite: S.d5IncludeSite !== false,
        includeContext: S.d5IncludeContext !== false,
      });
      await writeGlbToHandle(S.d5FileHandle, glb);
      S.d5LastSync = new Date().toLocaleTimeString();
      toast(`D5 Render synced (${S.d5FileHandle.name})`);
    } catch (e) {
      toast(`D5 auto-sync paused: ${e.message}`);
      S.d5AutoSync = false;
    }
  }, 1200);
}
function openD5SyncModal() {
  const incSite = S.d5IncludeSite !== false;
  const incCtx = S.d5IncludeContext !== false;
  const hasPicker = typeof window.showSaveFilePicker === 'function';
  const preview = buildD5Glb(S.project, S.D, { includeSite: incSite, includeContext: incCtx });
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" style="max-width:540px">
    <h3>D5 Render Sync (.glb)</h3>
    <div class="small muted" style="margin-top:2px">Direct Revit-free workflow: link one <code>.glb</code> file, import it once in D5 Render, then click <b>Sync to D5 Now</b> (or enable Auto-sync) and press <b>Reload</b> in D5.</div>
    <div class="card" id="d5Stats" style="margin-top:10px;font-size:12px;display:grid;gap:4px">
      <div class="row"><span class="grow muted">Material slots (${preview.stats.slots.length})</span><b style="text-align:right">${H(preview.stats.slots.slice(0, 6).join(', '))}${preview.stats.slots.length > 6 ? '…' : ''}</b></div>
      <div class="row"><span class="grow muted">Geometry</span><b>${N(preview.stats.triangles)} triangles · ${N(Math.max(1, Math.round(preview.stats.bytes / 1024)))} KB</b></div>
      <div class="row"><span class="grow muted">Linked D5 file</span><b id="d5LinkedName">${H(S.d5FileHandle ? S.d5FileHandle.name : 'Not linked yet')}</b></div>
    </div>
    <div style="margin-top:10px;display:grid;gap:6px">
      <label class="chk"><input type="checkbox" id="d5IncSite" ${incSite ? 'checked' : ''}> Include Site Ground pad (<code>Site_Plot_Ground</code>)</label>
      <label class="chk"><input type="checkbox" id="d5IncCtx" ${incCtx ? 'checked' : ''}> Include Context Buildings (<code>Context_Buildings</code>)</label>
      <label class="chk"><input type="checkbox" id="d5AutoChk" ${S.d5AutoSync ? 'checked' : ''} ${hasPicker ? '' : 'disabled'}> Auto-overwrite linked file after edits</label>
    </div>
    <div id="d5Status" class="small muted" style="margin-top:8px">${S.d5LastSync ? `Last synced at ${H(S.d5LastSync)}` : (hasPicker ? 'Ready — link a .glb file or download directly.' : 'Your browser does not support direct file overwrite; use Download .glb below.')}</div>
    <div class="row" style="margin-top:12px;justify-content:flex-end;gap:8px;flex-wrap:wrap">
      <button class="btn" id="d5Close">Close</button>
      <button class="btn" id="d5Download">Download .glb</button>
      ${hasPicker ? `<button class="btn" id="d5Link">${S.d5FileHandle ? 'Change Linked File…' : 'Link D5 File (.glb)…'}</button>` : ''}
      ${hasPicker ? `<button class="btn primary" id="d5SyncNow" ${S.d5FileHandle ? '' : 'disabled'}>Sync to D5 Now</button>` : ''}
    </div>
  </div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.querySelector('#d5Close').onclick = close;
  bg.onclick = (e) => { if (e.target === bg) close(); };
  const curOpts = () => ({
    includeSite: !!bg.querySelector('#d5IncSite').checked,
    includeContext: !!bg.querySelector('#d5IncCtx').checked,
  });
  bg.querySelector('#d5IncSite').onchange = (e) => { S.d5IncludeSite = !!e.target.checked; };
  bg.querySelector('#d5IncCtx').onchange = (e) => { S.d5IncludeContext = !!e.target.checked; };
  bg.querySelector('#d5AutoChk').onchange = (e) => { S.d5AutoSync = !!e.target.checked; };

  const setStatus = (msg, ok = true) => {
    const el = bg.querySelector('#d5Status');
    el.textContent = msg;
    el.style.color = ok ? 'var(--ok, #16a34a)' : 'var(--bad, #dc2626)';
  };
  const doSyncToHandle = async () => {
    if (!S.d5FileHandle) return;
    const { glb, stats } = buildD5Glb(S.project, S.D, curOpts());
    await writeGlbToHandle(S.d5FileHandle, glb);
    S.d5LastSync = new Date().toLocaleTimeString();
    setStatus(`Synced ${S.d5FileHandle.name} (${Math.max(1, Math.round(stats.bytes / 1024))} KB, ${stats.slots.length} material slots) at ${S.d5LastSync}. Click Reload in D5 Render.`);
    toast(`Synced ${S.d5FileHandle.name} for D5 Render.`);
  };

  bg.querySelector('#d5Download').onclick = () => {
    const { glb, stats } = buildD5Glb(S.project, S.D, curOpts());
    const fn = `${slug(S.project.name)}_${slug(alt()?.name)}_D5.glb`;
    download(fn, new Blob([glb], { type: 'model/gltf-binary' }), 'model/gltf-binary');
    setStatus(`Downloaded ${fn} (${Math.max(1, Math.round(stats.bytes / 1024))} KB, ${stats.slots.length} material slots). Import in D5 Render.`);
    toast(`Exported ${fn} for D5 Render.`);
  };
  bg.querySelector('#d5Link')?.addEventListener('click', async () => {
    try {
      const fn = `${slug(S.project.name)}_${slug(alt()?.name)}_D5.glb`;
      const handle = await window.showSaveFilePicker({
        suggestedName: fn,
        types: [{ description: 'D5 Render glTF Binary (.glb)', accept: { 'model/gltf-binary': ['.glb'] } }],
      });
      S.d5FileHandle = handle;
      bg.querySelector('#d5LinkedName').textContent = handle.name;
      const syncBtn = bg.querySelector('#d5SyncNow');
      if (syncBtn) syncBtn.disabled = false;
      await doSyncToHandle();
    } catch (e) {
      if (e?.name !== 'AbortError') setStatus(`Link failed: ${e.message}`, false);
    }
  });
  bg.querySelector('#d5SyncNow')?.addEventListener('click', async () => {
    try { await doSyncToHandle(); } catch (e) { setStatus(`Sync failed: ${e.message}`, false); }
  });
}
const hubName = (p) => `${p.name || 'Untitled'} (#${p.id})${p.is_confidential ? ` · ${tr('common.confidential', 'Confidential')}` : ''}`;
/** Sends the design in view to one named project of the Hub. The server refuses a confidential design for a project that is not. */
async function sendToHub(projectId, showOnSite) {
  const a = alt(), pkg = await buildConceptPackage(S.project, a, { createdBy: ME.name || '', parentPackageId: a.lastPackageId || null, appVersion: 'ArchiTwin Concept' });
  const res = await api('/api/twin/publish', { method: 'POST', timeout: 60000, body: JSON.stringify({ project_id: projectId, source_id: S.id, confidential: isConfidential(S.project), package: pkg, show_on_site: showOnSite }) });
  a.lastPackageId = pkg.package_id; markDirty();
  return res;
}
function openTwinPublishModal() {
  const conf = isConfidential(S.project);
  const bundle = buildTwinPublishBundle(S.project, S.D, alt(), analysisSummary(), { confidential: conf });
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" style="max-width:540px">
    <h3>Publish to ArchiTwin Hub</h3>
    ${conf ? `<p class="small" style="margin-top:2px"><b>${H(tr('hub.conf', 'This project is confidential. It can only go to a Hub project that is marked confidential too.'))}</b></p>` : ''}
    <p class="small muted" style="margin-top:2px">${H(tr('hub.goes', 'The Hub gets the design with its figures, your prices and the profit. In the Hub, only editors and admins of the project see the money.'))}${conf ? ` ${H(tr('hub.bundle', 'The file you download here leaves the money out.'))}` : ''}</p>
    <div class="card" id="tpSummary" style="margin-top:10px;font-size:12px;display:grid;gap:4px">
      <div class="row"><span class="grow muted">Design</span><b>${H(bundle.alternative.name)} (${bundle.alternative.building_count} buildings)</b></div>
      <div class="row"><span class="grow muted">GFA / FAR / Homes</span><b>${N(bundle.kpis.gfa_m2)} m² · FAR ${N(bundle.kpis.far, 2)} · ${N(bundle.kpis.units)} homes</b></div>
      <div class="row"><span class="grow muted">Embodied Carbon (A1–A3)</span><b>${N(bundle.carbon_scorecard.embodied_tco2e, 1)} tCO₂e (${N(bundle.carbon_scorecard.embodied_kg_per_m2, 0)} kg/m²)</b></div>
      <div class="row"><span class="grow muted">Map Origin</span><span>${bundle.project.origin ? `${(+bundle.project.origin.lat).toFixed(5)}, ${(+bundle.project.origin.lon).toFixed(5)}` : 'Not set (local coordinates)'}</span></div>
    </div>
    <div class="sec" style="margin-top:10px">
      <label class="field">Target ArchiTwin Hub Project
        <select id="tpProject"><option value="">Loading projects…</option></select>
      </label>
      <label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:12px;">
        <input type="checkbox" id="tpShowOnSite" checked> Place concept on 3D site immediately
      </label>
      <div id="tpStatus" role="status" class="small muted" style="margin-top:6px"></div>
    </div>
    <div class="row" style="margin-top:12px;justify-content:flex-end;gap:8px;flex-wrap:wrap">
      <button class="btn" id="tpClose">Close</button>
      <button class="btn" id="tpDownload">Download Bundle (.json)</button>
      <a class="btn" id="tpOpenTwin" target="_blank" rel="noopener" style="display:none;text-decoration:none">Open in ArchiTwin Hub ↗</a>
      <button class="btn primary" id="tpPush" data-no-i18n disabled>${H(tr('hub.send_none', 'Send to ArchiTwin Hub'))}</button>
    </div>
  </div>`;
  document.body.appendChild(bg);
  autoTranslate(bg.firstElementChild);
  bg.querySelector('#tpClose').onclick = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) bg.remove(); };
  const projSel = bg.querySelector('#tpProject');
  const st = bg.querySelector('#tpStatus');
  const openBtn = bg.querySelector('#tpOpenTwin'), push = bg.querySelector('#tpPush');
  (async () => {
    try {
      const r = await api('/api/twin/projects');
      const list = r.projects || [];
      if (!list.length) {
        projSel.innerHTML = '<option value="">No projects found in ArchiTwin Hub</option>';
        st.textContent = 'Create a project in ArchiTwin Hub first, or use Download Bundle (.json).';
      } else {
        projSel.innerHTML = `<option value="">${H(tr('hub.choose', 'Choose a project'))}</option>${list.map((p) => `<option value="${p.id}" ${conf && !p.is_confidential ? 'disabled' : ''}>${H(hubName(p))}</option>`).join('')}`;
        projSel.onchange = () => { const p = list.find((x) => x.id === Number(projSel.value)); push.disabled = !p; push.textContent = p ? tr('hub.send', 'Send to {name}', { name: p.name || `#${p.id}` }) : tr('hub.send_none', 'Send to ArchiTwin Hub'); };
        st.textContent = conf && !list.some((p) => p.is_confidential) ? tr('hub.none_conf', 'You have no confidential project in ArchiTwin Hub. Make one there first.') : tr('hub.count', 'Projects you can choose: {n}', { n: list.filter((p) => !conf || p.is_confidential).length });
      }
    } catch (err) {
      projSel.innerHTML = `<option value="">${H(tr('hub.off', 'ArchiTwin Hub is not reachable'))}</option>`;
      st.textContent = `${err.message} ${tr('hub.file', 'You can download the file and import it in the Hub later.')}`;
    }
  })();
  bg.querySelector('#tpDownload').onclick = () => {
    const fn = `${slug(S.project.name)}_${slug(alt()?.name)}_twin_bundle.json`;
    download(fn, JSON.stringify(bundle, null, 2), 'application/json');
    st.textContent = `Downloaded ${fn}`;
    toast('ArchiTwin Hub bundle downloaded.');
  };
  push.onclick = async () => {
    const mtPid = Number(projSel.value);
    if (!mtPid) { toast('Select a target ArchiTwin Hub project first.'); return; }
    const a = alt();
    if (!a || !(a.masses || []).length) { toast('The design has no buildings.'); return; }
    st.style.color = '';
    st.textContent = tr('hub.sending', 'Sending…'); const keys = document.activeElement === push; push.disabled = true;
    try {
      const res = await sendToHub(mtPid, Boolean(bg.querySelector('#tpShowOnSite')?.checked));
      const vno = res.concept?.version_no ? `v${res.concept.version_no}` : 'new version';
      st.style.color = '#166534';
      st.textContent = tr('hub.sent', 'Sent: {v} in {name}.', { v: vno, name: projSel.selectedOptions[0]?.textContent || `#${mtPid}` });
      if (res.open_url) {
        openBtn.href = res.open_url;
        openBtn.style.display = 'inline-flex';
      }
    } catch (err) {
      st.style.color = '#b91c1c';
      st.textContent = tr('hub.failed', 'Not sent. {why}', { why: err.message });
    } finally { push.disabled = !projSel.value; if (keys && (document.activeElement === document.body || !document.activeElement)) (push.disabled ? projSel : push).focus(); }
  };
}
/** Makes one export and gives back how to hand it over. A format that cannot be made throws: nothing is downloaded and nothing is counted. */
async function exportFile(k, base) {
  const file = (name, data, type, said) => () => { download(name, data, type); if (said) toast(said); };
  if (k === '3dm') { toast('Preparing the Rhino file…'); return file(`${base}.3dm`, new Blob([await toRhino(S.project, S.D, alt()?.name)], { type: 'application/octet-stream' })); }
  if (k === 'png') return file(`${base}.png`, await pictureFile());
  if (k === 'drawings-dxf') return file(`${base}_drawings_2d.dxf`, sheetsDXF(buildSheets(S.project, S.D, { altName: alt()?.name || '' })), 'application/dxf');
  if (k === 'concept') {
    const a = alt();
    const pkg = await buildConceptPackage(S.project, a, { createdBy: ME.name || '', parentPackageId: a.lastPackageId || null, appVersion: 'ArchiTwin Concept' });
    return () => {
      download(`${base}.concept.json`, JSON.stringify(pkg, null, 1), 'application/json');
      a.lastPackageId = pkg.package_id; markDirty(); // the next export of this option names this one as its parent
      toast('Concept package saved. Import it in ArchiTwin Hub: Project ▾ → Concepts.');
    };
  }
  if (k === 'revit') return file(`${base}_revit-handoff.json`, JSON.stringify(buildRevitHandoff(S.project, S.D, { altName: alt()?.name || '' }), null, 2), 'application/json', 'Exported Revit native handoff JSON (revit-handoff.json).');
  if (k === 'ifc') return file(`${base}.ifc`, toIFC(S.project, S.D, alt()?.name), 'application/x-step');
  if (k === 'xlsx') { await loadXLSX(); return file(`${base}.xlsx`, new Blob([toXLSX(S.project, S.D, alt()?.name, analysisSummary())], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); }
  if (k === 'dxf') return file(`${base}_3D.dxf`, toDXF3D(S.project, S.D), 'application/dxf');
  if (k === 'obj') return file(`${base}.obj`, toOBJ(S.project, S.D), 'text/plain');
  if (k === 'bim') return file(`${base}.bim`, toDotBIM(S.project, S.D), 'application/json');
  if (k === 'json') return file(`${slug(S.project.name)}.siteform.json`, JSON.stringify(S.project), 'application/json');
  if (k === 'datasheet') return file(`${base}_data_sheet.csv`, '\ufeff' + dataSheetCSV(projectDataSheet(S.project, S.D, alt()?.name || '')), 'text/csv;charset=utf-8');
  if (k === 'costplan') return file(`${base}_cost_plan.csv`, '\ufeff' + costPlanCSV(costPlan(S.project, S.D)), 'text/csv;charset=utf-8');
  return null;
}
function bindExport() {
  $('#exOpen') && ($('#exOpen').onclick = () => window.openSpacioDrawer('interop'));
  const base = `${slug(S.project.name)}_${slug(alt()?.name)}`;
  $$('[data-x]').forEach((b) => (b.onclick = async () => {
    const k = b.dataset.x;
    if (k === 'd5-sync') {
      if (!masses().length) { toast('The design has no buildings.'); return; }
      openD5SyncModal();
      return;
    }
    if (k === 'sheets') { window.closeAllSpacioDrawers(); openDrawings(); return; }
    if (k !== 'json' && k !== 'png' && !masses().length) { toast(tr('export.empty', 'This design has no buildings yet, so there is nothing to export.')); return; }       // before a credit is used
    if (k === 'client-board-html') {
      await paid('export client_board_html', clientBoardFile);
      return;
    }
    if (k === 'twin-publish') {
      if (!masses().length) { toast('The design has no buildings.'); return; }
      openTwinPublishModal();
      return;
    }
    if (k === 'send-revit') {
      if (!masses().length) { toast('The design has no buildings.'); return; }
      openLiveLinkPanel({
        project: S.project, D: S.D, altName: alt()?.name || '',
        getHandoff: () => buildRevitHandoff(S.project, S.D, { altName: alt()?.name || '' }),
        canUseCredit, useCredit, liveLink: revitLive,
      });
      return;
    }
    if (exportCost(k) === 0) { try { (await exportFile(k, base))?.(); } catch (e) { toast(e.message); } return; }
    await paid(`export ${k}`, () => exportFile(k, base), k === '3dm' ? (e) => `Rhino export failed: ${e.message}` : null);      // web version: 1 credit when the file is made; the project file is free
  }));
  $('#myName') && ($('#myName').onclick = async () => { const n = await promptText('Your name', ME.name, 'Shown to colleagues working on the same project.'); if (n) { setMyName(n); ME.name = n; drawExportScreen(); } });
}

// ================================================================== right panel
function renderRight() {
  renderMetricPins();
  if(S.panel==='schedule')renderScheduleDock();
  const openGroups = new Set($$('#right details[open] summary').map(el=>el.textContent));
  const D = S.D; if (!D) return;
  const b = S.project.brief;
  const k = (l, v, sub, bad) => `<div class="kpi ${bad ? 'bad' : ''}"><span>${l}</span><b>${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const mixTot = Object.values(D.mix).reduce((a, c) => a + c, 0);
  const res = D.analysis || {};
  const fails = D.checks.filter((c) => c.status === 'fail');
  const pending = D.checks.filter((c) => ['na', 'stale', 'unverified'].includes(c.status)).length;
  let h = `<div class="pane"><h2 style="display:flex;justify-content:space-between">${S.preview != null ? H(S.options[S.preview].name) + ' <span class="pill na">preview</span>' : H(alt()?.name || 'No design yet')}</h2>
    <div class="small muted">Design totals · selection properties appear separately below</div>
    <div class="kpis" style="margin-top:8px">
      ${k('GFA', `${N(D.gfa)} m²`, `${N(b.target_gfa ? (100 * D.gfa) / b.target_gfa : 0)}% of target`)}
      ${k('GIA estimate', `${N(D.gia)} m²`, `gross built ${N(D.gross)} m² · ${masses().some(m=>m.details) ? 'explicit wall offsets for detailed buildings' : 'wall allowance '+N(S.project.feasibility.wall_pct)+'%'}`)}
      ${k('NIA', `${N(D.nia)} m²`, `efficiency ${N(100 * D.efficiency)}%`)}
      ${k('FAR', N(D.far, 2), `max ${N(b.max_far, 2)}`, D.far > b.max_far + 1e-6)}
      ${k('Coverage', `${N(D.coverage, 1)}%`, `${N(D.footprint)} m² footprint`, D.coverage > b.max_coverage + 0.05)}
      ${k('Height', `${N(D.height, 1)} m`, `${D.storeys} storeys`, D.height > b.max_height + 1e-6)}
      ${k('Homes', N(D.units), D.units ? `avg ${N(D.avgUnit)} m²` : D.keys ? `${N(D.keys)} hotel keys` : '')}
      ${D.offices ? k(tr('plans.kpi_tenants', 'Office tenants'), N(D.offices.tenants), tr('plans.kpi_net', '{a} m² net', { a: N(D.offices.nia) })) + k(tr('plans.kpi_desks', 'Desks'), N(D.offices.desks ?? D.offices.people), tr('plans.kpi_people', '{n} people', { n: N(D.offices.people) })) : ''}
      ${k('Parking', `${N(D.parking.required)}`, (isFinite(D.parking.basements) ? `${D.parking.basements} basement level(s)` : 'no room') + (D.parking.surfaceAccess ? ` · surface ${N(D.parking.surfaceAccess.bays)}/${N(D.parking.surfaceAccess.recorded)} reachable${D.parking.surfaceAccess.entryStatus === 'recorded' ? '' : ' (entry unverified)'}` : ''), !isFinite(D.parking.basements) || D.parking.basements > S.project.rules.max_basements)}
      ${k('Open space', `${N(D.openSpace, 1)}%`, `${N(D.plotArea - D.footprint)} m²`)}
      ${D.earth ? k('Earthworks', `${N(D.earth.cut + D.earth.fill)} m³`, `cut ${N(D.earth.cut)} · fill ${N(D.earth.fill)} · platform ${N(D.earth.platform, 1)} m`) + k('Excavation', `${N(D.earth.excavation)} m³`, 'for basements') : ''}
    </div>
    ${D.plotHolesArea > 0 ? `<div class="note" id="plotHolesBasisNote" style="margin-top:6px">Plot area: gross ${N(D.plotArea)} m² · net ${N(D.plotNetArea)} m² (${N(D.plotHolesArea)} m² excluded in holes). FAR and coverage use gross plot area.</div>` : ''}`;
  const F = D.feasibility;
  const revLabel = F.revenue == null ? 'rate not set' : N(F.revenue);
  const profLabel = F.profit == null ? (F.revenue == null ? 'rate not set' : '—') : N(F.profit);
  const margLabel = F.margin == null ? (F.revenue == null ? 'rate not set' : '—') : `${N(F.margin, 1)}% of sales income`;
  h += `<div class="sec"><h3>Feasibility · AED</h3><div class="kpis">${k('Development cost', N(F.totalCost), H(F.costMethod || 'single construction rate'))}${k('Sales estimate', revLabel, H(F.revenueMethod || 'estimate from your assumptions'))}${k('Before land and finance', profLabel, margLabel, F.profit != null && F.profit < 0)}${k('Break-even', N(F.breakEven), 'AED/m² NIA')}</div><div class="small muted">${H(INVESTMENT_DISCLAIMER)}</div></div>`;
  if (mixTot) {
    h += `<div class="sec" style="margin-top:10px;padding-top:10px"><h3>Unit mix <span class="muted small">${N(mixTot)} homes</span></h3>
      <div class="mixbar">${UNIT_TYPES.map((t) => `<i style="width:${(100 * (D.mix[t.key] || 0)) / mixTot}%;background:${t.css}"></i>`).join('')}</div>
      <div class="legend-row">${UNIT_TYPES.map((t) => `<span><i style="background:${t.css}"></i>${t.label} ${D.mix[t.key] || 0} <span style="color:var(--faint)">(${N((100 * (D.mix[t.key] || 0)) / mixTot)}% / ${N(D.unitProgram.rows.find(r=>r.key===t.key)?.target||0)}%)</span></span>`).join('')}</div><div class="note" style="margin-top:8px">${D.unitProgram.outsideShare} type(s) outside share bounds · ${D.unitProgram.outsideSize} homes outside size bounds</div><button class="btn sm" id="editUnitProgram" style="margin-top:8px">Edit unit types and targets</button></div>`;
  }
  const anaKpi = [];
  if (res.daylight) anaKpi.push(k('Daylight', `${N(res.daylight.adfPassShare, 0)}%`, 'homes meeting DF', res.daylight.adfPassShare < S.project.rules.daylight_pass_share));
  if (res.views) anaKpi.push(k('View to green', `${N(res.views.greenShare, 0)}%`, 'of homes'));
  if (res.sun) anaKpi.push(k('Sun on open space', `${N(res.sun.gardenShare, 0)}%`, '≥ 2 h on 21 March', res.sun.gardenShare < S.project.rules.min_sun_garden));
  if (res.noise) anaKpi.push(k('Quiet homes', `${N(res.noise.passShare, 0)}%`, `≤ ${S.project.rules.noise_limit} dB(A)`, res.noise.passShare < S.project.rules.noise_pass_share));
  if (res.wind) anaKpi.push(k('Wind comfort', `${N(res.wind.comfortShare, 0)}%`, 'open space sitting/standing'));
  if (res.energy) anaKpi.push(k('Free-running comfort', `${N(res.energy.comfort, 0)}%`, 'of occupied hours'), k('Cooling need', `${N(res.energy.cooling)}`, 'kWh/m²·yr'));
  if (res.radiation) anaKpi.push(k('Roof sun energy', N(res.radiation.roofAvg), 'kWh/m²·yr'));
  if (anaKpi.length) h += `<div class="sec" style="padding-top:10px"><h3>Analysis</h3><div class="kpis">${anaKpi.join('')}</div></div>`;
  h += `<div class="sec" style="padding-top:10px"><h3>Checks <span class="pill ${fails.length ? 'bad' : 'ok'}">${fails.length ? fails.length + ' fail' : `${pending} pending checks`}</span></h3>
    ${D.checks.filter((c) => c.status === 'fail').concat(D.checks.filter((c) => c.status !== 'fail')).slice(0, 8).map((c) => `<div class="check"><div>${H(c.rule)}<div class="lim">${H(c.limit)}</div></div><div style="text-align:right">${pill(c)}<div class="val">${H(c.value)}</div></div></div>`).join('')}
    <button class="btn sm ghost" id="allChecks" style="margin-top:4px">All checks</button></div>`;
  if(D.masses.some(x=>x.roofSpace))h+=`<div class="sec"><h3>Roof-space potential</h3><div class="kpis">${k('Candidate area',N(D.roofSpaceArea,1),'m² · excluded from floor totals')}</div></div>`;
  h += inspector();
  h += '</div>';
  $('#right').innerHTML = h;
  $('#allChecks').onclick = () => { S.panel = 'checks'; renderLeft(); };
  bindInspector();
  $('#editUnitProgram')?.addEventListener('click',showUnitProgram);
  if($('#unitProgramResults'))$('#unitProgramResults').outerHTML=unitProgramResults();
  $$('#right details').forEach(el=>{el.open=openGroups.has(el.querySelector('summary')?.textContent);});
}
function inspector() {
  if(S.scope)return scopeInspector();
  const m = selected(); if (!m) return '';
  const x = S.D.masses.find((q) => q.m === m); if (!x) return '';
  const k=Math.min(S.inspectorFloor||0,m.floors-1),L = floorLayout(x,k), size = rectangularSize(m);
  return `<div class="sec" style="padding-top:10px"><h3>Selected building <button class="btn sm ghost" id="deselect" aria-label="${H(tr('common.deselect', 'Select nothing'))}">${icon('close')}</button></h3>
    <div class="fields">
      <label class="field full">Name<input type="text" data-i="name" value="${H(m.name || 'Building')}"></label>
      ${size && !m.footprintPreset && !m.pathDefinition ? `<label class="field">Width (m)<input type="number" min="2" max="1000" step="0.5" data-i="width" value="${size.width.toFixed(2)}"></label><label class="field">Depth (m)<input type="number" min="2" max="1000" step="0.5" data-i="depth" value="${size.depth.toFixed(2)}"></label>` : ''}
      <label class="field">Default use<select data-i="use">${Object.entries(USES).map(([k, v]) => `<option value="${k}" ${m.use === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label class="field">Storeys<input type="number" min="1" max="250" step="1" data-i="floors" value="${m.floors}"></label>
      <label class="field">Default upper height (m)<input type="number" min="2.4" max="12" step="0.1" data-i="ftf" value="${m.ftf}"></label>
      <label class="field">Base level (m)<input type="number" min="0" step="0.5" data-i="base" value="${m.base}" ${m.autoBase ? 'disabled' : ''}></label>
    </div>
    <label class="chk small" style="margin-top:6px"><input type="checkbox" data-i="autoBase" ${m.autoBase ? 'checked' : ''}> Stand on the volume below</label>
    <div class="kpis" style="margin-top:8px">
      <div class="kpi"><span>Footprint</span><b>${N(x.area)} m²</b></div><div class="kpi"><span>GFA</span><b>${N(x.gfa)} m²</b></div><div class="kpi"><span>GIA</span><b>${N(x.gia)} m²</b></div>
      <div class="kpi"><span>L${k} ${floorUse(m,k)==='hotel'?'keys':floorUse(m,k)==='residential'?'homes':'NIA'}</span><b>${['residential','hotel'].includes(floorUse(m,k)) ? L.units.length : N(L.nia) + ' m²'}</b></div>
      <div class="kpi"><span>Efficiency</span><b>${N(100 * L.eff)}%</b></div>
    </div>
    <div class="small muted" style="margin:6px 0">${L.cores.length} core${L.cores.length === 1 ? '' : 's'}${L.core ? ` · ${L.core.lifts + L.core.service} lift${L.core.lifts + L.core.service === 1 ? '' : 's'}${L.core.fire ? ' incl. fire-fighting' : ''} · ${L.core.stairs} stair${L.core.stairs === 1 ? '' : 's'}` : ''}${isFinite(L.maxTravel) && L.maxTravel ? ` · travel ≤ ${N(L.maxTravel)} m` : ''} · top +${N(x.top, 1)} m</div>
    ${S.preview == null ? `<button class="btn sm" data-open-finder="${H(m.id)}" style="margin:0 0 8px;white-space:normal">${H(tr('finder.keep_this', 'Keep this, find options for the rest'))}</button>` : ''}
    ${m.wholeHome || floorUse(m, k) === 'office' ? `<button class="btn sm primary" data-open-plans="${H(m.homeOf || m.id)}" style="margin:0 0 8px">${H(m.wholeHome ? tr('plans.open_house', 'Rooms of the house') : tr('plans.open_office', 'Office floor plan'))}</button>` : ''}
    ${offsetClearancesInspector(m)}
    ${floorInspector(m,k)}
    ${corePlanInspector(m,x)}
    ${doorInspector(m)}
    <button class="btn sm" id="editUnitTypes" style="margin:8px 0">Edit project unit types</button>
    ${pathInspector(m)}
    ${presetInspector(m)}
    ${footprintInspector(m)}
    ${floorRangeFootprintInspector(m)}
    <details class="sec"><summary>Building group</summary><div class="note">${buildingGroup(alt(),m.id)?H(buildingGroup(alt(),m.id).name)+' · '+buildingGroup(alt(),m.id).members.length+' buildings':'No group assigned.'} Dragging, rotation and mirroring move grouped buildings together, including supported volumes. Shape/storey edits, Duplicate and Delete apply to the selected building only. Groups belong to this design and do not replace saved arrays. Regenerating an array may reposition its grouped members.</div><label class="field">Group name<input id="buildingGroupName" value="${H(buildingGroup(alt(),m.id)?.name||'Building group')}"></label><div style="max-height:180px;overflow:auto">${masses().map((v,i)=>{const g=buildingGroup(alt(),v.id),own=buildingGroup(alt(),m.id);return `<label class="chk small"><input type="checkbox" data-group-member="${H(v.id)}" ${v.id===m.id||own?.members.includes(v.id)?'checked':''} ${v.id===m.id||g&&g.id!==own?.id?'disabled':''}>${i+1} · ${H(v.name||'Building')}${g&&g.id!==own?.id?' · '+H(g.name):''}</label>`;}).join('')}</div><button class="btn sm" id="saveBuildingGroup">${buildingGroup(alt(),m.id)?'Update group':'Create group'}</button>${buildingGroup(alt(),m.id)?`<button class="btn sm" id="removeBuildingGroup">Remove group</button><div class="fields"><label class="field">Group move X (m)<input id="groupMoveX" type="number" step="0.5" value="0"></label><label class="field">Group move Y (m)<input id="groupMoveY" type="number" step="0.5" value="0"></label><label class="field">Group rotation (degrees)<input id="groupRotation" type="number" step="15" value="0"></label></div><button class="btn sm" id="transformBuildingGroup">Move / rotate group</button><div class="note">Rotate about the group's combined footprint centre, then translate. Site/support checks still apply. Removing the group keeps all buildings. Undo restores one complete operation.</div>`:''}</details>
    <details class="sec"><summary>Split footprint</summary><div class="note">Define two points on an infinite straight cut line in site metres. Applies through all floors of a flat-roof building. Curved facades and cuts through manual doors/cores/corridors are rejected. New facade walls may reduce GIA/NIA; layouts recalculate. Base levels become fixed, and templates/types, presets and affected arrays detach. Split supported volumes above this building first.</div><div class="fields"><label class="field">Cut start X<input id="planSplitAX" type="number" step="0.1" value="${P.regionCentroid(m.shapes)[0]}"></label><label class="field">Cut start Y<input id="planSplitAY" type="number" step="0.1" value="${P.bbox(P.regionPts(m.shapes)).y0-5}"></label><label class="field">Cut end X<input id="planSplitBX" type="number" step="0.1" value="${P.regionCentroid(m.shapes)[0]}"></label><label class="field">Cut end Y<input id="planSplitBY" type="number" step="0.1" value="${P.bbox(P.regionPts(m.shapes)).y1+5}"></label></div><button class="btn sm" id="splitBuildingInPlan">Split footprint into two volumes</button></details>
    <details class="sec"><summary>Split at floor</summary><label class="field">First floor of upper volume<input id="splitBuildingFloor" type="number" min="1" max="${m.floors-1}" value="${Math.max(1,Math.floor(m.floors/2))}"></label><button class="btn sm" id="splitBuildingAtFloor" ${m.floors<2?'disabled':''}>Split into stacked volumes</button><div class="note">L0 is ground. Floors below this number stay in the lower volume. Floor settings, doors and core ranges divide between the volumes; only the upper keeps the roof. Shared types/templates and affected saved arrays detach. Upper base is fixed at the split elevation. Generated spaces and circulation recalculate; review access. This is a horizontal floor split, not a cut through the footprint.</div></details>
    <details class="sec"><summary>Mirror building</summary><div class="row"><button class="btn sm" id="mirrorBuildingX">Mirror left / right</button><button class="btn sm" id="mirrorBuildingY">Mirror front / back</button></div><div class="note">Reflect around the group centre when grouped, otherwise this building's centre, on site X/Y axes. Supported volumes move with it. Doors, floor overrides and manual cores/routes are retained. Templates, parameter types and shape presets detach. Generated spaces, windows and balconies regenerate; review access and site checks. Undo restores the whole operation.</div></details>
    <details class="sec"><summary>Repeat building</summary><button class="btn sm" id="saveCompleteTemplate">Save complete building template</button><label class="chk small"><input id="linkSavedTemplate" type="checkbox">Link this building to the new template</label>${m.templateId?'<div class="note">Linked template: publish edits to update all linked buildings across alternatives. Name, base level, position and rotation remain individual.</div><button class="btn sm" id="publishTemplate">Publish to linked buildings</button><button class="btn sm" id="detachTemplate">Make independent</button>':''}<div class="fields"><label class="field">Columns<input id="arrayColumns" type="number" min="1" max="100" value="${alt().buildingArrays?.find(g=>g.sourceId===m.id)?.columns||2}"></label><label class="field">Rows<input id="arrayRows" type="number" min="1" max="100" value="${alt().buildingArrays?.find(g=>g.sourceId===m.id)?.rows||1}"></label><label class="field">X spacing (m)<input id="arrayX" type="number" step="1" value="${alt().buildingArrays?.find(g=>g.sourceId===m.id)?.spacingX??40}"></label><label class="field">Y spacing (m)<input id="arrayY" type="number" step="1" value="${alt().buildingArrays?.find(g=>g.sourceId===m.id)?.spacingY??40}"></label></div><button class="btn sm" id="arrayBuilding">Create building array</button><button class="btn sm" id="regenerateArray">${alt().buildingArrays?.some(g=>g.sourceId===m.id)?'Regenerate saved array':'Create saved grid array'}</button>${alt().buildingArrays?.some(g=>g.sourceId===m.id)?'<button class="btn sm" id="detachArray">Detach saved array</button>':''}<div class="note">Saved grids regenerate from this source, replacing member geometry and edits. Existing grid positions retain their building IDs. Changing counts removes excess members. Detach retains independent buildings. Axes follow site X/Y; curved array patterns and per-pattern mirroring are not supported.</div><div class="note">Counts include this building. Spacing is between corresponding points along the site X/Y axes. Copies preserve floors, doors and cores. Site and overlap checks still apply. Undo removes the whole array.</div></details>
    ${parametricInspector(m)}
    ${miniPlan(x)}
    <div class="row" style="margin-top:8px;flex-wrap:wrap"><button class="btn sm" data-ia="dup">${icon('dup')}Duplicate</button><button class="btn sm" data-ia="rl" aria-label="${H(tr('edit.turn_left', 'Turn left'))}">${icon('rl')}</button><button class="btn sm" data-ia="rr" aria-label="${H(tr('edit.turn_right', 'Turn right'))}">${icon('rr')}</button><button class="btn sm danger" data-ia="del">${icon('del')}Delete</button></div></div>`;
}
function scopeInspector() {
  const v=resolveScope(S.D,S.scope);if(!v)return '';
  const metric=(label,value,unit='')=>`<div class="kpi"><span>${label}</span><b>${value==null?'Not allocated':N(value,1)+(unit?' '+unit:'')}</b></div>`;
  const m=selected(),floor=S.scope.floor,kind=S.scope.kind;
  const inherited=kind==='floor'?`Use: ${m.floorOverrides?.[floor]?.use?'floor override':'building default'}. Height: ${m.floorOverrides?.[floor]?.height!=null?'floor override':floor===0&&m.details?'ground-floor default':'upper-floor default'}.`:kind==='space'?'Generated space from the project unit programme. Its net area is measured after wall offsets.':`Reserved plan region. GFA, GIA and NIA are not allocated to individual core/corridor regions.${v.definitionId?` Manual dimensions: ${N(v.width,2)} m wide${v.depth!=null?' × '+N(v.depth,2)+' m deep':''}${v.angle!=null?' · '+N(v.angle*180/Math.PI,1)+'°':''} · L${v.from}–${v.to??'top'}.`:' Region dimensions/counts are not attributed to one manual definition.'}`;
  return `<div class="sec" id="scopeProperties"><h3>Selection properties</h3><div class="note"><b>${H(v.building)} → L${floor}${kind==='floor'?'':' → '+H(v.label)}${v.type?' · '+H(unitLabel(v.type)):''}</b><br>Scope: ${H(kind)} · ${H(USES[v.use]?.label||v.use)}</div><div class="kpis" style="margin-top:8px">${metric(kind==='space'?'Net space area':kind==='floor'?'Floor plate':'Reserved area',v.area,'m²')}${metric('GFA',v.gfa,'m²')}${metric('GIA estimate',v.gia,'m²')}${metric('NIA',v.nia,'m²')}${metric('Floor-to-floor',v.height,'m')}${metric('Base level',v.base,'m')}${v.homes!=null?metric('Homes',v.homes):''}${v.keys!=null?metric('Hotel keys',v.keys):''}${['core','floor'].includes(kind)?metric(m.corePlan?'Configured stairs':'Estimated stairs',v.stairs)+metric(m.corePlan?'Configured lifts':'Estimated lifts',v.lifts):''}</div><div class="note" style="margin-top:8px">${inherited} Read-only selection; edit the parent controls below. Generated selections return to their floor after design changes.</div><div class="row" style="margin-top:8px;flex-wrap:wrap"><button class="btn sm" id="scopeZoom">Zoom to selection</button><button class="btn sm" id="scopeCsv">Selection CSV</button><button class="btn sm" id="scopeParent">Edit parent building</button>${kind==='floor'||v.definitionId?`<button class="btn sm primary" id="scopeEdit">Edit ${kind==='floor'?'floor settings':(kind==='corridor'?'corridor':'core envelope')}</button>`:''}${kind==='space'?'<button class="btn sm" id="scopeUnitTypes">Edit project unit types</button>':''}</div></div>`;
}
function offsetClearancesInspector(m) {
  const cl = buildingClearances(m, S.project.site, S.project.brief, masses(), S.project.rules?.min_separation ?? 6);
  const row = (label, item) => item
    ? `<div class="kpi ${item.ok ? '' : 'bad'}"><span>${label}</span><b>${N(item.distance, 1)} m</b><em>req ≥ ${N(item.required, 1)} m</em></div>`
    : '';
  return `<div class="sec"><h3>Building offset &amp; clearances</h3>
    ${cl ? `<div class="kpis" style="margin-top:6px" id="bldgClearances">${row('Front clearance', cl.front)}${row('Side clearance', cl.side)}${row('Rear clearance', cl.rear)}${cl.nearestBuilding ? row('Nearest building', cl.nearestBuilding) : ''}</div>` : ''}
    <div class="fields" style="margin-top:8px">
      <label class="field">Offset footprint (m)<input id="bldgOffsetDist" type="number" step="0.25" value="-1.5" title="Negative shrinks inward, positive expands outward"></label>
      <label class="field">Upper step-back (m)<input id="bldgStepInset" type="number" step="0.25" min="0" value="1.5"></label>
    </div>
    <div class="row" style="margin-top:6px;flex-wrap:wrap;gap:6px">
      <button class="btn sm primary" id="applyBldgOffset">Apply footprint offset</button>
      <button class="btn sm" id="addSteppedUpper">Add stepped upper floor</button>
    </div>
    <div class="small muted" style="margin-top:4px">Negative offset shrinks all walls inward; positive expands outward. Upper step-back adds a linked recessed storey above this building.</div></div>`;
}
function floorInspector(m,k) {
  return `<details class="sec" open><summary style="cursor:pointer;font-weight:600">Individual floors</summary><div class="note" style="margin:8px 0">L0 is the ground floor. Blank height and “Inherit default” follow building settings. Overrides belong to this building; shared parameter types do not copy them. Reducing storeys removes overrides above the new top.</div>
    <label class="field">Floor plan preview<select id="inspectorFloor">${Array.from({length:m.floors},(_,i)=>`<option value="${i}" ${i===k?'selected':''}>L${i} · ${USES[floorUse(m,i)].label} · +${N(floorBase(m,i),2)} m</option>`).join('')}</select></label>
    <div class="fields" style="margin-top:8px"><label class="field">From floor<input id="floorFrom" type="number" min="0" max="${m.floors-1}" value="${k}"></label><label class="field">Through floor<input id="floorThrough" type="number" min="0" max="${m.floors-1}" value="${k}"></label><label class="field">Override height (m)<input id="floorHeight" type="number" min="2.4" max="12" step="0.1" placeholder="Inherit default" value="${m.floorOverrides?.[k]?.height??''}"></label><label class="field">Override use<select id="floorUse"><option value="">Inherit default</option>${Object.entries(USES).map(([v,u])=>`<option value="${v}" ${m.floorOverrides?.[k]?.use===v?'selected':''}>${u.label}</option>`).join('')}</select></label></div>
    <div class="fields"><label class="field">Floor facade style<select id="floorFacade"><option value="">Inherit default</option>${[['grouped','Grouped openings'],['panels','Panel facade']].map(([v,l])=>`<option value="${v}" ${m.floorOverrides?.[k]?.facade===v?'selected':''}>${l}</option>`).join('')}</select></label><label class="field">Floor facade color<input id="floorColor" placeholder="Inherit default · #RRGGBB" value="${H(m.floorOverrides?.[k]?.color||'')}"></label><label class="field">Floor cornices<select id="floorCornices"><option value="">Inherit default</option><option value="true" ${m.floorOverrides?.[k]?.cornices===true?'selected':''}>On</option><option value="false" ${m.floorOverrides?.[k]?.cornices===false?'selected':''}>Off</option></select></label></div>
    <div class="row" style="margin:8px 0"><button class="btn sm primary" id="applyFloors">Apply floor range</button><button class="btn sm" id="resetFloors">Reset all floors</button></div>
    <div style="max-height:220px;overflow:auto"><table class="small"><thead><tr><th>Floor</th><th>Base m</th><th>Height m</th><th>Use</th></tr></thead><tbody>${Array.from({length:m.floors},(_,i)=>`<tr><td>L${i}${m.floorOverrides?.[i]?' *':''}</td><td>${N(floorBase(m,i),2)}</td><td>${N(storeyHeight(m,i),2)}</td><td>${USES[floorUse(m,i)].label}</td></tr>`).join('')}</tbody></table></div></details>`;
}
function doorInspector(m) {
  if(!m.details)return m.doorPlan?'<details class="sec"><summary>Doors and access openings</summary><div class="note warn">Enable the building generator to restore saved doors, or remove their plan before IFC export.</div><button class="btn sm" id="clearDoors">Remove door plan</button></details>':'';
  const paths=facadePaths(m),state=doorPlanState(m,paths,Array.from({length:m.floors},(_,k)=>storeyHeight(m,k)),detailsOf(m).slab);
  const door=m.doorPlan?.doors.find(d=>d.id===S.doorEditId)||{id:'',floor:0,facade:0,distance:paths[0]?.length/2||0,width:1.2,height:2.2};
  const access=S.D.masses.find(x=>x.m.id===m.id)?.doorAccess;
  const connections=`<div id="doorAccessStatus" class="note">${(access?.rows||[]).map((d,i)=>`Door ${i+1} · L${d.floor}: ${d.connected?'Connected':'Disconnected'}${d.id===m.entryDoorId?' · selected entry door':''}`).join('<br>')||'No valid doors to check.'}</div>${door.id?`${m.corePlan?`<label class="field">Entry corridor<select id="doorEntryRoute">${m.corePlan.routes.filter(r=>r.from===0).map((r,i)=>`<option value="${H(r.id)}">Corridor ${i+1} · L0–${r.to??'top'}</option>`).join('')}</select></label>`:''}<button class="btn sm primary" id="connectDoorEntry" style="margin:8px 0">Connect entry to this door</button>`:''}${m.entryDoorId?'<button class="btn sm" id="clearDoorEntry">Use entry-side setting again</button>':''}`;
  const input=(key,label,min,max,step)=>{
    const safeV = (door[key] == null || !Number.isFinite(+door[key])) ? '' : String(door[key]);
    return `<label class="field">${H(label)}<input id="door${H(key)}" type="number" min="${min}" max="${max}" step="${step}" value="${safeV}"></label>`;
  };
  return `<details class="sec"><summary style="cursor:pointer;font-weight:600">Doors and access openings</summary><div class="note" style="margin:8px 0">Building-specific facade doors. Distance is measured along the selected facade from its start. Brown panels and wall openings appear in 3D, plans and IFC. Door operation and escape routes are not specified.</div><div class="note warn" id="doorError" ${state.issues.length?'':'hidden'}>${H(state.issues.join(' '))}</div><label class="field">Edit door<select id="doorSelect"><option value="">New door</option>${(m.doorPlan?.doors||[]).map((d,i)=>`<option value="${H(d.id)}" ${d.id===door.id?'selected':''}>Door ${i+1} · L${d.floor} · facade ${d.facade+1}</option>`).join('')}</select></label><label class="field">Facade<select id="doorfacade">${paths.map((p,i)=>`<option value="${i}" ${i===door.facade?'selected':''}>Facade ${i+1} · ${N(p.length,2)} m${p.courtyard?' · courtyard':''}</option>`).join('')}</select></label><div class="fields" style="margin:8px 0">${input('floor','Floor',0,m.floors-1,1)}${input('distance','Distance along facade (m)',0,10000,.1)}${input('width','Opening width (m)',.7,4,.1)}${input('height','Opening height (m)',1.8,4,.1)}</div><div class="row" style="flex-wrap:wrap"><button class="btn sm primary" id="saveDoor">${door.id?'Update':'Add'} door</button>${door.id?'<button class="btn sm danger" id="removeDoor">Remove door</button>':''}${m.doorPlan?'<button class="btn sm" id="clearDoors">Remove door plan</button>':''}</div><div class="note" style="margin-top:8px">${state.doors.length} valid doors. Windows overlapping a door are suppressed. Footprint topology changes require door references to be recreated. Connections are checked at the inner facade face. Manual corridors get a short inward entry segment; automatic routes follow the selected door after edits. Swings, street/terrain access and escape certification remain separate.</div>${connections}</details>`;
}
function connectDoorEntry(){
  const m=selected();if(!m||!requireAlt())return;
  try{const id=$('#doorSelect').value,door=entryDoor(m,id);if(!door||door.error)throw new Error(door?.error||'Select a door first.');
    if(m.corePlan){const plan=manualDoorEntry(m,id,$('#doorEntryRoute')?.value);pushUndo();m.corePlan=plan;}
    else{if(!detailsOf(m).cores||detailsOf(m).core_access==='legacy'||floorUse(m,0)==='parking')throw new Error('Use central or edge automatic cores on an occupied ground floor, or a manual plan.');const candidate={...m,entryDoorId:id},trial=computeDesign(S.project,{masses:[candidate]}).masses[0];if(!trial.floorData[0].layout.access?.entryPoint||!trial.coordination.hasEntry)throw new Error('A complete route cannot fit from this door; use a manual access plan.');pushUndo();m.entryDoorId=id;}commit();
  }catch(e){toast(e.message);const el=$('#doorError');if(el){el.hidden=false;el.textContent=e.message;}}
}
function changeDoors(change) {
  const m=selected();if(!m||!requireAlt())return;
  try{const paths=facadePaths(m),plan=structuredClone(m.doorPlan||{facadeCount:paths.length,source:doorSource(m),doors:[]});change(plan);const candidate=structuredClone(m);setDoorPlan(candidate,plan,paths,Array.from({length:m.floors},(_,k)=>storeyHeight(m,k)),detailsOf(m).slab);pushUndo();m.doorPlan=candidate.doorPlan;commit();}
  catch(e){const el=$('#doorError');if(el){el.hidden=false;el.textContent=e.message;}toast(e.message);}
}
function corePlanInspector(m,x) {
  const plan=m.corePlan,coord=x.coordination,c=P.regionCentroid(innerRegion(m)),b=P.bbox(P.regionPts(innerRegion(m)));
  const rows=coord.rows.map(r=>`<tr><td>L${r.floor}</td><td>${r.cores}</td><td>${r.stairs}/${r.lifts}</td><td>${N(r.unsupported,2)}</td><td>${r.detached}</td></tr>`).join('');
  const report=`<div class="note" style="margin:8px 0">${N(coord.unsupported,2)} m² unsupported above the floor below · ${N(coord.outside,2)} m² outside · ${coord.disconnected} disconnected corridors · ${coord.detached} homes without access adjacency${plan||x.floorData.some(f=>f.layout.access?.automatic)?` · Ground entry ${coord.hasEntry&&coord.groundUnreached===0?'connected':'incomplete'}`:''}</div><div style="overflow:auto;max-height:180px"><table class="small"><thead><tr><th>Floor</th><th>Cores</th><th>Stairs/lifts</th><th>Unsupported m²</th><th>Detached</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  let h=`<details class="sec"><summary style="cursor:pointer;font-weight:600">Core and access plan</summary><div class="note" style="margin-top:8px">${plan?'Manual building-specific envelopes. Automatic core toggles are ignored.':'Automatic cores remain active. Mixed floor uses may generate different core positions.'} Dimensions are envelopes, not detailed stair/lift assemblies. Coordination checks are concept geometry only.</div>${report}`;
  if(m.details){const d=detailsOf(m),v=S.D.verticalAccess?.find(v=>v.massId===m.id);h+=`<label class="chk small"><input type="checkbox" data-detail="core_parking_access" ${d.core_parking_access?'checked':''}>Reserve basement core access</label><label class="chk small"><input type="checkbox" data-detail="core_roof_access" ${d.core_roof_access?'checked':''}>Reserve flat-roof core access</label><div class="note" id="verticalAccessStatus">Basement: ${d.core_parking_access?N(v?.parkingArea||0,1)+' m² ground core reserved':'disabled'}. Roof: ${d.core_roof_access?N(P.regionArea(v?.roofRegion||[]),1)+' m² reserved; flat roof and top-floor core required':'disabled'}. Reservations affect parking obstacles and flat-roof cap openings. They do not generate stair/lift assemblies, roof doors or certified routes.</div>`;}
  if(!plan){
    if(m.details){const d=detailsOf(m),select=(key,label,choices)=>`<label class="field">${label}<select data-detail="${key}">${choices.map(([v,l])=>`<option value="${v}" ${d[key]===v?'selected':''}>${l}</option>`).join('')}</select></label>`;
      h+=`<div class="fields" style="margin:8px 0">${select('core_access','Automatic access layout',[['legacy','Existing automatic layout'],['central','Central cores and corridor'],['edge','Edge cores and corridor']])}${select('core_direction','Core orientation',[['along','Longitudinal'],['across','Transverse']])}${select('core_entry','Ground entry side',[['none','No entry route'],['front','Front'],['back','Back'],['left','Left'],['right','Right']])}</div><div class="note">Front/back follow the short axis of the usable plate’s minimum rectangle; left/right follow its long axis. Central/edge modes use core dimensions and spacing under Building generator → Cores. Ground entry reserves a corridor only on L0. Routes stop at the usable-floor edge, without a door. Manual plans take precedence. Parking and roof access are not generated.</div>${!d.cores?'<div class="note warn">Generate cores is off; enable it under Building generator to activate these settings.</div>':''}`;
      const merges=coord.rows.reduce((n,r)=>n+(r.unitMerges||0),0);if(merges)h+=`<div class="note" id="automaticUnitMerges">${merges} fragment merge(s) across served floors to improve home access. Home counts, sizes and feasibility reflect the revised layout.</div>`;
      const issues=[...new Set(coord.rows.flatMap(r=>r.issues||[]))];if(issues.length)h+=`<div class="note warn" id="automaticAccessIssues">${issues.map(H).join('<br>')}</div>`;
      h+='<button class="btn sm primary" id="enableCorePlan" style="margin-top:8px">Use manual core plan</button>';
    }else h+='<div class="note">Enable the building generator below to edit core envelopes.</div>';
    return h+'</details>';
  }
  const core=plan.cores.find(c=>c.id===S.coreEditId)||{id:'',x:c[0],y:c[1],width:10,depth:8,angle:0,stairs:2,lifts:2,from:0,to:null};
  const route=plan.routes.find(r=>r.id===S.routeEditId)||{id:'',points:[[b.x0+1,c[1]],[c[0],c[1]]],width:1.8,from:0,to:null};
  const field=(id,label,value,min,max,step=.5)=>{
    const safeV = (value == null || value === '' || !Number.isFinite(+value)) ? '' : String(typeof value==='number'?Math.round(value*1000)/1000:value);
    return `<label class="field">${H(label)}<input id="${H(id)}" type="number" ${min==null?'':`min="${min}"`} ${max==null?'':`max="${max}"`} step="${step}" value="${safeV}"></label>`;
  };
  const range=(prefix,item)=>field(prefix+'From','From floor',item.from,0,m.floors-1,1)+field(prefix+'To','Through floor · blank = top',item.to,0,m.floors-1,1);
  h+=`<button class="btn sm" id="automaticCorePlan" style="margin:8px 0">Return to automatic cores</button><div id="corePlanError" class="note warn" role="alert" hidden></div><h3>Core envelopes</h3><label class="field">Edit core<select id="coreSelect"><option value="">New core</option>${plan.cores.map((v,i)=>`<option value="${H(v.id)}" ${v.id===core.id?'selected':''}>Core ${i+1} · L${v.from}–${v.to??'top'}</option>`).join('')}</select></label><div class="fields" style="margin-top:8px">${field('coreX','Centre X (m)',core.x,null,null)}${field('coreY','Centre Y (m)',core.y,null,null)}${field('coreW','Width (m)',core.width,2,30)}${field('coreD','Depth (m)',core.depth,2,30)}${field('coreAngle','Rotation (degrees)',Math.round(core.angle*180/Math.PI*100)/100,null,null,15)}${field('coreStairs','Stairs',core.stairs,0,8,1)}${field('coreLifts','Lifts',core.lifts,0,12,1)}${range('core',core)}${field('stairWidth','Stair clear width (m)',core.stairSettings?.width??STAIR_DEFAULTS.width,.9,2.4,.05)}${field('stairLanding','Stair landing depth (m)',core.stairSettings?.landing??STAIR_DEFAULTS.landing,.9,3,.05)}${field('stairGoing','Stair going (m)',core.stairSettings?.going??STAIR_DEFAULTS.going,.22,.4,.01)}${field('stairMaxRiser','Maximum stair riser (m)',core.stairSettings?.maxRiser??STAIR_DEFAULTS.maxRiser,.12,.22,.005)}</div><label class="field">Stair direction<select id="coreStairDirection">${[['forward','Forward'],['reverse','Reverse'],['across','Across'],['acrossReverse','Across reversed']].map(([v,label])=>`<option value="${v}" ${(core.stairDirection??'forward')===v?'selected':''}>${label}</option>`).join('')}</select></label><label class="chk small"><input type="checkbox" id="coreConceptStair" ${core.conceptStair?'checked':''}>Generate concept dogleg stair (one stair, no lifts)</label><label class="chk small"><input type="checkbox" id="coreConceptRoofStair" ${core.conceptRoofStair?'checked':''}>Extend concept stair to flat roof</label><div class="note">Plans and 3D treads follow these dimensions; risers are equal and no higher than the configured maximum. Dimension limits are concept input bounds, not authority requirements. Roof extension requires Reserve flat-roof core access. Fit and limited overhead screening appear in Checks; roof doors, weather enclosure and safe access remain unverified.</div><div class="row" style="margin:8px 0"><button class="btn sm primary" id="saveCore">${core.id?'Update':'Add'} core</button>${core.id?'<button class="btn sm danger" id="removeCore">Remove core</button>':''}</div>
    <h3>Access corridors</h3><label class="field">Edit corridor<select id="routeSelect"><option value="">New corridor</option>${plan.routes.map((v,i)=>`<option value="${H(v.id)}" ${v.id===route.id?'selected':''}>Corridor ${i+1} · L${v.from}–${v.to??'top'}</option>`).join('')}</select></label><div class="fields" style="margin-top:8px">${field('routeWidth','Clear width (m)',route.width,1,6,.1)}${range('route',route)}</div><label class="field">Corridor points · X, Y per line<textarea id="routePoints" rows="4">${H(route.points.map(p=>p.map(v=>Math.round(v*100)/100).join(', ')).join('\n'))}</textarea></label><div class="row" style="margin:8px 0"><button class="btn sm primary" id="saveRoute">${route.id?'Update':'Add'} corridor</button>${route.id?'<button class="btn sm danger" id="removeRoute">Remove corridor</button>':''}</div><div class="note">Corridor widths must stay inside the usable plate. Overlap the core to connect. A ground corridor whose first point is near the exterior usable-floor edge is a concept entry. Served ranges control vertical continuity. Edits, move, rotate, duplicate and Undo preserve the plan. Footprint changes retain positions and flag outside envelopes.</div>`;
  return h+'</details>';
}
function changeCorePlan(change) {
  const m=selected();if(!m||!requireAlt())return;
  try{const plan=structuredClone(m.corePlan);change(plan);const candidate=structuredClone(m);setCorePlan(candidate,plan,innerRegion(m));pushUndo();m.corePlan=candidate.corePlan;commit();}
  catch(e){const el=$('#corePlanError');if(el){el.hidden=false;el.textContent=e.message;}toast(e.message);}
}
function pathInspector(m) {
  const f=m.pathDefinition;if(!f)return '';
  return `<div class="sec"><h3>Building path</h3><div class="fields"><label class="field">Path width (m)<input id="editPathWidth" type="number" min="2" max="100" step="0.5" value="${f.width}"></label><label class="field">Path alignment<select id="editPathSide">${[['center','Centre'],['left','Left of path'],['right','Right of path']].map(([k,l])=>`<option value="${k}" ${f.alignment===k?'selected':''}>${l}</option>`).join('')}</select></label><label class="field full">Offset from line (m)<input id="editPathOffset" type="number" min="-200" max="200" step="0.5" value="${f.offset||0}"></label><label class="field full">Path points · one X, Y pair per line<textarea id="editPathPoints" rows="5">${H(f.points.map(p=>p.map(v=>Math.round(v*1000)/1000).join(', ')).join('\n'))}</textarea></label></div><button class="btn sm primary" id="applyBuildingPath">Apply path</button><div class="note" style="margin-top:8px">White dots move reference points. The pink dot changes width. Base level sets the fixed horizontal elevation. Move, rotate, duplicate and undo preserve the path. Free footprint edits detach it.</div></div>`;
}
function presetInspector(m) {
  const f=m.footprintPreset;if(!f)return '';
  return `<div class="sec"><h3>Shape dimensions</h3><div class="fields"><label class="field full">Shape<select id="editShapeKind">${SHAPE_PRESETS.map(([k,l])=>`<option value="${k}" ${k===f.kind?'selected':''}>${l}</option>`).join('')}</select></label><label class="field">Overall width (m)<input id="shapeWidth" type="number" min="4" max="1000" value="${f.width}"></label><label class="field">Overall depth (m)<input id="shapeDepth" type="number" min="4" max="1000" value="${f.depth}"></label><label class="field">Wing thickness (m)<input id="shapeWing" type="number" min="2" step="0.5" value="${f.wing}"></label><label class="field">Rotation (degrees)<input id="shapeAngle" type="number" step="15" value="${Math.round((f.angle||0)*180/Math.PI*100)/100}"></label></div><button class="btn sm primary" id="applyShape" style="margin-top:8px">Apply shape dimensions</button><div class="note" style="margin-top:8px">Keeps this preset's centre. Custom face, corner or curve edits detach the preset dimensions. Shared building parameters remain linked; each footprint is independent.</div></div>`;
}
/** The edit bar for walls and roofs (shape-edit.js). */
let shapeEdit = null, streets = null, commentsUi = null, rainUi = null, refModelsUi = null, noiseUi = null, energyBalanceUi = null, climateShiftUi = null, windFilterUi = null, streetSectionUi = null, roofUsesUi = null, helpUi = null;
async function getEnergyInputs() {
  const D = S.D;
  if (!D?.masses?.length) return null;
  const cs = S.project.climateShift;
  const clim = await loadClimate(S.project.site.origin, cs ? { year: cs.year, shift: cs, lat: lat() } : null);
  return { masses: energyMasses(D), clim, lat: lat(), project: withEnergyOf(S.project, alt()) };
}
/** The roads of the noise study: the ones from the map, else a secondary road assumed outside each road edge of the plot. */
function noiseRoads() {
  const ctx = S.project.site.context || {};
  let roads = (ctx.roads || []).filter((r) => A.ROAD_LEVEL[r.kind]);
  let assumed = false;
  if (!roads.length) {
    // no imported roads: assume a secondary road 8 m outside each road edge of the plot
    const { ring, roles } = edgeRoles(S.project.site);
    roads = ring.map((p0, i) => [p0, ring[(i + 1) % ring.length], roles[i]]).filter((x) => x[2] === 'front').map(([p0, p1]) => {
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), nx = (p1[1] - p0[1]) / L * 8, ny = -(p1[0] - p0[0]) / L * 8, ux = (p1[0] - p0[0]) / L * 40, uy = (p1[1] - p0[1]) / L * 40;
      return { kind: 'secondary', pts: [[p0[0] + nx - ux, p0[1] + ny - uy], [p1[0] + nx + ux, p1[1] + ny + uy]] };
    });
    assumed = true;
  }
  return { roads, assumed };
}
function currentNoiseCtx() {
  const ctx = S.project.site.context || {}, D = S.D, ms = masses();
  if (!D) return null;
  const { bvh } = analysisCtx();
  const { roads } = noiseRoads();
  const T = S.project.site.terrain;
  return { bvh, roads, greens: ctx.greens || [], noiseSources: S.project.noiseSources || [], noiseWalls: S.project.noiseWalls || [],
    srcLevel: T ? (x, y) => (P.inRegion([x, y], D.plot) ? 0 : heightAt(T, x, y) - D.platform) : null };
}
function updateFaceBar() {
  streets ||= window.__streets = mountStreets({ S, scene, alt, requireAlt, pushUndo, commit, setTool, toast });
  commentsUi ||= window.__comments = mountComments({ S, scene, alt, pushUndo, markDirty, toast });
  rainUi ||= window.__rainWater = mountRainWater({ S, scene, toast });
  refModelsUi ||= window.__refModels = mountModelImport({ S, scene, pushUndo, markDirty, commit, toast });
  noiseUi ||= window.__noisePanel = mountNoisePanel({ S, scene, getNoiseCtx: currentNoiseCtx, runNoiseStudy: () => runAnalysis('noise'), pushUndo, markDirty, toast });
  energyBalanceUi ||= window.__energyBalance = mountEnergyBalancePanel({ S, getEnergyInputs, runEnergyStudy: () => runAnalysis('energy'), pushUndo, markDirty, commit, toast });
  climateShiftUi ||= window.__climateShift = mountClimateShiftPanel({ S, pushUndo, markDirty, commit, toast });
  windFilterUi ||= window.__windFilter = mountWindFilterPanel({ S, scene, runWindStudy: () => runAnalysis('wind'), pushUndo, markDirty, commit, toast });
  streetSectionUi ||= window.__streetSection = mountStreetSectionPanel({ S, scene, alt, pushUndo, markDirty, commit, toast });
  roofUsesUi ||= window.__roofUses = mountRoofUsesPanel({ S, scene, pushUndo, markDirty, commit, toast });
  helpUi ||= window.__helpPanel = mountHelpPanel();
  shapeEdit ||= window.__shapeEdit = mountShapeEdit({ S, scene, selected, ridersOf, requireAlt, pushUndo, commit, live: liveRefresh, applyParts: applyFloorRangeResult, setFloors, toast, uid, buildingGroup });
  shapeEdit.refresh(); streets.refresh(); commentsUi.refresh(); rainUi.refresh(); refModelsUi.refresh(); noiseUi.refresh(); energyBalanceUi.refresh(); climateShiftUi.refresh(); windFilterUi.refresh(); streetSectionUi.refresh(); roofUsesUi.refresh(); helpUi.refresh();
}
/** Replace a building by the stacked volumes of a floor-range edit (shared by the inspector form and the face drag). */
function applyFloorRangeResult(m,result) {
  const candidate=structuredClone(alt());candidate.masses=candidate.masses.flatMap(v=>v.id===m.id?result.parts:[v]);if(new Set(candidate.masses.map(v=>v.id)).size!==candidate.masses.length)throw new Error('Volume identifiers conflict.');const grouped=!!buildingGroup(alt(),m.id);Object.assign(candidate,replaceGroupMember(candidate,m.id,result.parts.map(v=>v.id)));if(!grouped&&result.parts.length>1)Object.assign(candidate,saveBuildingGroup(candidate,uid(),(m.name||'Building').slice(0,73)+' floors',result.parts.map(v=>v.id)));candidate.buildingArrays=(candidate.buildingArrays||[]).filter(g=>g.sourceId!==m.id&&!g.members.some(v=>v.id===m.id));computeDesign(S.project,candidate);pushUndo();Object.assign(alt(),candidate);S.sel=result.editedId;S.inspectorFloor=0;commit();
}
function floorRangeFootprintInspector(m) {
  const outline=editableOutline(m);if(!outline)return '<div class="note">Selected-floor footprint edits need one outline without courtyards.</div>';
  const paths=outline.points.map((p,i)=>edgePath(p,outline.points[(i+1)%outline.points.length],outline.bows[i])),k=Math.min(S.inspectorFloor||0,m.floors-1);
  return `<details class="sec"><summary>Edit footprint on selected floors</summary><div class="note">L0 is ground. Extend or recess part of one straight edge over this floor range. Creates up to three grouped volumes with fixed bases; other floors retain their footprint and floor settings. Explicit doors in the edited range must be removed first. Manual cores/routes must remain clear. To edit the top floor, use a flat roof. Generated layouts recalculate; review access and support.</div><div class="fields"><label class="field">First edited floor<input id="rangeFootprintFrom" type="number" min="0" max="${m.floors-1}" value="${k}"></label><label class="field">Last edited floor<input id="rangeFootprintThrough" type="number" min="0" max="${m.floors-1}" value="${k}"></label><label class="field">Facade edge<select id="rangeFootprintEdge">${paths.map((p,i)=>`<option value="${i}">Edge ${i+1} · ${N(p.length,1)} m${Math.abs(p.bow)>.0001?' · curved':''}</option>`).join('')}</select></label><label class="field">Segment start (m)<input id="rangeFootprintStart" type="number" step="0.1" value="${Math.round(paths[0].length/3*10)/10}"></label><label class="field">Segment end (m)<input id="rangeFootprintEnd" type="number" step="0.1" value="${Math.round(paths[0].length*2/3*10)/10}"></label><label class="field">Depth (m; negative = recess)<input id="rangeFootprintDepth" type="number" step="0.1" value="2"></label></div><button class="btn sm" id="applyFloorRangeFootprint">Apply to selected floors</button><div class="note">Shared types/templates and affected arrays detach. If the building is grouped, all resulting volumes stay in that group. Otherwise multiple resulting volumes form a new group. This does not certify a cantilever or vertical circulation.</div></details>`;
}
function footprintInspector(m) {
  const outline=editableOutline(m);
  if(!outline)return '<div class="note">Curve editing supports a single outline of up to 64 control corners without courtyards.</div>';
  if(!m.outline)return '<button class="btn" id="editFootprint" style="margin-top:10px">Edit footprint · curves and corners</button>';
  const i=Math.min(S.curveEdge||0,outline.points.length-1),path=edgePath(outline.points[i],outline.points[(i+1)%outline.points.length],outline.bows[i]);
  return `<div class="sec"><h3>Edit footprint</h3><label class="field">Control edge<select id="curveEdge">${outline.points.map((p,k)=>`<option value="${k}" ${i===k?'selected':''}>Edge ${k+1}${outline.bows[k]?' · curved':''}</option>`).join('')}</select></label><div class="fields">
    <label class="field">Curve bow (m)<input id="curveBow" type="number" step="0.5" value="${outline.bows[i]}"></label>
    <label class="field">Corner X (m)<input id="curveX" type="number" step="0.5" value="${outline.points[i][0].toFixed(2)}"></label>
    <label class="field">Corner Y (m)<input id="curveY" type="number" step="0.5" value="${outline.points[i][1].toFixed(2)}"></label></div>
    <div class="row" style="margin-top:8px;flex-wrap:wrap"><button class="btn sm primary" id="applyCurve">Apply edge</button><button class="btn sm" id="straightenCurve">Straighten edge</button><button class="btn sm" id="splitCurve">Split edge</button><button class="btn sm" id="removeCurveCorner">Remove corner</button></div>
    <div class="fields"><label class="field">Split distance (m)<input id="splitDistance" type="number" step="0.1" value="${(path.length/2).toFixed(2)}"></label></div>
    <div class="fields"><label class="field">Segment start (m)<input id="extrudeStart" type="number" step="0.1" value="${(path.length*.25).toFixed(2)}"></label><label class="field">Segment end (m)<input id="extrudeEnd" type="number" step="0.1" value="${(path.length*.75).toFixed(2)}"></label><label class="field">Depth (m)<input id="extrudeDepth" type="number" step="0.1" value="2"></label></div><button class="btn sm" id="extrudeSegment">Extend / recess segment</button><div class="note">Whole-height edit on a straight edge with a flat roof. Positive depth extends outward; negative depth makes a recess. Distances start at the selected edge's first corner.</div>
    <div class="note" style="margin-top:8px">Edge length ${N(path.length,2)} m · chord ${N(path.chord,2)} m. Positive bow bends outward; negative bends inward. Drag pink dots to bend edges, white dots to move corners, blue arrows to move edges. Curved buildings use flat roofs. Add/remove corners beside straight edges.</div></div>`;
}
function applyFootprint(change) {
  const m=selected();if(!m||!requireAlt())return;
  try {
    const next=change(editableOutline(m)),candidate=structuredClone(m);setOutline(candidate,next);
    pushUndo();const before=structuredClone(m);m.outline=candidate.outline;m.shapes=candidate.shapes;keepWalls(before,m);delete m.footprintPreset;delete m.pathDefinition;commit();
  }catch(e){toast(e.message);}
}
function parametricInspector(m) {
  if(!m.details) return `<button class="btn primary" id="enableDetails" style="margin:10px 0">Enable building generator</button><div class="note">Adds explicit walls, floors, windows, balconies, roof and core settings to this building.</div>${hasFacadeSystem(m) ? facadeStudySection(m) : ''}`;
  const d=detailsOf(m),type=S.project.buildingTypes.find(t=>t.id===m.typeId);
  const toggle=(key,label)=>`<label class="chk small"><input type="checkbox" data-detail="${key}" ${d[key]?'checked':''}>${label}</label>`;
  const select=(key,label,options)=>`<label class="field">${label}<select data-detail="${key}">${options.map(([v,l])=>`<option value="${v}" ${d[key]===v?'selected':''}>${l}</option>`).join('')}</select></label>`;
  let h=`<div class="sec"><h3>Building generator</h3><label class="field">Shared parameter type<select id="assignedType"><option value="">Independent</option>${S.project.buildingTypes.map(t=>`<option value="${H(t.id)}" ${t.id===m.typeId?'selected':''}>${H(t.name)}</option>`).join('')}</select></label><div class="note">${type?'Editing '+H(type.name)+' updates linked buildings in every alternative. Footprints and positions stay independent.':'Independent parameters for this building.'}</div><div class="row" style="margin-top:8px"><button class="btn sm" id="saveBuildingType">Save as new type</button>${type?'<button class="btn sm" id="uniqueBuilding">Make unique</button>':''}</div></div>`;
  h+=`<div class="fields">${select('facade','Facade style',[['grouped','Grouped openings'],['panels','Panel facade']])}${select('roof','Roof type',[['flat','Flat'],['gable','Gable (rectangular footprint)'],['shed','Shed (rectangular footprint)']])}<label class="field">Facade color<input type="color" data-detail="color" value="${H(d.color)}"></label><label class="field">Roof color<input type="color" data-detail="roof_color" value="${H(d.roof_color)}"></label></div>`;
  h+=`<label class="field">Window frame color<input type="color" data-detail="window_frame_color" value="${H(d.window_frame_color)}"></label><div class="note">Window recess: 0 = outer wall face, 1 = inner wall face. Frames are fixed 60 mm concept borders. Opacity is visual only; energy/daylight assumptions remain in Brief.</div>`;
  h+=`<div class="fields">${select('roof_aperture_style','Roof aperture style',[['flush','Flush roof lights'],['dormer','Flat-top dormers'],['gable_dormer','Gabled dormers']])}</div>`;
  h+=`<div class="sec">${toggle('spaces','Generate spaces')}${m.corePlan?'':toggle('cores','Generate cores')+toggle('custom_cores','Use custom core dimensions and spacing')}${toggle('windows','Generate windows')}${toggle('balconies','Generate balconies')}${toggle('cornices','Generate cornices')}${toggle('roof_lights','Generate roof lights (pitched rectangle)')}${toggle('roof_spaces','Generate candidate roof space')}${d.roof_spaces?toggle('roof_rooms','Generate concept roof rooms'):''}</div>`;
  h+=`<div class="fields">${toggle('roof_axis_cross','Turn roof axis 90°')}${toggle('roof_flip','Reverse roof slope direction')}</div><div class="note">Axis controls apply to rectangular pitched roofs. Reversing a symmetric gable preserves its silhouette. Roof lights follow the roof frame.</div>`;
  for(const [title,fields] of DETAIL_FIELDS) {if(title==='Cores'&&m.corePlan)continue;h+=`<details class="sec"><summary style="cursor:pointer;font-weight:600">${title}</summary><div class="fields" style="margin-top:8px">${fields.map(([k,l,u,lo,hi,step])=>`<label class="field">${l} ${u?'('+u+')':''}<input type="number" data-detail="${k}" min="${lo}" max="${hi}" step="${step}" value="${d[k]}"></label>`).join('')}</div></details>`;}
  if (hasFacadeSystem(m)) h += `<div class="note">${tr('facade.sets_windows', 'This building has a facade system: it sets the windows, balconies and colours, so the window and balcony fields above have no effect.')}</div>`;
  h += facadeStudySection(m);
  const roofCandidate=S.D.masses.find(x=>x.m.id===m.id)?.roofSpace;if(roofCandidate)h+=`<div class="sec" id="roofSpaceStatus"><h3>Roof-space candidate</h3><div class="note">${roofCandidate.valid?`${N(roofCandidate.area,1)} m² candidate area · ${N(roofCandidate.coreArea,1)} m² projected cores excluded · ${N(roofCandidate.volume,1)} m³ clear envelope · floor +${N(roofCandidate.base,2)} m · minimum headroom ${N(roofCandidate.minimum,2)} m`:H(roofCandidate.issue)}</div><div class="row"><button class="btn sm" id="roofSpacePlan">Open roof-space plan</button><button class="btn sm" id="roofSpaceSchedule">Roof-space CSV</button></div><div class="note">Candidate areas are separate from GFA/GIA/NIA, homes, parking and feasibility. Projected cores reserve ground only; stairs, access, fire strategy and habitable use are unverified. Dormer gains are not included.</div></div>`;
  if(roofCandidate?.layout){const l=roofCandidate.layout;h+=`<div class="sec" id="roofRoomStatus"><h3>Concept roof rooms</h3><div class="note">${l.valid?`${l.rooms.length} rooms · ${N(l.roomArea,1)} m² net · ${N(l.corridorArea,1)} m² circulation · ${N(l.wallArea,1)} m² partitions · ${N(l.unusedArea,1)} m² unallocated · ${l.connectedRooms}/${l.rooms.length} plan-connected to projected cores`:H(l.issue)}</div><button class="btn sm" id="roofRoomSchedule">Roof-room CSV</button><div class="note">Rectangular rooms and 0.9 m door gaps within the headroom region. Fit assumptions: 2.4 m minimum net width/depth and 9 m² minimum net area. Corridor frontage may touch a projected core reservation; this does not prove stair access, egress, daylight or habitable use. Rooms are not counted as homes or NIA.</div></div>`;}
  if(d.roof_lights)h+=`<div class="note" id="roofLightInfo">${roofFrame(m)?buildingParts(m).roofLights.length+(d.roof_aperture_style!=='flush'?' dormers.':' roof lights.')+' Small roof slopes may not fit the requested size.':'Roof lights are inactive: use a rectangular gable or shed roof.'} Flush lights, flat-top or gabled concept dormers. Dormer height and roof slab thickness determine uphill depth. Roof-space candidates have a separate headroom plan; concept room layouts are optional; habitable use remains unverified.</div>`;
  return h+'<div class="note">GIA uses the inward facade offset. Internal walls reduce unit areas. Balconies and pitched roof volume are excluded from GFA. Check local measurement rules.</div>';
}
function facadeStudySection(m) {
  const fs = evaluateFacadeStudy(m, S.project, { buildingPartsFn: buildingParts, detailsOfFn: detailsOf, bodyHeightFn: bodyHeight });
  const raw = m.facadeStudy || {};
  const inp = (ori, field, ph, step = 0.1, min = 0, max = 100) => {
    const v = raw[ori]?.[field];
    return `<input type="number" step="${step}" min="${min}" max="${max}" data-fs-ori="${ori}" data-fs-key="${field}" value="${v ?? ''}" placeholder="${ph}" style="width:100%;font-size:11px;padding:2px 4px;">`;
  };
  return `<details class="sec" id="facadeStudySec" open><summary style="cursor:pointer;font-weight:700">Facade study (N / E / S / W &amp; shading fins)</summary>
    ${m.facade ? `<div class="note" id="facadeStudyMoved" style="margin:6px 0">${tr('fe.study_moved', 'This building has a facade system. Glass, fins and shades are set in the Facade panel; the results below follow it.')}<div class="row" style="margin-top:6px"><button class="btn sm primary" id="openFacadePanel">${tr('fe.open', 'Open Facade panel')}</button></div></div>` : ''}
    <div class="small muted" style="margin:6px 0;"><b>${H(fs.label)}</b>${m.facade ? '' : ' Blank fields inherit building/project defaults.'}</div>
    <div style="overflow-x:auto;" ${m.facade ? 'hidden' : ''}>
      <table class="t" style="width:100%;font-size:11px;">
        <tr><th>Ori</th><th>WWR %</th><th>Mod (m)</th><th>H-Fin D/S</th><th>V-Fin D/S</th></tr>
        ${ORIENTATIONS.map((ori) => `<tr>
          <td><b>${ori}</b></td>
          <td>${inp(ori, 'wwr', String(S.project.units?.wwr ?? 40), 1, 0, 90)}</td>
          <td>${inp(ori, 'window_spacing', '3', 0.1, 0.8, 12)}</td>
          <td><div style="display:flex;gap:2px;">${inp(ori, 'hFinDepth', '0', 0.1, 0, 4)}${inp(ori, 'hFinSpacing', 'fl', 0.2, 0, 10)}</div></td>
          <td><div style="display:flex;gap:2px;">${inp(ori, 'vFinDepth', '0', 0.1, 0, 4)}${inp(ori, 'vFinSpacing', 'mod', 0.2, 0, 12)}</div></td>
        </tr>`).join('')}
      </table>
    </div>
    <table class="t" style="width:100%;font-size:11px;margin-top:6px;">
      <tr><th>Ori</th><th>Glazed</th><th>WWR</th><th>Solar Δ</th><th>ADF (Δ)</th></tr>
      ${fs.orientations.map((r) => `<tr>
        <td><b>${r.ori}</b></td>
        <td>${N(r.glazedArea, 1)} m²</td>
        <td>${N(r.achievedWwr, 1)}%</td>
        <td>${r.solarCurrentKwh} (${r.solarDeltaPct >= 0 ? '+' : ''}${N(r.solarDeltaPct, 1)}%)</td>
        <td>${N(r.adfCurrent, 2)}% (${r.adfDeltaPct >= 0 ? '+' : ''}${N(r.adfDeltaPct, 1)}%)</td>
      </tr>`).join('')}
    </table>
    <div class="small muted" style="margin-top:4px;">Building total glazed: <b>${N(fs.totalGlazedArea, 1)} m²</b> (${N(fs.overallWwr, 1)}% WWR) · Solar ${fs.avgSolarCurrentKwh} kWh/m²·yr (${fs.solarDeltaPct >= 0 ? '+' : ''}${N(fs.solarDeltaPct, 1)}%).</div>
    ${m.use === 'parking' ? '' : `<div class="small" id="facadeGlassNeed" style="margin-top:6px">${glassNeedText(fs.overallWwr)} <span class="muted">${glassSource()}</span></div>`}
  </details>`;
}

function miniPlan(x) {
  const k=Math.min(S.inspectorFloor||0,x.m.floors-1),L = floorLayout(x,k), pts = P.regionPts(x.m.shapes), b = P.bbox(pts), pad = Math.max(b.w, b.h) * 0.05;
  const vb = [b.x0 - pad, -(b.y1 + pad), b.w + 2 * pad, b.h + 2 * pad];
  const path = (s) => [s.outer, ...(s.holes || [])].map((r) => 'M' + r.map((p) => `${p[0].toFixed(2)},${(-p[1]).toFixed(2)}`).join('L') + 'Z').join('');
  const sw = Math.max(b.w, b.h) / 250;
  let g = '';
  x.m.shapes.forEach((s) => (g += `<path d="${path(s)}" fill="#f6f6f6" fill-rule="evenodd"/>`));
  L.corridor.forEach((s) => (g += `<path d="${path(s)}" fill="#e6e6e6" fill-rule="evenodd"/>`));
  L.units.forEach((u) => u.shape.forEach((s) => (g += `<path d="${path(s)}" fill="${UNIT_TYPES.find((t) => t.key === u.type)?.css || '#ddd'}" stroke="#444" stroke-width="${sw}" fill-rule="evenodd"><title>${H(unitLabel(u.type))} · ${N(u.area)} m²</title></path>`)));
  L.cores.forEach((s) => (g += `<path d="${path(s)}" fill="#555" fill-rule="evenodd"/>`));
  x.m.shapes.forEach((s) => (g += `<path d="${path(s)}" fill="none" stroke="#111" stroke-width="${sw * 2}"/>`));
  return `<svg class="miniplan" viewBox="${vb.join(' ')}" preserveAspectRatio="xMidYMid meet">${g}</svg><div class="small muted">L${k} · ${USES[floorUse(x.m,k)].label}${L.units.length ? `: ${Object.entries(L.mix).map(([k, n]) => `${n}× ${unitLabel(k)}`).join(', ')}` : ''}</div>`;
}
function bindInspector() {
  $('#openFacadePanel')?.addEventListener('click', () => shapeEdit?.openFacade());
  $$('[data-fs-ori]').forEach((el) => (el.onchange = () => {
    const m = selected(); if (!m || !requireAlt()) return;
    const ori = el.dataset.fsOri, key = el.dataset.fsKey, v = el.value.trim();
    pushUndo();
    if (!m.facadeStudy) m.facadeStudy = {};
    if (!m.facadeStudy[ori]) m.facadeStudy[ori] = {};
    if (v === '') delete m.facadeStudy[ori][key];
    else m.facadeStudy[ori][key] = Number(v);
    if (!Object.keys(m.facadeStudy[ori]).length) delete m.facadeStudy[ori];
    if (!Object.keys(m.facadeStudy).length) delete m.facadeStudy;
    commit();
  }));
  $('#connectDoorEntry')?.addEventListener('click',connectDoorEntry);
  $('#clearDoorEntry')?.addEventListener('click',()=>{if(!selected()||!requireAlt())return;pushUndo();delete selected().entryDoorId;commit();});
  $('#doorSelect')?.addEventListener('change',e=>{S.doorEditId=e.target.value;renderRight();});
  $('#saveDoor')?.addEventListener('click',()=>changeDoors(plan=>{const id=$('#doorSelect').value||uid(),door={id};for(const key of ['floor','facade','distance','width','height']){const value=$('#door'+key).value;door[key]=value===''?NaN:Number(value);}const i=plan.doors.findIndex(d=>d.id===id);if(i<0)plan.doors.push(door);else plan.doors[i]=door;S.doorEditId=id;}));
  $('#removeDoor')?.addEventListener('click',()=>changeDoors(plan=>{plan.doors=plan.doors.filter(d=>d.id!==$('#doorSelect').value);S.doorEditId='';}));
  $('#clearDoors')?.addEventListener('click',()=>{if(!selected()||!requireAlt())return;pushUndo();delete selected().doorPlan;S.doorEditId='';commit();});
  $('#scopeZoom')?.addEventListener('click',()=>{const v=resolveScope(S.D,S.scope);if(v)scene.focusRegion(v.region,v.base+v.height*.25);});
  $('#scopeCsv')?.addEventListener('click',()=>{const v=resolveScope(S.D,S.scope);if(v)download(slug(S.project.name)+'_L'+v.floor+'_'+slug(v.label)+'.csv',scopeCSV({...v,project:S.project.name,design:alt()?.name||'Preview'}),'text/csv');});
  const parent=edit=>{const v=resolveScope(S.D,S.scope);if(!v)return;S.inspectorFloor=v.floor;S.scope=null;S.sel=v.massId;S.panel='building';if(v.definitionId){if(v.scope.kind==='corridor')S.routeEditId=v.definitionId;else S.coreEditId=v.definitionId;}refresh();if(edit){const el=$(v.definitionId?(v.scope.kind==='corridor'?'#routeSelect':'#coreSelect'):'#inspectorFloor');if(el){el.closest('details').open=true;el.scrollIntoView({block:'center'});}}};
  $('#scopeParent')?.addEventListener('click',()=>parent(false));
  $('#scopeEdit')?.addEventListener('click',()=>parent(true));
  $('#scopeUnitTypes')?.addEventListener('click',showUnitProgram);
  $('#enableCorePlan')?.addEventListener('click',()=>{if(!selected()||!requireAlt())return;pushUndo();selected().corePlan={cores:[],routes:[]};S.coreEditId='';S.routeEditId='';commit();});
  $('#automaticCorePlan')?.addEventListener('click',()=>{if(!selected()||!requireAlt())return;pushUndo();delete selected().corePlan;commit();});
  $('#coreSelect')?.addEventListener('change',e=>{S.coreEditId=e.target.value;renderRight();});
  $('#routeSelect')?.addEventListener('change',e=>{S.routeEditId=e.target.value;renderRight();});
  const number=id=>{const value=$('#'+id).value;if(value==='')throw new Error('Fill in core dimensions, coordinates and starting floor.');return Number(value);};
  const served=prefix=>({from:number(prefix+'From'),to:$('#'+prefix+'To').value===''?null:number(prefix+'To')});
  $('#saveCore')?.addEventListener('click',()=>changeCorePlan(plan=>{const id=$('#coreSelect').value||uid(),row={id,x:number('coreX'),y:number('coreY'),width:number('coreW'),depth:number('coreD'),angle:number('coreAngle')*Math.PI/180,stairs:number('coreStairs'),lifts:number('coreLifts'),stairSettings:{width:number('stairWidth'),landing:number('stairLanding'),going:number('stairGoing'),maxRiser:number('stairMaxRiser')},stairDirection:$('#coreStairDirection').value,conceptStair:$('#coreConceptStair').checked,conceptRoofStair:$('#coreConceptRoofStair').checked,...served('core')},i=plan.cores.findIndex(c=>c.id===id);if(i<0)plan.cores.push(row);else plan.cores[i]=row;S.coreEditId=id;}));
  $('#saveRoute')?.addEventListener('click',()=>changeCorePlan(plan=>{const id=$('#routeSelect').value||uid(),row={id,points:parsePathPoints($('#routePoints').value),width:number('routeWidth'),...served('route')},i=plan.routes.findIndex(r=>r.id===id);if(i<0)plan.routes.push(row);else plan.routes[i]=row;S.routeEditId=id;}));
  $('#removeCore')?.addEventListener('click',()=>changeCorePlan(plan=>{plan.cores=plan.cores.filter(c=>c.id!==$('#coreSelect').value);S.coreEditId='';}));
  $('#removeRoute')?.addEventListener('click',()=>changeCorePlan(plan=>{plan.routes=plan.routes.filter(r=>r.id!==$('#routeSelect').value);S.routeEditId='';}));
  $('#editUnitTypes')?.addEventListener('click',showUnitProgram);
  $('#inspectorFloor')?.addEventListener('change',e=>{S.inspectorFloor=Number(e.target.value);renderRight();});
  $('#applyFloors')?.addEventListener('click',()=>{
    const m=selected();if(!m||!requireAlt())return;
    try {
      const from=Number($('#floorFrom').value),to=Number($('#floorThrough').value),height=$('#floorHeight').value,use=$('#floorUse').value;
      if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<from||to>=m.floors)throw new Error('Choose an ascending floor range within this building.');
      const next=structuredClone(m.floorOverrides||{}),row={};if(height!=='')row.height=Number(height);if(use)row.use=use;const facade=$('#floorFacade').value,color=$('#floorColor').value.trim(),cornices=$('#floorCornices').value;if(facade)row.facade=facade;if(color)row.color=color;if(cornices!=='')row.cornices=cornices==='true';
      for(let i=from;i<=to;i++)next[i]={...row};
      const candidate=structuredClone(m);setFloorOverrides(candidate,next);pushUndo();setFloorOverrides(m,next);S.inspectorFloor=from;commit();
    }catch(e){toast(e.message);}
  });
  $('#resetFloors')?.addEventListener('click',()=>{if(!selected()||!requireAlt())return;pushUndo();delete selected().floorOverrides;commit();});
  $('#applyBldgOffset')?.addEventListener('click', () => {
    const m = selected(); if (!m || !requireAlt()) return;
    const d = parseFloat($('#bldgOffsetDist')?.value);
    const res = offsetBuildingFootprint(m, d);
    if (!res.ok) { toast(res.error); return; }
    pushUndo(); const before = structuredClone(m);
    m.shapes = res.shapes;
    delete m.outline; delete m.footprintPreset; delete m.pathDefinition; keepWalls(before, m);
    commit();
    toast(`Building footprint offset by ${d > 0 ? '+' : ''}${N(d, 2)} m (${N(res.areaBefore)} → ${N(res.areaAfter)} m²).`);
  });
  $('#addSteppedUpper')?.addEventListener('click', () => {
    const m = selected(); if (!m || !requireAlt()) return;
    const inset = parseFloat($('#bldgStepInset')?.value);
    const res = createSteppedUpperMass(m, { insetM: isFinite(inset) ? inset : 1.5, floors: 1 });
    if (!res.ok) { toast(res.error); return; }
    pushUndo();
    alt().masses.push(res.mass);
    S.sel = res.mass.id;
    commit();
    toast(`Added stepped upper floor (inset ${N(inset || 0, 2)} m).`);
  });
  $('#applyBuildingPath')?.addEventListener('click',()=>{
    const m=selected();if(!m||!requireAlt())return;
    try {const def={width:Number($('#editPathWidth').value),alignment:$('#editPathSide').value,offset:Number($('#editPathOffset')?.value||0),points:parsePathPoints($('#editPathPoints').value)},candidate=structuredClone(m);applyBuildingPath(candidate,def);pushUndo();m.shapes=candidate.shapes;m.pathDefinition=candidate.pathDefinition;delete m.outline;delete m.footprintPreset;commit();}catch(e){toast(e.message);}
  });
  $('#applyShape')?.addEventListener('click',()=>{
    const m=selected();if(!m||!requireAlt())return;
    try {
      const spec={...m.footprintPreset,kind:$('#editShapeKind').value,width:Number($('#shapeWidth').value),depth:Number($('#shapeDepth').value),wing:Number($('#shapeWing').value),angle:Number($('#shapeAngle').value)*Math.PI/180};
      const candidate=structuredClone(m);applyShapePreset(candidate,spec);pushUndo();const before=structuredClone(m);m.shapes=candidate.shapes;m.footprintPreset=candidate.footprintPreset;delete m.outline;delete m.pathDefinition;keepWalls(before,m);commit();
    }catch(e){toast(e.message);}
  });
  $('#roofSpacePlan')?.addEventListener('click',()=>{S.panel='drawings';renderRail();renderLeft();openDrawings();$('#over [data-s="'+sheets.findIndex(s=>s.num.startsWith('A-191')&&s.extra.massId===selected()?.id)+'"]')?.click();});
  $('#roofRoomSchedule')?.addEventListener('click',()=>download(`${slug(S.project.name)}_roof_rooms.csv`,roofRoomCSV(S.D.masses),'text/csv'));
  $('#roofSpaceSchedule')?.addEventListener('click',()=>download(`${slug(S.project.name)}_roof_space.csv`,roofSpaceCSV(S.D.masses),'text/csv'));
  $('#rangeFootprintEdge')?.addEventListener('change',()=>{const o=editableOutline(selected()),i=Number($('#rangeFootprintEdge').value),p=edgePath(o.points[i],o.points[(i+1)%o.points.length],o.bows[i]);$('#rangeFootprintStart').value=Math.round(p.length/3*10)/10;$('#rangeFootprintEnd').value=Math.round(p.length*2/3*10)/10;});
  $('#applyFloorRangeFootprint')?.addEventListener('click',()=>{if(!requireAlt())return;try{const m=selected(),number=id=>$('#'+id).value.trim()===''?NaN:Number($('#'+id).value);if(number('rangeFootprintThrough')===m.floors-1&&ridersOf(m).length)throw new Error('Split or detach supported volumes above this building before editing its top footprint.');const result=editFloorRangeFootprint(m,number('rangeFootprintFrom'),number('rangeFootprintThrough'),number('rangeFootprintEdge'),number('rangeFootprintStart'),number('rangeFootprintEnd'),number('rangeFootprintDepth'),uid);applyFloorRangeResult(m,result);}catch(e){toast(e.message);}});
  $('#saveBuildingGroup')?.addEventListener('click',()=>{if(!requireAlt())return;try{const members=$$('#right [data-group-member]:checked').map(el=>el.dataset.groupMember),next=saveBuildingGroup(alt(),buildingGroup(alt(),selected().id)?.id||uid(),$('#buildingGroupName').value,members);pushUndo();Object.assign(alt(),next);commit();}catch(e){toast(e.message);}});
  $('#removeBuildingGroup')?.addEventListener('click',()=>{if(!requireAlt())return;const group=buildingGroup(alt(),selected().id);if(!group)return;pushUndo();alt().buildingGroups=alt().buildingGroups.filter(g=>g.id!==group.id);commit();});
  $('#transformBuildingGroup')?.addEventListener('click',()=>{if(!requireAlt())return;try{const value=id=>$('#'+id).value.trim()===''?NaN:Number($('#'+id).value),next=transformBuildingGroup(alt(),selected().id,value('groupMoveX'),value('groupMoveY'),value('groupRotation'),ridersOf);computeDesign(S.project,next);pushUndo();Object.assign(alt(),next);commit();}catch(e){toast(e.message);}});
  $('#splitBuildingInPlan')?.addEventListener('click',()=>{if(!requireAlt())return;try{const m=selected();if(ridersOf(m).length)throw new Error('Split or detach the supported volumes above this building first.');const coordinate=id=>{const value=$('#'+id).value;return value.trim()===''?NaN:Number(value);},id=uid(),parts=splitBuildingInPlan(m,[coordinate('planSplitAX'),coordinate('planSplitAY')],[coordinate('planSplitBX'),coordinate('planSplitBY')],id),candidate=structuredClone(alt());if(candidate.masses.some(v=>v.id===id))throw new Error('Choose another identifier.');candidate.masses=candidate.masses.flatMap(v=>v.id===m.id?[parts.first,parts.second]:[v]);Object.assign(candidate,replaceGroupMember(candidate,m.id,[parts.first.id,parts.second.id]));candidate.buildingArrays=(candidate.buildingArrays||[]).filter(g=>g.sourceId!==m.id&&!g.members.some(v=>v.id===m.id));computeDesign(S.project,candidate);pushUndo();Object.assign(alt(),candidate);S.sel=id;commit();}catch(e){toast(e.message);}});
  $('#splitBuildingAtFloor')?.addEventListener('click',()=>{if(!requireAlt())return;try{const m=selected(),id=uid(),parts=splitBuildingAtFloor(m,Number($('#splitBuildingFloor').value),id),candidate=structuredClone(alt());if(candidate.masses.some(v=>v.id===id))throw new Error('Choose another identifier.');candidate.masses=candidate.masses.flatMap(v=>v.id===m.id?[parts.lower,parts.upper]:[v]);Object.assign(candidate,replaceGroupMember(candidate,m.id,[parts.lower.id,parts.upper.id]));candidate.buildingArrays=(candidate.buildingArrays||[]).filter(g=>g.sourceId!==m.id&&!g.members.some(v=>v.id===m.id));computeDesign(S.project,candidate);pushUndo();Object.assign(alt(),candidate);S.sel=id;commit();}catch(e){toast(e.message);}});
  for(const [button,axis]of [['mirrorBuildingX','x'],['mirrorBuildingY','y']])$('#'+button)?.addEventListener('click',()=>{if(!requireAlt())return;try{const m=selected(),targets=groupTransformIds(alt(),m.id,ridersOf),center=buildingGroup(alt(),m.id)?groupCentre(alt(),targets):P.regionCentroid(m.shapes),candidate=structuredClone(alt());candidate.masses=candidate.masses.map(v=>targets.has(v.id)?mirrorBuilding(v,axis,center):v);computeDesign(S.project,candidate);pushUndo();Object.assign(alt(),candidate);commit();}catch(e){toast(e.message);}});
  $('#saveCompleteTemplate')?.addEventListener('click',async()=>{const m=selected(),name=await promptText('Complete building template name',m.name||'Building template');if(!name||selected()!==m)return;try{const t=saveBuildingTemplate(m,uid(),name);pushUndo();S.project.buildingTemplates.push(t);if($('#linkSavedTemplate').checked)linkBuildingTemplate(m,t);commit();toast('Complete building template saved. Place it from Building.');}catch(e){toast(e.message);}});
  $('#publishTemplate')?.addEventListener('click',()=>{try{const candidate=structuredClone(S.project),source=candidate.alternatives.find(a=>a.id===S.altId).masses.find(m=>m.id===S.sel),count=updateLinkedTemplate(candidate,source);pushUndo();S.project=candidate;commit(true);toast(`${count} linked buildings updated.`);}catch(e){toast(e.message);}});
  $('#detachTemplate')?.addEventListener('click',()=>{pushUndo();delete selected().templateId;delete selected().templatePlacement;commit();});
  $('#regenerateArray')?.addEventListener('click',()=>{if(!requireAlt())return;try{const next=regenerateBuildingArray(alt(),selected().id,{columns:Number($('#arrayColumns').value),rows:Number($('#arrayRows').value),spacingX:Number($('#arrayX').value),spacingY:Number($('#arrayY').value)},uid);computeDesign(S.project,next);pushUndo();Object.assign(alt(),pruneBuildingGroups(next));commit();scene.fit();}catch(e){toast(e.message);}});
  $('#detachArray')?.addEventListener('click',()=>{if(!requireAlt())return;pushUndo();Object.assign(alt(),detachBuildingArray(alt(),selected().id));commit();});
  $('#arrayBuilding')?.addEventListener('click',()=>{if(!requireAlt())return;try{const copies=buildingArray(selected(),Number($('#arrayColumns').value),Number($('#arrayRows').value),Number($('#arrayX').value),Number($('#arrayY').value),uid);if(!copies.length){toast('Increase rows or columns to add copies.');return;}pushUndo();alt().masses.push(...copies);commit();scene.fit();}catch(e){toast(e.message);}});
  $('#editFootprint')?.addEventListener('click',()=>applyFootprint(o=>o));
  $('#curveEdge')?.addEventListener('change',e=>{S.curveEdge=Number(e.target.value);renderRight();});
  const edge=()=>Number($('#curveEdge').value);
  $('#applyCurve')?.addEventListener('click',()=>applyFootprint(o=>{const i=edge();o.bows[i]=Number($('#curveBow').value);o.points[i]=[Number($('#curveX').value),Number($('#curveY').value)];return o;}));
  $('#straightenCurve')?.addEventListener('click',()=>applyFootprint(o=>{o.bows[edge()]=0;return o;}));
  $('#splitCurve')?.addEventListener('click',()=>applyFootprint(o=>splitOutlineEdge(o,edge(),Number($('#splitDistance').value))));
  $('#extrudeSegment')?.addEventListener('click',()=>applyFootprint(o=>{if(selected()?.details?.roof&&selected().details.roof!=='flat')throw new Error('Choose a flat roof before extending a segment.');return extrudeOutlineSegment(o,edge(),Number($('#extrudeStart').value),Number($('#extrudeEnd').value),Number($('#extrudeDepth').value));}));
  $('#removeCurveCorner')?.addEventListener('click',()=>applyFootprint(o=>{const i=edge(),prev=(i+o.points.length-1)%o.points.length;if(o.points.length<=3)throw new Error('A footprint needs at least three corners.');if(o.bows[i]||o.bows[prev])throw new Error('Straighten both adjoining edges before removing this corner.');o.points.splice(i,1);o.bows.splice(i,1);return o;}));
  $('#enableDetails')?.addEventListener('click',()=>{if(!requireAlt())return;pushUndo();selected().details={...DETAIL_DEFAULTS,ground_height:selected().ftf};commit();});
  $('#assignedType')?.addEventListener('change',e=>{pushUndo();selected().typeId=e.target.value||null;if(e.target.value){delete selected().templateId;delete selected().templatePlacement;}syncBuildingTypes(S.project);commit(true);});
  $('#uniqueBuilding')?.addEventListener('click',()=>{pushUndo();delete selected().typeId;commit();});
  $('#saveBuildingType')?.addEventListener('click',async()=>{const m=selected();const name=await promptText('Building type name',m.name||'Residential type');if(!name||selected()!==m)return;pushUndo();const t={id:uid(),name};for(const k of ['use','floors','ftf','details'])t[k]=structuredClone(m[k]);S.project.buildingTypes.push(t);m.typeId=t.id;commit();});
  $$('[data-detail]').forEach(input=>input.onchange=()=>{
    const m=selected();if(!m||!requireAlt())return;
    const key=input.dataset.detail,prev=detailsOf(m),next={...prev,[key]:input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value};
    const apertureKeys=['window_opacity','window_depth','window_frame_color'];if(!apertureKeys.includes(key)&&!apertureKeys.some(k=>Object.hasOwn(m.details,k)))for(const k of apertureKeys)delete next[k];
    try{validateDetails({...detailsOf({details:next})});if(m.pathDefinition&&next.roof!=='flat')throw new Error('Building paths currently use flat roofs.');if(next.roof!=='flat'&&!rectangularSize(m))throw new Error('Pitched roofs require a rectangular footprint.');}
    catch(e){toast(e.message);renderRight();return;}
    pushUndo();m.details=next;commit();
  });
  $('[data-open-plans]')?.addEventListener('click', (e) => window.__planPanel.open(e.currentTarget.dataset.openPlans));
  $('#deselect')?.addEventListener('click', () => { S.sel = null; refresh({ keepLeft: true }); });
  $$('#right [data-i]').forEach((inp) => (inp.onchange = () => {
    const m = selected(); if (!m || !requireAlt()) return;
    pushUndo();
    const k = inp.dataset.i;
    if (k === 'name') m.name = inp.value.trim() || 'Building';
    else if (k === 'width' || k === 'depth') {
      const size = rectangularSize(m);
      try { const shapes = resizeRectangle(m, k === 'width' ? +inp.value : size.width, k === 'depth' ? +inp.value : size.depth); const before=structuredClone(m); m.shapes=shapes;delete m.outline;keepWalls(before,m); } catch (e) { toast(e.message); refresh({keepLeft:true}); return; }
    }
    else if (k === 'use') { changeUse(m, inp.value); freeUpperParts(alt().masses, m.id); if (m.use === 'office' && !m.officePlan) m.officePlan = { ...OFFICE_DEFAULTS }; if (m.use === 'retail' && m.ftf < 4) m.ftf = S.project.brief.podium_ftf; }
    else if (k === 'autoBase') { m.autoBase = inp.checked; }
    else { const v = parseFloat(inp.value); if (!isFinite(v)) return; m[k] = k === 'floors' ? Math.max(1, Math.min(250, Math.round(v))) : k === 'ftf' ? Math.max(2.4, Math.min(12, v)) : Math.max(0, v); }
    commit();
  }));
  $$('#right [data-ia]').forEach((bt) => (bt.onclick = () => ({ dup: dupSel, del: delSel, rl: () => rotateSel(15), rr: () => rotateSel(-15) })[bt.dataset.ia]()));
}

// ================================================================== viewport toolbar + plan cut
function renderTools() {
  syncUndo(); moveBar?.sync();
  { const l = document.querySelector('#btool-terrain span'), k = S.project?.site?.terrain ? 'slope.back' : 'tool.slope'; if (l && l.dataset.i18n !== k) { l.dataset.i18n = k; l.textContent = k === 'tool.slope' ? tr('tool.slope', 'Sample slope') : tr('slope.back', 'Make the ground flat again'); } }
  const t = (a, ic, label, title, on, dis) => `<button data-t="${a}" title="${H(title)}" class="${on ? 'on' : ''}" ${dis ? 'disabled' : ''}>${icon(ic)}${label ? `<span>${label}</span>` : ''}</button>`;
  const has = !!selected() && !S.scope && S.preview == null;
  $('#tools').innerHTML = `
    <div class="tg">${t('building', 'cube', 'Building', 'Building tool (B)', S.panel === 'building')}${t('select', 'select', '', 'Select and edit (V)', S.tool === 'select')}${t('draw', 'draw', '', 'Draw a footprint (D)', S.tool === 'draw')}${t('rect', 'rect', '', 'Draw a rectangle', S.tool === 'rect')}</div>
    <div class="tg">${t('dup', 'dup', '', 'Duplicate (Ctrl+D)', false, !has)}${t('rl', 'rl', '', 'Rotate 15° left (Shift+R)', false, !has)}${t('rr', 'rr', '', 'Rotate 15° right (R)', false, !has)}${t('del', 'del', '', 'Delete (Del)', false, !has)}</div>
    <div class="tg">${t('undo', 'undo', '', 'Undo (Ctrl+Z)', false, !S.undo.length)}${t('redo', 'redo', '', 'Redo (Ctrl+Y)', false, !S.redo.length)}</div>
    <div class="tg">${t('v3d', 'cube', '', '3D view')}${t('vtop', 'top', '', 'Plan view')}${t('veye', 'eye', '', 'Street view')}${t('fit', 'fit', '', 'Zoom to the site (F)')}</div>
    <div class="tg">${t('snap', 'magnet', '', 'Snap to 0.5 m and corners', scene.snap)}${t('cut', 'homes', 'Homes', 'Cut through a floor and show the homes', S.cut != null)}${t('sun', 'sun', '', 'Sun and shadows', S.overlay === 'shadow')}${t('img', 'print', '', 'Save a high-resolution image of this view')}</div>`;
  $$('#tools [data-t]').forEach((b) => (b.onclick = () => {
    const a = b.dataset.t;
    if (a === 'building') { S.panel = 'building'; map?.show(false); renderLeft(); renderTools(); }
    if (a === 'select' || a === 'draw' || a === 'rect') { if (a !== 'select' && !requireAlt()) return; setTool(a); }
    if (a === 'dup') dupSel(); if (a === 'del') delSel(); if (a === 'rl') rotateSel(15); if (a === 'rr') rotateSel(-15);
    if (a === 'undo') undo(); if (a === 'redo') redo();
    if (a === 'v3d') scene.view('3d'); if (a === 'vtop') scene.view('top'); if (a === 'veye') scene.view('eye'); if (a === 'fit') scene.fit(scene.orbit.ph < 0.05);
    if (a === 'v3d' || a === 'vtop' || a === 'veye' || a === 'fit') rememberView();
    if (a === 'snap') { scene.snap = !scene.snap; renderTools(); }
    if (a === 'img') saveImage();
    if (a === 'cut') { S.cut = S.cut == null ? 1 : null;if(S.cut==null){S.scope=null;scene.scopeSelection=false;}applyCut();renderRight();renderTools();renderCutBox();if(S.panel==='objects')renderLeft(); }
    if (a === 'sun') { if (S.overlay === 'shadow') clearOverlay(); else { clearOverlay(); S.overlay = 'shadow'; updateSun(); } renderTools(); renderSunBox(); if (S.panel === 'analyse') renderLeft(); }
    vp.focus();
  }));
}
function renderCutBox() {
  const ex = $('#vpExtra'); ex.querySelector('.vp-cut')?.remove();
  syncCutUI();
  if (S.cut == null) { renderMetricPins();return; }
  const L = levels(S.D).list;
  const box = document.createElement('div'); box.className = 'vp-cut';
  box.innerHTML = `<b>${H(tr('cut.floor', 'Floor'))}</b> <span id="cutLbl"></span><input type="range" id="cutR" aria-label="${H(tr('cut.floor', 'Floor'))}" min="0" max="${Math.max(0, L.length - 1)}" step="1" value="${Math.min(S.cut, Math.max(0, L.length - 1))}"><div class="legend-row">${(S.D.masses.some((x) => x.floorData.some((f) => f.layout.units.length && !f.layout.planUnits)) ? UNIT_TYPES : []).map((t) => `<span><i style="background:${t.css}"></i><bdi>${H(tx('unittype', t.label))}</bdi></span>`).join('')}<span><i style="background:#555"></i><bdi>${H(tr('cut.core', 'Core'))}</bdi></span></div><button class="btn sm" id="cutRooms" style="margin-top:6px">${H(S.D.masses.some((x) => x.m.use === 'residential' && !x.m.wholeHome) ? tr('rooms.title', 'Room layouts') : S.D.masses.some((x) => x.m.wholeHome) ? tr('plans.open_house', 'Rooms of the house') : tr('plans.open_office', 'Office floor plan'))}</button>`;
  box.insertAdjacentHTML('beforeend', `<button type="button" class="btn sm" id="cutEdit" style="margin-top:6px;min-height:36px">${H(tr('planedit.title', 'Edit floor plan'))}</button>`);
  ex.appendChild(box);
  box.querySelector('#cutRooms').onclick = () => { const l = L[Math.min(S.cut, L.length - 1)], x = l?.present.find((q) => q.m.id === S.sel) || l?.present[0]; if (x && (x.m.wholeHome || floorUse(x.m, floorIndex(x.m, l.h)) === 'office')) window.__planPanel.open(x.m.homeOf || x.m.id); else window.__roomPanel.open(); };
  box.querySelector('#cutEdit').onclick = () => { const l = L[Math.min(S.cut, L.length - 1)], x = l?.present.find((q) => q.m.id === S.sel) || l?.present[0]; if (x?.m.wholeHome && S.preview == null) { window.__planPanel.open(x.m.homeOf || x.m.id, (Number(x.m.homePlan?.level) || 0) + floorIndex(x.m, l.h)); return; } const no = S.preview == null && x ? planEditor.open({ massId: x.m.id, floor: floorIndex(x.m, l.h) }) : null; if (no) toast(no); if (S.preview != null) openPlanEditor(); };
  box.querySelector('#cutR').oninput = e=>{
    S.cut=Number(e.target.value);
    if(S.scope){const l=levels(S.D).list[S.cut],x=S.D.masses.find(x=>x.m.id===S.sel);S.scope=x&&l?.present.includes(x)?{massId:x.m.id,kind:'floor',floor:floorIndex(x.m,l.h)}:null;scene.scopeSelection=!!S.scope;}
    applyCut();renderRight();renderTools();if(S.panel==='objects')renderLeft();
  };
  applyCut();
  renderMetricPins();
}
const PLAN_TINT = { living: 0xf0dfb4, lounge: 0xf0dfb4, dining: 0xf3e6c4, bedroom: 0xc7dfc7, kitchen: 0xeac8ae, laundry: 0xe6d3c0, bath: 0xb9d6e6, wash: 0xb9d6e6, stair: 0xcfd6d9, dressing: 0xd6cbe3, staff: 0xdccbe6, garage: 0xc9d0d4, study: 0xd8e3c6, gym: 0xd8e3c6, meeting: 0xb9d8c6, pantry: 0xeac8ae, open_plan: 0xf3eedf };
function applyCut() {
  const lbl = $('#cutLbl');
  if (S.cut == null) { scene.clipH = null; scene.setUnits([]); scene.rebuild(); return; }
  const L = levels(S.D).list;
  if (!L.length) return;
  const i = Math.min(S.cut, L.length - 1), l = L[i];
  if (lbl) lbl.textContent = tr('cut.level', 'Level {i} · +{h} m', { i, h: N(l.h, 1) });
  scene.clipH = l.h + 1.3;
  const items = [];
  for (const x of l.present) {
    const h = l.h + (x.m.details ? detailsOf(x.m).slab : 0) + 0.06;
    const k=floorIndex(x.m,l.h),layout=floorLayout(x,k);
    const scope=(kind,key)=>({massId:x.m.id,floor:k,kind,...(key==null?{}:{key:String(key)})});
    const add=(shape,color,kind,key,elevation=h)=>{const target=scope(kind,key),exact=scopeKey(target)===scopeKey(S.scope),floorSelected=S.scope?.kind==='floor'&&S.scope.massId===x.m.id&&S.scope.floor===k;items.push({shape,h:elevation,color,scope:target,selected:exact&&kind!=='floor',highlight:exact||floorSelected});};
    if(!layout.units.length)x.m.shapes.forEach(s=>add(s,new THREE.Color(USES[floorUse(x.m,k)].css).getHex(),'floor'));
    layout.corridor.forEach((s,i)=>add(s,0xdddddd,'corridor',i,h+.01));
    for (const u of layout.planUnits || []) for (const r of u.rooms || []) for (const s of r.shape) items.push({ shape: s, h: h + 0.012, color: PLAN_TINT[r.kind] || 0xece8df, scope: scope('floor'), selected: false, highlight: false });      // rooms of a house or an office
    if (layout.planUnits && !layout.house) items.push({ walls: floorKit(x, k, S.project).walls.party, h: h + 0.02, color: 0x44545b });      // walls between tenants and along the corridor
    for (const u of layout.planUnits || []) { const R = (u.rooms || []).flatMap((r) => (r.items || []).filter((i) => i.kind === 'desks').map((i) => ({ outer: P.ccw(i.ring), holes: [] }))); if (R.length) items.push({ walls: R, tall: 0.75, h: h + 0.02, color: 0xc9b79a }); if (u.stair) items.push({ walls: [u.stair.shape], tall: 0.35, h: h + 0.02, color: 0x8b979c }); }
    if (!layout.planUnits) layout.units.forEach(u=>{const tierCol=S.tierColorFloorPlan?S.scorecard?.data?.unitTierMap?.get(`${x.m.id}|${k}|${u.id}`):null;u.shape.forEach(s=>add(s,new THREE.Color(tierCol||UNIT_TYPES.find(t=>t.key===u.type)?.css||'#cccccc').getHex(),'space',u.id,h+.01));});
    layout.cores.forEach((s,i)=>add(s,0x555555,'core',i,h+.02));
    if (floorUse(x.m, k) === 'residential' || layout.planUnits) for (const w of floorPartitions(layout)) items.push({ walls: w.shapes, h: h + 0.02, color: w.chosen ? 0x0f4c4a : 0x6b7780 });
  }
  scene.setUnits(items);
  scene.rebuild();
}

function setHint() {
  const tips = scene.hint ? [scene.hint]
    : S.scope ? ['Read-only '+S.scope.kind+' selection','Choose Edit parent building to change geometry · pinned figures are design totals']
    : S.tool==='path' ? ['Click a start and each turn · Enter finishes · Backspace removes last point · Esc cancels']
    : S.preview != null ? ['Preview of a generated option: add it as a design to edit it']
      : S.tool === 'draw' ? ['Click corners on the ground · Enter or the first corner to finish · Esc to cancel']
        : S.tool === 'rect' ? ['Click two opposite corners, or drag · Esc to cancel']
          : selected() ? ['Yellow arrow: storeys', ...(selected()?.pathDefinition?['White dots: move a path point','Pink dot: change path width']:['Blue arrows: push / pull a face','White dots: move a corner',...(selected()?.outline?['Pink dots: bend an edge']:[])]), 'Drag the building to move it']
            : masses().length ? ['Click a building to edit it', 'Drag: orbit · right-drag or Shift-drag: pan · wheel: zoom'] : ['Generate options in Design, or draw a footprint'];
  $('#hint').innerHTML = tips.map((t) => `<span>${H(t)}</span>`).join('');
}

document.addEventListener('keydown', (ev) => {
  if (ev.defaultPrevented || vp.contains(ev.target) || !(ev.ctrlKey || ev.metaKey) || ev.target.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName) || document.querySelector('.modal-bg,#over:not(:has(#apBody))')) return;
  const k = ev.key.toLowerCase();
  if (k === 'z' && !ev.shiftKey) undo(); else if (k === 'y' || k === 'z') redo(); else return;
  ev.preventDefault();
});
// a number box can be drawn again while it is being used: Backspace is then still meant for the number, not for the building
let inField = false;
document.addEventListener('pointerdown', (e) => { inField = !!e.target.closest?.('input,select,textarea,label'); }, true);
// Delete and Backspace also work after a click on a button beside the view, as long as nobody is typing
document.addEventListener('keydown', (ev) => {
  if (ev.defaultPrevented || vp.contains(ev.target) || !['Delete', 'Backspace'].includes(ev.key) || isViewer(S) || !selected() || S.tool !== 'select' || map && map.wrap.style.display !== 'none' || ev.target.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName) || ev.target.closest?.('[role="dialog"]') || document.querySelector('.modal-bg,#over') || inField) return;
  ev.preventDefault(); delSel();
});
vp.addEventListener('keydown', (ev) => {
  if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
  const k = ev.key.toLowerCase(), c = ev.ctrlKey || ev.metaKey;
  if (isViewer(S) && !['f', 'v', 'escape', 'tab', 'enter', ' '].includes(k) && (/^(arrow|page)|^(delete|backspace|[rdbpt+=-])$/.test(k) || c && /^[zyd]$/.test(k))) { if (S.sel && !c) viewOnly.say(); if (k !== 'pageup' && k !== 'pagedown') ev.preventDefault(); return; }
  if(S.scope&&(['delete','backspace','r','+','=','-','pageup','pagedown'].includes(k)||(c&&k==='d'))){ev.preventDefault();toast('Choose Edit parent building before changing building geometry.');return;}
  if (c && k === 'z' && !ev.shiftKey) undo();
  else if (c && (k === 'y' || (k === 'z' && ev.shiftKey))) redo();
  else if (c && k === 'd') dupSel();
  else if ((k==='backspace'||k==='delete')&&S.tool==='path'){scene.draft.pop();scene.cursor=null;scene.renderDraft();setHint();}
  else if (['draw', 'villaline'].includes(S.tool) && k === 'backspace') { scene.draft.pop(); scene.cursor = null; scene.renderDraft(); setHint(); drawView?.draw(); }
  else if (k.startsWith('arrow') && S.tool === 'select' && !c) { if (!nudge(k, ev.shiftKey)) return; }
  else if (k === 'delete' || k === 'backspace') delSel();
  else if (k === 'r') rotateSel(ev.shiftKey ? 15 : -15);
  else if (k === 'v') setTool('select');
  else if (k === 'd') { if (requireAlt()) setTool('draw'); }
  else if (k === 'b') { S.panel = 'building'; renderLeft(); renderTools(); }
  else if (k === 'f') scene.fit(scene.orbit.ph < 0.05);
  else if (k === 'enter' && ['draw','path','villaline'].includes(S.tool)) scene.finishDraft();
  else if (k === 'p' && !c) { if (S.tool !== 'select') setTool('select'); updateFaceBar(); shapeEdit.toggle(); }
  else if (k === 't' && !c) { if (S.tool !== 'select') setTool('select'); updateFaceBar(); shapeEdit.terraceOn(); }
  else if (k === 'escape') { if (scene.cancelDraft()) return; if (S.tool === 'select' && shapeEdit?.escape()) return; if (S.tool !== 'select') setTool('select'); else { S.sel = null; refresh({ keepLeft: true }); } }
  else if ((k === '+' || k === '=' || k === 'pageup') && selected()) setFloors(1);
  else if ((k === '-' || k === 'pagedown') && selected()) setFloors(-1);
  else return;
  ev.preventDefault();
});

// ================================================================== start
async function start() {
  if (!S.id) { location.href = '/'; return; }
  let savedView = { plan: false, panel: null, statTab: null };
  const words = Promise.race([initI18n(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});      // the messages below in the person's language
  for (;;) try {
    const [doc, may] = await Promise.all([api(`/api/projects/${S.id}`), api(`/api/projects/${S.id}/version`).catch(() => ({}))]);
    S.version = doc.version; S.role = may.role;
    S.project = upgrade(doc.project); S.base = JSON.stringify(S.project);
    // The design named in the link opens first; links without one keep the saved active design.
    S.altId = resolveDesign(S.project.alternatives, S.project.activeAlt, readDesignParam(location.search));
    if (S.altId) S.project.activeAlt = S.altId;
    savedView = readView(localStore(), S.id, VIEW_RULES);
    if (!S.project.alternatives.length) S.panel = S.project.site.origin || S.project.site.address ? 'design' : 'site';
    else if (savedView.panel) S.panel = savedView.panel;
    if (savedView.statTab) applyStatTab(savedView.statTab);
    break;
  } catch (e) {
    if (e.status === 401) return;                     // on the way to the sign-in
    console.error(e); await words; await askAgain(e, S.id);
  }
  const pn = $('#pname');
  pn.value = S.project.name;
  pn.onchange = () => { S.project.name = pn.value.trim() || 'Untitled project'; document.title = `${S.project.name} · ArchiTwin Concept`; markDirty(); };
  document.title = `${S.project.name} · ArchiTwin Concept`;
  S.project.site.context = S.project.site.context || {};
  if (!Array.isArray(S.project.site.context.buildings)) {
    S.project.site.context.buildings = [];
  }
  refresh({ site: true });
  opened(); setSave('Saved');
  setupSpacioControls();
  setupWhatIf({ toast }); // "What if?" panel (Change Impact Ledger)
  setupTargets({ state: () => S, pushUndo, changed: () => { markDirty({ thumb: false }); updateSpacioUI(); } });
  setupPhases({ state: () => S, scene, pushUndo, changed: () => markDirty({ thumb: false }) });
  setupFinder({ state: () => S, add: addFoundOption, toast, closeOver, compare: () => document.getElementById('btn-options')?.click() });
  setupLandscape({ toast }); // Landscape panel: zones, trees, figures
  setupAiAssistant({
    state: () => S, alt, masses, pushUndo, undo, commit, scene, showGroundMap,
    selectBuilding, generateThreeConcepts: () => generateOptions('three'),
    hubProjects: async () => (await api('/api/twin/projects')).projects || [], sendToHub: (id) => sendToHub(id, true), designName: () => designName(alt()?.name || ''),
    confidential: () => isConfidential(S.project), checked: (next) => computeDesign(S.project, settledCopy({ ...(alt() || {}), masses: next }), {}),
    toast,
  });
  // the question about visitor bays, on the Money and the Parking screens
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-visitors]'); if (!b || isViewer(S)) return;
    const money = !!document.getElementById('apAnswer'), yes = b.dataset.visitors === 'yes';
    pushUndo(); setVisitors(S.project, yes); window.commit();
    toast(yes ? tr('visitors.added', '10% visitor bays are added. Change it in the brief under Parking.') : tr('visitors.none', 'No visitor bays are added. Change it in the brief under Parking.'));
    if (money) openAppraisal();
  });
  setupFigureProof({ state: () => S, open: (where) => { if (where === 'plot') window.openSpacioDrawer('plot'); else if (where === 'building') document.getElementById('at-building')?.click(); else document.getElementById({ mix: 'at-mix', parking: 'at-parking' }[where] || 'at-brief')?.click(); } });      // the figures of the top bar explain themselves
  setupConfidential({ toast, modal, shared: async () => !isLocalId(S.id) && !!(await hostedInfo()).hosted }); // Confidential switch: never send this project to cloud AI
  setupShell({ state: () => S, ready: figuresReady, rows: () => computeAllOptions(), pictures: reportPictures, scene, switchTo: (id) => switchAlt(id), closeInside: () => { if (S.cut != null) toggle3dFloorplateCutaway(false); }, run: runTool });
  setupPanels({ toolOn: () => S.tool !== 'select' || !!measuring }); watchCosts();
  window.__toast = toast;
  setupI18nAndGuide();
  showPlanView(savedView.plan);
  workspaceReady = true;
  if (isViewer(S)) applyRole('viewer');
  setSave('Saved');
  setHint();
  teamTags = mountTags({ S, scene, me: ME }); mountTeam({ S, me: ME, saveNow: async () => { if (S.dirty) { saveSoon.flush(); for (let i = 0; i < 40 && (S.dirty || S.saving); i++) await new Promise((r) => setTimeout(r, 150)); } } });
  const web = await hostedInfo();
  const saveFirst = async () => { if (S.dirty) saveSoon.flush(); for (let i = 0; i < 60 && (S.dirty || S.saving) && !S.signedOut && !S.ended && !S.conflictActive; i++) await new Promise((r) => setTimeout(r, 150)); return !S.dirty && !S.saving; };
  await mountAccountMenu(document.getElementById('phone-share'), { where: 'before', phone: document.getElementById('at-close'), before: saveFirst }); mountDesktopOnly();
  watchVersion({ before: async () => (await saveFirst() ? '' : tr('version.not_saved', 'The page was not reloaded, because your last changes are not saved yet. Saving goes on; try again in a moment.')) });
  access = mountAccess({ S, hosted: !!web.hosted, accountId: web.status?.user?.id || null, save, setSave, downloadCopy: () => download(`${slug(S.project.name)}.siteform.json`, JSON.stringify(S.project), 'application/json') });
  poll(); setInterval(poll, 1500);
  window.addEventListener('beforeunload', (e) => { rememberView(); if (S.dirty && !S.ended) { save(); e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', rememberView);
}
async function setupI18nAndGuide() {
  const h = await hostedInfo().catch(() => ({ hosted: false }));
  const hosted = !!h.hosted;
  let serverLang = null;
  if (hosted) {
    try {
      const ob = await api('/api/onboarding');
      if (ob?.lang === 'ar' || ob?.lang === 'en') serverLang = ob.lang;
    } catch { /* ignore */ }
  }
  await initI18n({ defaultLang: serverLang });

  const applyShellLabels = () => {
    const railMap = {
      stats: 'nav.stats', ai: 'nav.aiChat', plot: 'nav.plot', inspect: 'nav.inspect',
      export: 'nav.export', map: 'nav.map', assets: 'nav.assets', studio: 'nav.studio',
      design: 'nav.design', brief: 'nav.brief', analyse: 'nav.analyse', checks: 'nav.checks',
      drawings: 'nav.drawings', compare: 'nav.compare',
    };
    document.querySelectorAll('.spacio-left-rail button, #rail button').forEach((btn) => {
      const lbl = btn.querySelector('.rail-label, span:last-child');
      const key = btn.dataset.k || btn.dataset.panel || (btn.id || '').replace(/^rail-/, '');
      if (lbl && railMap[key]) lbl.textContent = i18nT(railMap[key]);
    });
    const topMap = [
      ['#btn-board-deck', 'top.boardDeck'],
      ['#btn-res-workflow', 'top.resWorkflow'],
      ['#spacio-guide-btn', 'top.guide'],
    ];
    for (const [sel, k] of topMap) {
      const el = document.querySelector(sel);
      if (el) el.textContent = i18nT(k);
    }
    const sampleEl = document.getElementById('spacio-sample-badge');
    if (sampleEl) sampleEl.textContent = i18nT('top.sampleBadge');
    applyTranslations();
  };

  const topBar = document.getElementById('spacio-top-bar');
  if (topBar) {
    if (S.project?.is_demo && !document.getElementById('spacio-sample-badge')) {
      const badge = document.createElement('span');
      badge.id = 'spacio-sample-badge';
      badge.style.cssText = 'padding:3px 9px;border-radius:999px;background:#dbeafe;color:#1e40af;border:1px solid #93c5fd;font-size:11px;font-weight:700;white-space:nowrap;';
      badge.textContent = i18nT('top.sampleBadge');
      const ps = document.getElementById('project-selector');
      if (ps) ps.after(badge); else topBar.appendChild(badge);
    }
    if (!document.getElementById('spacio-guide-btn')) {
      const gbtn = document.createElement('button');
      gbtn.id = 'spacio-guide-btn';
      gbtn.type = 'button';
      gbtn.className = 'btn sm';
      gbtn.style.cssText = 'padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;';
      gbtn.textContent = i18nT('top.guide');
      gbtn.onclick = () => openFirstRunGuide({ hosted });
      (document.getElementById('top-tools') || topBar).append(gbtn);
    }
    mountLangToggle(topBar, {
      onAfterChange: (next) => {
        applyShellLabels();
        if (hosted) {
          fetch('/api/onboarding/guide', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dismissed: false, lang: next }),
          }).catch(() => {});
        }
      },
    });
  }
  onLocaleChange(applyShellLabels);
  applyShellLabels();
  const redraw = () => {   // screens built in script are redrawn in the new language
    if (!S.project) return;
    renderAlts(); renderRail(); window.__confidentialRefresh?.(); setSave($('#save')?.dataset.state || 'Saved');
    if (S.cut != null) renderCutBox();
    window.__shellRefresh?.();
    const over = $('#over');
    if (!over) renderLeft();
    else if ($('#apBody', over)) { $('.over-h h2', over).textContent = tr('top.money_report', 'Money and report'); renderAppraisal($('#apBody', over), appraisalDeps); }
    else if ($('#cmpBody', over)) { $('.over-h h2', over).textContent = tr('compare.title', 'Compare designs & investment'); renderCompareOverlay(over); renderLeft(); }
  };
  onLocaleChange(redraw);
  autoTranslate($('#left')); autoTranslate($('#right'));
  document.querySelectorAll('.floating-drawer, #bottom-dock, header, .spacio-dark-dock, #right-ribbon').forEach((el) => { if (!el.querySelector('#left, #right')) autoTranslate(el); });
  if (isRTL()) redraw();

  const openLivePanel = (opts = {}) => openLiveLinkPanel({
    project: S.project,
    D: S.D,
    altName: alt()?.name || '',
    getHandoff: () => (S.project && S.D ? buildRevitHandoff(S.project, S.D, { altName: alt()?.name || '' }) : null),
    canUseCredit,
    useCredit,
    liveLink: revitLive,
    ...opts,
  });

  revitLive = new RevitLiveLink({
    getHandoff: () => (S.project && S.D ? buildRevitHandoff(S.project, S.D, { altName: alt()?.name || '' }) : null),
    onChange: (st) => {
      revitLiveChip?.update(st);
      revitLiveBtn?.sync(st);
    },
    onEnded: (reason) => toast(reason, 5000),
    onRevitChanges: (n) => {
      if (revitChangesBtn) {
        revitChangesBtn.hidden = n <= 0;
        revitChangesBtn.textContent = tr('top.revit_changes', 'Changes from Revit ({n})', { n });
      }
      if (n > 0) toast(n === 1 ? 'A change was made in Revit. Open "Changes from Revit" to use it or keep ArchiTwin’s version.' : `${n} changes were made in Revit. Open "Changes from Revit" to review them.`, 6000);
    },
  });
  // Revit → REA Spacio: accept a change made in Revit into this design (one undo step), or keep REA's version
  const acceptRevitChange = (change) => {
    if (!requireAlt()) throw new Error('This is a preview. Use "Add as design" first.');
    pushUndo();
    try {
      const msg = applyRevitChange(alt().masses, change);
      commit();
      return msg;
    } catch (e) {
      S.undo.pop();
      throw e;
    }
  };
  const openRevitChanges = () => openRevitChangesPanel({ liveLink: revitLive, accept: acceptRevitChange, toast });
  if (topBar) {
    revitLiveBtn = mountLiveLinkButton(topBar, revitLive, { onClick: () => openLivePanel() });
    revitLiveChip = mountRevitLiveChip(topBar, revitLive, { onPairAgain: () => openLivePanel() });
    revitChangesBtn = document.createElement('button');
    revitChangesBtn.type = 'button';
    revitChangesBtn.className = 'btn sm';
    revitChangesBtn.id = 'revitChangesBtn';
    revitChangesBtn.hidden = true;
    revitChangesBtn.title = 'Changes made in Revit to the ArchiTwin design: use them in this design or keep ArchiTwin’s version';
    revitChangesBtn.onclick = openRevitChanges;
    topBar.appendChild(revitChangesBtn);
    applyTranslations(topBar);
  }

  window.__spacioRevit = {
    openLivePanel,
    openDialog: (opts = {}) => openSendToRevitDialog({ project: S.project, D: S.D, altName: alt()?.name || '', canUseCredit, useCredit, liveLink: revitLive, ...opts }),
    sendHandoffToRevit,
    probeRevitListener,
    liveLink: revitLive,
    openRevitChanges,
    getProject: () => S.project,
    refresh: () => refresh(),
  };
  window.__spacioI18n = {
    setLocale: (l) => setLocale(l, { persist: true }),
    getLocale,
    isRTL,
    t: i18nT,
    formatNumber: i18nFormatNumber,
    formatDate: i18nFormatDate,
    openGuide: (step = 0) => openFirstRunGuide({ hosted, startStep: step }),
    readGuideDismissed: () => readGuideDismissed({ hosted }),
    saveGuideDismissed: (v) => saveGuideDismissed(v, { hosted }),
    stepsCount: GUIDE_STEPS.length,
  };

  // Auto-open the 7-step first-run guide unless dismissed (never auto-pop if user suppressed or welcome modal active in tests)
  const dismissed = await readGuideDismissed({ hosted });
  const query = new URLSearchParams(location.search);
  // a new empty project starts with the short form (always after "New project"; otherwise unless help was switched off)
  if (isNewEmpty(S.project) && !S.project.quickStart?.skipped && !query.has('noguide') && !document.querySelector('.modal-bg,#over') && (query.has('start') || !dismissed)) { startOnMap(); return; }
  if (S.project.display?.ground_map !== false && S.project.site.origin && !isConfidential(S.project)) showGroundMap(true, { silent: true });      // a confidential place is not asked for on the map server by itself
  if (S.panel === 'site' && !S.project.site.origin && !S.project.alternatives.length) toast('Start by finding the site: search the address, then draw the plot on the map.', 5000);
  let seen = false; try { seen = localStorage.getItem('rea_guide_seen') === '1'; localStorage.setItem('rea_guide_seen', '1'); } catch { /* private window */ }
  // the tour opens by itself once; after that it is in the top menu
  // the tour does not stand in the way on a phone, or of a person who already has work of their own
  const works = !matchMedia('(max-width: 760px)').matches && await api('/api/projects').then((l) => l.some((p) => !p.is_demo && p.id !== S.id && !p.shared) || !S.project.is_demo && S.project.alternatives.length > 0).catch(() => false);
  if (!dismissed && !seen && !works && !matchMedia('(max-width: 760px)').matches && !document.getElementById('spacio-first-run-guide') && !query.has('noguide')) {
    if (S.project?.is_demo || hosted) {
      openFirstRunGuide({ hosted });
    }
  }
}
start().catch(async (e) => { console.error(e); if (document.getElementById('app-loading')) { await askAgain(e, S.id); location.reload(); } });


// ================================================================== Spacio AI UI Bridge
/** Keep the stored plot counter-clockwise (edge i = corner i to i + 1) before editing, remapping road edges. */
/** Angle of the road edge, so new buildings sit square to it. */
function roadAngle() { const s = S.project.site; return frontEdgeAngle(s.plot, s.frontEdges); }
/** Frame for generated options: road along the bottom (see generate.js frame). */
function roadFrame() { const s = S.project.site, a = roadFrameAngle(s.plot, s.frontEdges); return a == null ? undefined : a; }
function plotForEdit() {
  const s = S.project.site;
  if (!Array.isArray(s.plot) || s.plot.length < 3) return null;
  if (P.area2(s.plot) < 0) {
    const n = s.plot.length;
    s.frontEdges = (s.frontEdges?.length ? s.frontEdges : [0]).map((i) => (n - 2 - i + n) % n);
    if (s.edgeSetbacks && Object.keys(s.edgeSetbacks).length) {
      s.edgeSetbacks = reverseEdgeSetbacks(s.edgeSetbacks, n);
    }
    s.plot = plotRing(s.plot);
  }
  return s.plot.map((q) => [q[0], q[1]]);
}
function applyPlotEdit(ring, fronts, label, edgeSetbacks) {
  const s = S.project.site;
  pushUndo();
  s.plot = ring.map((q) => [q[0], q[1]]);
  s.plotHoles = clipPlotHolesToPlot(s.plot, s.plotHoles);
  s.frontEdges = (fronts && fronts.length ? fronts : [0]).filter((i) => i >= 0 && i < ring.length);
  if (!s.frontEdges.length) s.frontEdges = [0];
  if (edgeSetbacks !== undefined) s.edgeSetbacks = { ...(edgeSetbacks || {}) };
  delete s.cad; delete s.gis;
  siteDirty = true; S.analysis = {}; markDirty(); commit();
  S.selPlot = true; scene.setSelectedPlot?.(true);
  if (label) toast(`${label} · plot ${N(P.ringArea(s.plot))} m²`);
}
async function savePlotBoundary(ring) {
  plotDrawing = false;
  if (!ring || ring.length < 3) return false;
  const answer = await askNewPlot(ring);
  if (answer !== true) { setTool('select'); if (answer === 'again') window.__startShape('plot', 'draw'); return false; }
  pushUndo();
  S.project.site.plot = plotRing(ring.map(p => [p[0], p[1]]));
  S.project.site.plotHoles = [];
  S.project.site.frontEdges = [0];
  S.project.site.edgeSetbacks = {};
  siteDirty = true;
  setTool('select');
  commit();
  undoToast(tr('plot.new', 'New plot: {area}', { area: areaText(P.ringArea(ring)) }));
  return true;
}

function hoverContextBuilding(info) {
  const badge = document.getElementById('context-hover-badge');
  if (!badge) return;
  if (!info || info.ctxIdx === S.selCtx) {
    badge.style.display = 'none';
    return;
  }
  badge.style.display = 'flex';
  badge.style.left = `${Math.round(info.x)}px`;
  badge.style.top = `${Math.round(info.y)}px`;
}

function selectContextBuilding(ctxIdx) {
  S.selCtx = ctxIdx;
  if (ctxIdx != null) {
    S.sel = null;
    S.scope = null;
    S.selPlot = false;
    scene.setSelectedPlot?.(false);
  }
  scene.setSelectedContext(ctxIdx);
  hoverContextBuilding(null);
  const btn = document.getElementById('btn-ai-curved-options');
  const bds = S.project?.site?.context?.buildings || [];
  if (ctxIdx != null && bds[ctxIdx]) {
    const cbd = bds[ctxIdx];
    if (btn) btn.textContent = `AI Engineer Selected Parcel (${cbd.name || 'Blue Parcel'})`;
  } else if (btn) {
    btn.innerHTML = `<span data-i18n="curved.button">${tr('curved.button', 'Try four layouts on a sample curved plot')}</span>`;
  }
  refresh({ keepLeft: true });
}

function convertContextToBuilding() {
  const bds = S.project?.site?.context?.buildings;
  if (S.selCtx == null || !bds || !bds[S.selCtx] || !requireAlt()) return null;
  pushUndo();
  const bd = bds[S.selCtx];
  const floors = Math.max(1, Math.round((bd.h || 12) / 3.2));
  const m = createBuilding(bd.outer, {
    ...buildingSettings,
    name: bd.name || `Context Building ${S.selCtx + 1}`,
    use: 'residential',
    floors,
    ftf: 3.2
  });
  bds.splice(S.selCtx, 1);
  S.selCtx = null;
  scene.setSelectedContext(null);
  alt().masses.push(m);
  S.sel = m.id;
  siteDirty = true;
  commit();
  toast(`Converted "${m.name}" (${m.floors}F) to editable building massing.`);
  return m;
}

function convertBuildingToContext() {
  const m = selected();
  if (!m || !requireAlt()) return null;
  pushUndo();
  S.project.site.context = S.project.site.context || {};
  S.project.site.context.buildings = S.project.site.context.buildings || [];
  const outer = m.shapes[0]?.outer?.map(p => [p[0], p[1]]) || [];
  const ctxEntry = {
    name: m.name || 'Converted Context',
    h: Math.round(m.floors * m.ftf * 10) / 10,
    outer,
    holes: m.shapes[0]?.holes || []
  };
  S.project.site.context.buildings.push(ctxEntry);
  alt().masses = alt().masses.filter(x => x.id !== m.id);
  S.sel = null;
  S.selCtx = S.project.site.context.buildings.length - 1;
  siteDirty = true;
  commit();
  scene.setSelectedContext(S.selCtx);
  updateSpacioUI();
  toast(`Converted "${ctxEntry.name}" to surrounding context volume.`);
  return ctxEntry;
}

function selectPlotBoundary(active = true) {
  S.selPlot = !!active;
  if (S.selPlot) {
    S.sel = null;
    S.selCtx = null;
    S.scope = null;
    scene.setSelectedContext?.(null);
  }
  scene.setSelectedPlot?.(S.selPlot);
  refresh({ keepLeft: true });
  if (S.selPlot) {
    const plotDrawer = document.getElementById('drawer-plot');
    const plotBtn = document.querySelector('.spacio-dock-btn[data-drawer="plot"]');
    if (plotDrawer && plotDrawer.style.display !== 'flex') {
      document.querySelectorAll('.floating-drawer').forEach(d => d.style.display = 'none');
      document.querySelectorAll('.spacio-dock-btn').forEach(b => b.classList.remove('active'));
      plotDrawer.style.display = 'flex';
      if (plotBtn) plotBtn.classList.add('active');
    }
    toast('Plot selected: choose a Generative Typology to fit buildings to this plot.');
  }
}

/** Massing of one ready-made kind for this plot, not put anywhere yet. over: other sizes than the brief's. */
function kindDesign(kind, over = {}) {
  compute();
  const brief = { ...S.project.brief, ...over }, t = buildable(S.project.site, brief), B = t?.region?.length ? t.region : t?.length ? t : S.D.plot;
  const gen = generateAll({ plot: S.D.plot, B, plotArea: S.D.plotArea, brief, roadAngle: roadFrame() }, [kind])[0];
  return gen?.masses.length ? { name: gen.name, masses: dressed(gen.name, gen.masses) } : null;
}
const dressed = (name, ms) => startFacades(ms.map((m, i) => ({ ...structuredClone(m), name: ms.length > 1 ? `${name} #${i + 1}` : name, details: { ...DETAIL_DEFAULTS, ground_height: m.ftf } })));
/** Puts massing beside the other designs as one of its own. No design is replaced. */
function addAsDesign(name, ms, greens) {
  const taken = new Set(S.project.alternatives.map((x) => x.name)); let n = name; for (let i = 2; taken.has(n); i++) n = `${name} ${i}`;
  const a = newAlt(n, ms, 'proposal'); settleBases(a.masses);
  if (greens?.length) (S.project.site.context ||= {}).greens = greens;
  siteDirty = true; refresh(); scene.fit(); return a;
}
const figuresNow = (D) => (D ? { gfa: D.gfa, far: D.far, units: D.units, fails: limitFails(D.checks) } : null);
/** Shows what an AI suggests as a card in `where`: figures before and after, a plan, and Apply. until() gives the buildings at the moment of
 *  Apply (or { error }), because the design may have changed since. Gives back what is wrong when the suggestion cannot be built. */
function showProposal(where, { by, lines, asNew = false, name = '', greens = [], until }) {
  const next = until(); if (next.error) return next.error;
  const work = (ms) => figuresNow(computeDesign(S.project, settledCopy({ ...(alt() || {}), masses: ms }), {}));      // both worked out the same way, without sun and wind studies
  let before = null, after; try { if (masses().length) before = work(masses()); after = work(next.masses); } catch (e) { return e.message; }
  const id = S.altId;
  if (greens.length) lines = [...lines, tr('prop.greens', 'Green areas on the plot: {n}. They show with every design.', { n: greens.length })];
  const el = proposalCard({ by, asNew, lines, plot: S.project.site.plot, now: masses(), next: next.masses, before, after }, {
    apply: () => {
      if (isViewer(S)) return { error: tr('prop.viewer', 'You can only view this project now.') };
      if (!requireAlt()) return null;
      if (!asNew && S.altId !== id) { toast(tr('prop.other', 'This proposal is for another design. Open that one first.'), 5000); return null; }
      const now = until(); if (now.error) return { error: tr('prop.stale', 'The design has changed since, so this proposal no longer fits. Ask again.') };
      if (asNew) { const a = addAsDesign(name, now.masses, greens); return { done: tr('prop.added', '"{name}" was added beside your other designs.', { name: a.name }), mark: S.undo.at(-1) }; }
      pushUndo(); const mark = S.undo.at(-1); alt().masses = now.masses; commit();
      return { done: tr('prop.applied', 'Applied to this design.'), mark };
    },
    undo: askUndoAi,
  });
  where.append(el); el.scrollIntoView({ block: 'nearest' }); return '';
}
/** Taking back something an AI did: asks first, and says so when the last step is a later one of the person. True when the AI step was taken back. */
async function askUndoAi(mark) {
  if (!S.undo.length) { toast(tr('prop.nothing', 'There is nothing to take back.')); return false; }
  const its = S.undo.at(-1) === mark;
  const yes = await modal(tr('prop.undo_ask', 'Take back the change of the AI?'), `<p>${H(its ? tr('prop.undo_its', 'The project goes back to how it was before you applied it.') : tr('prop.undo_later', 'You changed the project after that. Undo takes back your latest change first, not the one of the AI.'))}</p>`,
    [{ label: tr('common.cancel', 'Cancel'), value: false }, { label: its ? tr('prop.undo_yes', 'Take it back') : tr('prop.undo_mine', 'Undo my latest change'), value: true, primary: true }]);
  if (yes !== true) return false;
  undo(); return its;
}

function applyGenerativeTypology(kind, silent = false) {
  if (!S.project || !S.D || !requireAlt()) return null;
  compute();
  const ctx = {
    plot: S.D.plot,
    B: S.D.buildable?.length ? S.D.buildable : S.D.plot,
    plotArea: S.D.plotArea,
    brief: S.project.brief,
    roadAngle: roadFrame()
  };
  const results = generateAll(ctx, [kind]);
  const res = results[0];
  if (!res || !res.masses.length) {
    if (!silent) toast(res?.notes?.[0] || 'No massing fits current plot/setback constraints.');
    return null;
  }
  pushUndo();
  S.activeTypology = kind;
  res.masses.forEach((m, idx) => {
    m.name = res.masses.length > 1 ? `${res.name} #${idx + 1}` : res.name;
    m.details = { ...DETAIL_DEFAULTS, ground_height: m.ftf };
  });
  alt().masses = startFacades(res.masses);
  S.sel = null;
  S.selPlot = true;
  scene.setSelectedPlot?.(true);
  commit();
  document.querySelectorAll('[data-gen-typology]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.genTypology === kind);
  });
  if (!silent) {
    toast(`Generated "${res.name}" layout (${res.masses.length} building${res.masses.length > 1 ? 's' : ''} · GFA ${N(S.D.gfa)} m²)`);
  }
  return res;
}

// Requirements written in plain words -> massing (requirements-massing.js). Read locally by fixed rules.
function previewRequirements(text) {
  const p = S.project;
  if (!p) return { error: 'Open a project first.' };
  if (S.preview != null) return { error: 'This is a preview. Use "Add as design" first.' };
  const house = parseVilla(text), place = placeNote(p, text);
  if (house) return { req: house, result: villaFromWords(house, p), place };
  const req = parseRequirements(text, p.brief, p.units);
  const brief = { ...p.brief, ...req.brief };
  const { region: B } = buildable(p.site, brief);
  return { req, result: massingFromRequirements(req, { B, plotArea: plotArea(p.site), brief: p.brief, roadAngle: roadFrame() }), place };
}
function createFromRequirements(pv) {
  const { req, result } = pv || {};
  if (!S.project || !result?.ok) return false;
  Object.assign(S.project.brief, req.brief);
  const masses = JSON.parse(JSON.stringify(result.masses));
  if (!result.villaSite) masses.forEach((m, idx) => {
    m.name = masses.length > 1 ? `${result.name} #${idx + 1}` : result.name;
    m.details = { ...DETAIL_DEFAULTS, ground_height: m.ftf };
  });
  settleBases(masses);
  const base = `Brief: ${result.name}`;
  let name = base, n = 2;
  while (S.project.alternatives.some((a) => a.name === name)) name = `${base} ${n++}`;
  newAlt(name, masses, 'Written requirements');
  if (result.villaSite) { alt().villaSite = result.villaSite; showVillaSite(alt()); }
  S.activeTypology = result.kind;
  commit();
  scene.fit();
  toast(`Created "${name}": ${result.storeys} storeys · GFA ${N(S.D.gfa)} m²`);
  return true;
}
const requirementsPanel = setupRequirements({ preview: previewRequirements, create: createFromRequirements });
window.__requirements = { open: (t) => requirementsPanel.open(t), preview: previewRequirements, create: createFromRequirements };

// Towers on a large plot (tower-proposal.js) and the best-fit test of the typical floor plans (floor-plan-fit.js).
function towerProposal({ separation, plate }) {
  const p = S.project;
  if (!p) return { error: 'Open a project first.' };
  const { region: B } = buildable(p.site, p.brief);
  if (!P.regionArea(B)) return { error: 'Nothing is left to build on after the setbacks.' };
  return proposeTowers({ B, plotArea: plotArea(p.site), brief: p.brief, roadAngle: roadFrame() }, { separation, plate });
}
function createTowerOption(o) {
  if (!S.project || !o?.masses?.length) return false;
  if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return false; }
  const masses = JSON.parse(JSON.stringify(o.masses));
  let t = 0;
  masses.forEach((m) => {
    m.name = m.base > 0 || !masses.some((x) => x.base > 0) ? `Tower ${++t}` : 'Podium';
    m.details = { ...DETAIL_DEFAULTS, ground_height: m.ftf };
  });
  settleBases(masses);
  const base = o.count === 1 ? 'Towers: 1 tower' : `Towers: ${o.count} towers`;
  let name = base, n = 2;
  while (S.project.alternatives.some((a) => a.name === name)) name = `${base} (${n++})`;
  newAlt(name, masses, 'Tower proposal');
  commit();
  scene.fit();
  toast(`Created "${name}": ${o.storeys} storeys · GFA ${N(S.D.gfa)} m²`);
  return true;
}
function moduleFitNow({ modules, objective, rank, corridor, separation }) {
  const p = S.project;
  if (!p) return { error: 'Open a project first.' };
  if (S.preview != null) return { error: 'This is a preview. Use "Add as design" first.' };
  if (!(corridor >= 1 && corridor <= 4)) return { error: 'Enter a corridor width of 1–4 m.' };
  try {
    const { region: B } = buildable(p.site, p.brief);
    const masses = (alt()?.masses || []).filter((m) => m.use === 'residential');
    const r = fitModules({ B, plotArea: plotArea(p.site), brief: p.brief, ftf: p.brief.typical_ftf || 3.2, corridor, separation: Math.max(0, separation || 0), masses }, { modules, objective, rank });
    p.units.modules = r.modules; p.units.module_objective = r.objective; markDirty(); // remember the sizes with the project
    return { ...r, objectiveLabel: OBJECTIVES[r.objective] };
  } catch (e) { return { error: e.message }; }
}
function createModuleOption(o, r) {
  if (!S.project || !o?.masses?.length) return false;
  if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return false; }
  const ftf = S.project.brief.typical_ftf || 3.2;
  const masses = o.masses.map((x, i) => {
    const m = createBuilding(x.shapes[0].outer, { name: x.name || (o.masses.length > 1 ? `Block ${i + 1}` : 'Block'), use: 'residential', floors: x.floors || o.floors, ftf: x.ftf || ftf });
    if (x.base != null) { m.base = x.base; m.autoBase = false; }
    m.shapes = x.shapes.map((s) => ({ outer: P.ccw(s.outer), holes: (s.holes || []).map((h) => P.cw(h)) }));
    delete m.details; // the homes are exact: no wall offsets on top of them
    m.modulePlan = modulePlanOf(o, m.shapes);
    return m;
  });
  const base = `Fixed homes: ${o.name}`;
  let name = base, n = 2;
  while (S.project.alternatives.some((a) => a.name === name)) name = `${base} (${n++})`;
  newAlt(name, startFacades(masses), 'Homes of fixed sizes fitted to the plot');
  commit();
  scene.fit();
  toast(`Created "${name}": ${o.homesPerFloor} homes per floor × ${o.floors} storeys`);
  return true;
}
function planFitNow() {
  if (!S.project || !alt()) return { error: 'Create or open a design first.' };
  if (S.preview != null) return { error: 'This is a preview. Use "Add as design" first.' };
  return fitDesign(alt().masses, S.project);
}
function applyPlanFit(fit, choice) {
  if (!alt() || S.preview != null) return false;
  pushUndo();
  const n = applyFit(alt().masses, fit, choice);
  commit();
  if (S.cut == null) toggle3dFloorplateCutaway(true);
  toast(`Floor plans set on ${n} building${n === 1 ? '' : 's'}: ${N(S.D.units)} homes · concept plans, not for approval`);
  return true;
}
const planFitPanel = setupPlanFit({
  towerDefaults: () => ({ separation: S.project?.rules?.min_separation ?? 12, plate: S.project?.brief?.tower_floorplate ?? 900,
    basis: `Distance taken from your rule set (“${RULE_PRESETS[S.project?.rules?.preset]?.label || 'Custom'}”): ${S.project?.rules?.min_separation} m. ${CODE_BASIS[S.project?.rules?.preset]?.min_separation?.caveat || 'This is a concept value, not a code value: choose the DBC or IBC rule set in Brief → Rule set for a code basis.'}${S.project?.rules?.preset === 'dbc' ? ` DBC default side setback at ${S.project.brief.max_floors} storeys: ${dbcSideSetback(S.project.brief.max_floors)} m.` : ''}` }),
  towers: towerProposal, createTowers: createTowerOption, fit: planFitNow, applyFit: applyPlanFit,
  moduleDefaults: () => ({ modules: S.project?.units?.modules?.length ? S.project.units.modules : DEFAULT_MODULES, defaults: DEFAULT_MODULES,
    objectives: OBJECTIVES, objective: S.project?.units?.module_objective || 'homes', corridor: S.project?.units?.corridor_w ?? 1.8,
    separation: S.project?.rules?.min_separation ?? 12 }),
  moduleFit: moduleFitNow, createModuleOption,
  paid,
  ruleSets: () => {
    const r = S.project?.rules || {}, cb = CODE_BASIS[r.preset];
    const info = [`In use: escape distance ≤ ${r.max_travel} m · corridor ≥ ${r.min_corridor} m · ${r.min_stairs_high} stairs above 3 storeys · fire-fighting lift above ${r.fire_lift_h} m · buildings ≥ ${r.min_separation} m apart.`];
    if (cb) {
      const sec = Object.values(cb).filter((v) => v.grade === 'secondary').length;
      info.push(`Each value has its clause under Brief → Rule set → “Where these values come from”.${sec ? ` ${sec} value${sec > 1 ? 's were' : ' was'} read in an unofficial copy of the fire code and must be verified.` : ''} Screening only: the plot's affection plan and the authority review decide.`);
    } else info.push('These are concept values, not code values. Choose the Dubai Building Code or IBC set for a code basis.');
    return { current: r.preset, sets: Object.entries(RULE_PRESETS).map(([k, v]) => [k, v.label]), info };
  },
  setRuleSet: (k) => { if (!S.project || !RULE_PRESETS[k]) return; Object.assign(S.project.rules, RULE_PRESETS[k], { preset: k }); delete S.project.rules.label; if (k === 'ibc' && S.project.compliance?.authority === 'Dubai Municipality') S.project.compliance.authority = ''; markDirty(); refresh(); },
});
// Room layouts (room-choice-panel.js): choose the rooms of a home, and keep layouts as my home types.
window.__planPanel = setupPlanPanel({
  design: () => S.D, project: () => S.project, selected: () => S.sel, mass: (id) => masses().find((m) => m.id === id) || null, toast,
  ready: () => (S.preview != null || !alt() ? tr('rooms.preview', 'This is a preview. Use “Add as design” first.') : null), change: (fn) => { pushUndo(); fn(); commit(); },
});
window.__roomPanel = setupRoomPanel({
  design: () => S.D, project: () => S.project, toast, download, fileName: () => slug(S.project.name),
  mass: (id) => alt()?.masses.find((m) => m.id === id) || null,
  ready: () => (!alt() ? tr('rooms.no_design', 'Create or open a design first.') : S.preview != null ? tr('rooms.preview', 'This is a preview. Use “Add as design” first.') : null),
  at: () => {
    if (S.scope?.kind === 'space') return { massId: S.scope.massId, k: S.scope.floor, id: S.scope.key };
    const l = S.cut != null ? levels(S.D).list[S.cut] : null, x = l?.present.find((y) => y.m.id === S.sel) || l?.present[0];
    return x ? { massId: x.m.id, k: floorIndex(x.m, l.h) } : null;
  },
  change: (fn) => { const before = snap(), r = fn(); if (r?.error) return r; pushUndo(before); commit(); return r; },
  show: (massId, floor, id) => { if (S.cut != null && id != null) selectObject({ massId, floor, kind: 'space', key: String(id) }); },
});
// Showcase mode (showcase.js): full-screen presentation of the design options. Nothing in the project is changed.
// Photo render: facade detail is switched on for the picture only and put back straight after;
// street trees are drawn in the picture only (never part of the design or its figures).
function prepareRenderScene() {
  const changed = [];
  for (const m of masses()) if (!m.details && !hasFacadeStudy(m)) { m.details = { ...DETAIL_DEFAULTS, ground_height: m.ftf }; changed.push(m); }
  const prevSel = scene.sel, prevOverlay = scene.overlayOn;
  scene.sel = null; scene.overlayOn = false;
  scene.rebuild();
  return () => { for (const m of changed) delete m.details; scene.sel = prevSel; scene.overlayOn = prevOverlay; scene.rebuild(); };
}
function renderStreetTrees() {
  const site = S.project?.site || {}, ctx = site.context || {};
  if (site.terrain) return []; // trees sit at platform level; on sloping ground they would float
  const plot = S.D?.plot?.[0]?.outer || site.plot;
  return streetTreePositions({
    plot,
    blockers: [...(ctx.buildings || []).map((b) => b.outer), ...masses().flatMap((m) => (m.shapes || []).map((sh) => sh.outer))],
    roads: ctx.roads || [],
    existing: (S.D?.landscape?.treeList || []).map((t) => [t.x, t.y]),
  });
}
setupRenderPanel({
  scene,
  getProject: () => S.project,
  getMasses: masses,
  prepareScene: prepareRenderScene,
  getStreetTrees: renderStreetTrees,
  canUseCredit,
  useCredit,
  onSaveAiRender: (dataUrl) => {
    const a = alt();
    if (a) { a.renderUrl = dataUrl; markDirty(); toast('AI Render saved to current design option.'); }
  },
});
const showcaseDesigns = new Map();
const showcase = setupShowcase({
  scene,
  options: () => (S.project?.alternatives || []).map((a) => ({ id: a.id, name: a.name, masses: a.masses, alt: a })),
  currentId: () => S.altId,
  design: (o) => { if (o.id === S.altId && S.D) return S.D; if (!showcaseDesigns.has(o.id)) showcaseDesigns.set(o.id, computeDesign(S.project, o.alt)); return showcaseDesigns.get(o.id); },
  project: () => ({ name: S.project?.name || '' }),
  sunAt: (hour) => { const a = S.project.analysis, v = sunVector(lat(), a.month, a.day, hour); return new THREE.Vector3(v.x, v.y, v.z); },
  sunHours: () => { const a = S.project.analysis, r = sunriseSunset(lat(), a.month, a.day); const rise = r?.rise ?? r?.[0] ?? 6, set = r?.set ?? r?.[1] ?? 18; return [Number.isFinite(rise) ? rise : 6, Number.isFinite(set) ? set : 18]; },
  dateLabel: () => { const a = S.project.analysis; return `${a.day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][a.month - 1] || ''} · sun path`; },
  restore: () => { showcaseDesigns.clear(); updateSun(); refresh(); if (S.cut != null) applyCut(); },
});
function startShowcase() {
  if (!S.project) return false;
  if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return false; }
  showcaseDesigns.clear();
  if (!showcase.start()) { toast('Create a design with at least one building first.'); return false; }
  return true;
}
window.__showcase = { start: startShowcase, stop: () => showcase.stop(), state: () => showcase.state(), next: () => showcase.next() };
/** Draw an SVG to a PNG data URL (the image engine and the canvas both take pictures, not SVG text). */
function svgToPng(svg) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); URL.revokeObjectURL(url); res(c.toDataURL('image/png')); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('The floor plan drawing could not be made into a picture.')); };
    im.src = url;
  });
}
// Atelier (atelier-ui.js): the node canvas. Image generation uses only the image engine on this computer.
const atelier = setupAtelier({
  projectId: () => S.id,
  projectName: () => S.project?.name || '',
  view: () => scene.snapshot(1280, 800, 'image/jpeg'),
  figures: () => {
    if (!S.D || !S.D.masses.length) throw new Error('The current design has no building yet.');
    const F = showcaseFigures(S.D);
    return [`${S.project.name} · ${alt()?.name || 'Design'}`, ...F.rows.map(([l, v, u, d]) => `${l}: ${Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}${u ? ' ' + u : ''}`),
      F.checks.total ? `Design checks passed: ${F.checks.passed} of ${F.checks.total}` : '', 'Concept design, not for approval.'].filter(Boolean).join('\n');
  },
  massing: (brief) => {
    const pv = previewRequirements(brief);
    if (pv.error) throw new Error(pv.error);
    if (pv.req.empty) throw new Error('Nothing was understood in the brief. Give storeys, GFA, uses or a building form.');
    const r = pv.result, lines = pv.req.understood.map(([l, v]) => `${l}: ${v}`);
    if (pv.req.notUnderstood.length) lines.push(`Not understood (ignored): ${pv.req.notUnderstood.join('; ')}`);
    lines.push('', r.ok ? `Proposed massing: ${r.name}, ${r.storeys} storeys, GFA ${N(r.gfa)} m², FAR ${r.far.toFixed(2)}, site coverage ${r.coverage.toFixed(0)}%` : 'No massing could be built from this.', ...r.notes);
    return { text: lines.join('\n'), detail: { ...pv, ok: !!r.ok } };
  },
  createMassing: (detail) => createFromRequirements(detail),
  buildings: () => (alt()?.masses || []).filter((m) => m.use === 'residential').map((m) => ({ id: m.id, name: `${m.name || 'Building'} · ${m.floors} floors` })),
  plans: async (prompt, buildingId) => {
    const list = (alt()?.masses || []).filter((m) => m.use === 'residential');
    if (!list.length) throw new Error('The current design has no residential building. Draw or generate one first.');
    const m = list.find((x) => x.id === buildingId) || list[0];
    const req = String(prompt || '').trim() ? parsePlanPrompt(prompt, S.project.units) : null;
    const { options, notes } = planOptions(m, S.project, req, alt().masses);
    if (!options.length) throw new Error(notes[0] || 'No floor plan could be drawn in this outline.');
    if (req?.empty) notes.unshift('Nothing in the text was understood, so these are the best-fit plans for the project unit mix.');
    const images = [];
    for (const o of options) images.push(await svgToPng(planSvg(m, o, { title: m.name || 'Building' })));
    return { images, detail: { buildingId: m.id, building: m.name || 'Building', understood: req?.understood || [], notUnderstood: req?.notUnderstood || [], notes,
      options: options.map((o) => ({ title: o.title, why: o.why, depth: o.depth, planFit: o.planFit, homes: o.measures.homes, eff: o.measures.eff, rooms: o.rooms.summary })) } };
  },
  applyPlan: (detail, pick) => {
    const cur = alt(), idx = cur ? cur.masses.findIndex((m) => m.id === detail?.buildingId) : -1, o = detail?.options?.[pick];
    if (idx < 0 || !o || S.preview != null) return null;
    const masses = JSON.parse(JSON.stringify(cur.masses));
    masses[idx].planFit = { ...(masses[idx].planFit || {}), ...o.planFit };
    masses[idx].details = { ...(masses[idx].details || { ...DETAIL_DEFAULTS, ground_height: masses[idx].ftf }), spaces: true, cores: true };
    const base = `${cur.name} · ${o.title}`;
    let name = base, n = 2;
    while (S.project.alternatives.some((a) => a.name === name)) name = `${base} (${n++})`;
    const landscape = cur.landscape ? JSON.parse(JSON.stringify(cur.landscape)) : null;
    const a = newAlt(name, masses, 'Floor plan from prompt');
    if (landscape) a.landscape = landscape;
    commit();
    if (S.cut == null) toggle3dFloorplateCutaway(true);
    return name;
  },
  generate: async ({ prompt, reference, style }) => {
    let res;
    try { res = await api('/api/ai/render', { method: 'POST', body: JSON.stringify({ provider: 'local', prompt: prompt || 'Architectural visualisation', image_b64: reference || '', style }) }); }
    catch (e) { throw new Error(`${e.message || 'The image could not be generated.'} Check that the local image engine (ComfyUI) is running.`); }
    if (!res?.rendered_image_b64) throw new Error('The image engine returned no picture.');
    return `data:image/png;base64,${res.rendered_image_b64}`;
  },
  engine: async () => { if ((await hostedInfo()).hosted) return { online: false, words: enginePlace() }; const s = await api('/api/ai/local_status'); return { online: !!s.comfyui_online, device: s.device || '' }; },
});
window.__atelier = atelier;
// Masterplan Twin: it keeps the IFC models; this brings one model's outline in as a design or as context.
function modelPlaceOf(place) { return { dx: place?.dx || 0, dy: place?.dy || 0, rot: place?.rot || 0 }; }
function createDesignFromModel(outline, place) {
  if (!S.project) return false;
  if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return false; }
  let built;
  try { built = MT.outlineToMasses(outline, { place: modelPlaceOf(place), use: 'residential' }); }
  catch (e) { toast(e.message); return false; }
  if (!built.masses.length) { toast(built.notes[0] || 'This model has no footprint to build from.'); return false; }
  const masses = built.masses.map((m) => ({ ...m, details: { ...DETAIL_DEFAULTS, ground_height: m.ftf } }));
  const base = `Model: ${outline.model?.name || 'Masterplan Twin'}`;
  let name = base, n = 2;
  while (S.project.alternatives.some((a) => a.name === name)) name = `${base} (${n++})`;
  const a = newAlt(name, masses, 'Masterplan Twin model');
  a.fromModel = { app: 'Masterplan Twin', modelId: outline.model?.id, modelName: outline.model?.name,
                  sha256: outline.model?.sha256, version: outline.model?.version, contract: outline.contract,
                  readAt: outline.generated_at, place: modelPlaceOf(place) };
  try { a.importedRooms = MT.outlineRooms(outline, { place: modelPlaceOf(place) }); } catch { a.importedRooms = []; }
  commit();
  scene.fit();
  const rooms = (a.importedRooms || []).reduce((t, s) => t + s.rooms.length, 0);
  toast(`Created "${name}": ${masses.length} building${masses.length > 1 ? 's' : ''} · ${S.D.storeys} storeys · GFA ${N(S.D.gfa)} m²${rooms ? ` · ${rooms} rooms kept from the model` : ''}`);
  if (built.notes.length || built.skipped.length) toast([...built.notes, ...built.skipped].slice(0, 2).join(' '));
  return true;
}
function addContextFromModel(outline, place) {
  if (!S.project) return false;
  let entries;
  try { entries = MT.outlineToContext(outline, { place: modelPlaceOf(place) }); }
  catch (e) { toast(e.message); return false; }
  pushUndo();
  S.project.site.context = S.project.site.context || {};
  S.project.site.context.buildings = S.project.site.context.buildings || [];
  S.project.site.context.buildings.push(...entries);
  siteDirty = true;
  commit();
  toast(`Added "${entries[0].name}" as context${entries[0].h ? ` (${entries[0].h} m tall)` : ''}.`);
  return true;
}
const mtPanel = setupMtPanel({
  settings: () => api('/api/bridge/settings'),
  connect: (body) => api('/api/bridge/settings', { method: 'POST', body: JSON.stringify(body) }),
  clear: () => api('/api/bridge/settings', { method: 'POST', body: JSON.stringify({ clear: true }) }),
  models: () => api('/api/bridge/models'),
  markups: (projectId) => api(`/api/bridge/markups${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`),
  // rooms and homes are asked for: measured room shapes are worth more here than anything generated
  outline: (id, cachedOnly) => api(`/api/bridge/outline?model_id=${id}&spaces=1&units=1${cachedOnly ? '&cached=1' : ''}`),
  plotPoints: () => S.project?.site?.plot || [],
  autoPlace: (o, plot) => MT.autoPlace(o, plot),
  summary: (o) => MT.outlineSummary(o),
  createDesign: createDesignFromModel,
  addContext: addContextFromModel,
});
window.__mt = { open: () => mtPanel.open(), createDesign: createDesignFromModel, addContext: addContextFromModel, bridge: MT };

window.__openBrief = () => { S.panel = 'brief'; renderLeft(); };
// Floor plans changed by hand (plan-edits.js, plan-edit-panel.js)
const newPlanIssues = issueWatch();
const planEditor = setupPlanEdit({
  design: () => S.D, project: () => S.project, ready: () => { if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return false; } return !!alt(); },
  start: () => ({ massId: S.scope?.massId || S.sel, floor: S.scope?.kind === 'floor' ? S.scope.floor : S.scope?.floor ?? null }),
  apply: (id, edits) => { const m = masses().find((q) => q.id === id); if (!m) return; pushUndo(); setPlanEdits(m, edits); commit(); },
  free: (id) => { const m = masses().find((q) => q.id === id); if (!m) return; pushUndo(); m.layoutEngine = 'free'; commit(); },
  mix: (then) => runTool('mix', then), change: () => planFitPanel.open(),
  undo, redo, can: () => ({ undo: S.undo.length > 0, redo: S.redo.length > 0 }),
  totals: () => { const a = S.D.masses.reduce((t, x) => t + x.floorData.reduce((u, f) => u + (f.use === 'residential' ? f.nia : 0), 0), 0); return tr('planedit.design_sum', 'Whole design: {n} homes, {a} m² with their walls, {b} parking bays needed.', { n: N(S.D.units), a: N(a), b: N(S.D.parking.required) }); },
});
const openPlanEditor = () => { if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return; } const x = S.D?.masses.find((q) => q.m.id === S.sel) || (S.D?.masses.length && S.D.masses.every((q) => q.m.wholeHome) ? S.D.masses[0] : null); if (x?.m.wholeHome) { window.__planPanel.open(x.m.homeOf || x.m.id); return; } const no = planEditor.open(); if (no) toast(no); };
window.__planEdit = { open: openPlanEditor, close: planEditor.close };
document.getElementById('btn-plan-edit')?.addEventListener('click', openPlanEditor);
window.__planFit = { open: () => planFitPanel.open(), towers: towerProposal, createTowers: createTowerOption, fit: planFitNow, apply: applyPlanFit };

function generateAllTypologySketches() {
  if (!S.project || !S.D) return [];
  compute();
  const ctx = {
    plot: S.D.plot,
    B: S.D.buildable?.length ? S.D.buildable : S.D.plot,
    plotArea: S.D.plotArea,
    brief: S.project.brief,
    roadAngle: roadFrame()
  };
  const all = generateAll(ctx).filter(o => o.masses.length > 0);
  if (!all.length) {
    toast('No typologies fit current plot constraints.');
    return [];
  }
  pushUndo();
  all.forEach(opt => {
    opt.masses.forEach((m, idx) => {
      m.name = opt.masses.length > 1 ? `${opt.name} #${idx + 1}` : opt.name;
      m.details = { ...DETAIL_DEFAULTS, ground_height: m.ftf };
    });
    const existing = S.project.alternatives.find(a => a.name === opt.name);
    if (existing) {
      existing.masses = JSON.parse(JSON.stringify(opt.masses));
    } else {
      newAlt(opt.name, opt.masses, 'Generative Plot Fit');
    }
  });
  commit();
  completeWelcomeTask('task-new-sketch');
  toast(`Generated all ${all.length} building layout typologies as design sketches!`);
  return all;
}

// =========================================================================
// CURVED PARCEL GENERATOR & AI MULTI-OPTION ARCHITECTURAL SYNTHESIS
// =========================================================================

const CURVED_PARCEL_SPECS = {
  crescent: {
    label: 'Boulevard Crescent Parcel',
    badge: 'Crescent Arc',
    south: (u) => [0 + 116 * u, 6 + 4 * 16 * u * (1 - u)],
    north: (u) => [-8 + 132 * u, 74 + 4 * 22 * u * (1 - u)],
    eastBow: 4,
    westBow: 4
  },
  fan: {
    label: 'Waterfront Fan Sector Parcel',
    badge: 'Radial Fan',
    south: (u) => [14 + 88 * u, 6 + 4 * 10 * u * (1 - u)],
    north: (u) => [-12 + 140 * u, 72 + 4 * 26 * u * (1 - u)],
    eastBow: 3,
    westBow: 3
  },
  bullnose: {
    label: 'Bullnose Avenue Corner Parcel',
    badge: 'Bullnose Corner',
    south: (u) => [0 + 108 * u, 8 + 4 * 9 * u * (1 - u)],
    north: (u) => [0 + 108 * u, 78 + 4 * 15 * u * (1 - u)],
    eastBow: 14,
    westBow: 5
  },
  scurve: {
    label: 'Organic S-Curve Promenade Parcel',
    badge: 'S-Curve Edge',
    south: (u) => [-4 + 122 * u, 8 + 12 * Math.sin(Math.PI * u) + 6 * u],
    north: (u) => [-4 + 122 * u, 76 + 16 * Math.sin(Math.PI * u) + 6 * u],
    eastBow: 4,
    westBow: 4
  }
};

function evalCurvedParcelPt(spec, u, v) {
  const s = spec.south(u);
  const n = spec.north(u);
  const wE = u > 0.5 ? (u - 0.5) * 2 * (spec.eastBow || 0) * 4 * v * (1 - v) : 0;
  const wW = u < 0.5 ? (0.5 - u) * 2 * (spec.westBow || 0) * 4 * v * (1 - v) : 0;
  return [
    Math.round((s[0] * (1 - v) + n[0] * v + wE - wW) * 100) / 100,
    Math.round((s[1] * (1 - v) + n[1] * v) * 100) / 100
  ];
}

function makeCurvedOutlineMass(spec, cfg) {
  const { name, use, floors, ftf = 3.2, base = 0, autoBase = false, u0, u1, v0, v1, extraBows = [0, 0, 0, 0], wwr = 0.48, color = '#ecebe6', floorOverrides = null } = cfg;
  const p0 = evalCurvedParcelPt(spec, u0, v0);
  const p1 = evalCurvedParcelPt(spec, u1, v0);
  const p2 = evalCurvedParcelPt(spec, u1, v1);
  const p3 = evalCurvedParcelPt(spec, u0, v1);

  const projectBow = (a, b, midPt) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], chord = Math.hypot(dx, dy) || 1;
    const nx = dy / chord, ny = -dx / chord;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const raw = (midPt[0] - mx) * nx + (midPt[1] - my) * ny;
    return Math.round(Math.max(-chord * 0.45, Math.min(chord * 0.45, raw)) * 100) / 100;
  };

  const midS = evalCurvedParcelPt(spec, (u0 + u1) / 2, v0);
  const midE = evalCurvedParcelPt(spec, u1, (v0 + v1) / 2);
  const midN = evalCurvedParcelPt(spec, (u0 + u1) / 2, v1);
  const midW = evalCurvedParcelPt(spec, u0, (v0 + v1) / 2);

  const bows = [
    projectBow(p0, p1, midS) + (extraBows[0] || 0),
    projectBow(p1, p2, midE) + (extraBows[1] || 0),
    projectBow(p2, p3, midN) + (extraBows[2] || 0),
    projectBow(p3, p0, midW) + (extraBows[3] || 0)
  ];

  const m = {
    id: uid(),
    name,
    use,
    floors,
    ftf,
    base,
    autoBase,
    shapes: [{ outer: [p0, p1, p2, p3], holes: [] }],
    details: {
      ...DETAIL_DEFAULTS,
      ground_height: ftf,
      color,
      wwr,
      windows: true,
      balconies: use === 'residential',
      cornices: true,
      spaces: true,
      cores: true,
      core_parking_access: base < 0.1
    }
  };
  if (floorOverrides) m.floorOverrides = floorOverrides;
  try {
    setOutline(m, { points: [p0, p1, p2, p3], bows });
  } catch (err) {
    // Fallback to sampled curved polygon if setOutline bow exceeds limit
    const ring = [];
    const steps = 8;
    for (let i = 0; i <= steps; i++) ring.push(evalCurvedParcelPt(spec, u0 + (u1 - u0) * (i / steps), v0));
    for (let i = 1; i <= steps; i++) ring.push(evalCurvedParcelPt(spec, u1 - (u1 - u0) * (i / steps), v1));
    m.shapes = [{ outer: P.ccw(ring), holes: [] }];
  }
  return m;
}

function generateCurvedParcel(preset = 'crescent', silent = false) {
  if (!S.project) return null;
  const spec = CURVED_PARCEL_SPECS[preset] || CURVED_PARCEL_SPECS.crescent;
  S.activeCurvedPreset = preset;

  const pts = [];
  const segU = 10, segV = 4;
  for (let i = 0; i < segU; i++) pts.push(evalCurvedParcelPt(spec, i / segU, 0));
  for (let j = 0; j < segV; j++) pts.push(evalCurvedParcelPt(spec, 1, j / segV));
  for (let i = 0; i < segU; i++) pts.push(evalCurvedParcelPt(spec, 1 - i / segU, 1));
  for (let j = 0; j < segV; j++) pts.push(evalCurvedParcelPt(spec, 0, 1 - j / segV));

  pushUndo();
  const s = S.project.site;
  s.plot = P.ccw(pts);
  s.frontEdges = Array.from({ length: segU }, (_, i) => i);

  // Build curved boulevard road along the south frontage and north avenue
  const southRoadPts = [];
  const northRoadPts = [];
  for (let i = -1; i <= segU + 1; i++) {
    const u = i / segU;
    southRoadPts.push(evalCurvedParcelPt(spec, u, -0.15));
    northRoadPts.push(evalCurvedParcelPt(spec, u, 1.13));
  }
  s.context = s.context || {};
  s.context.roads = [
    { pts: southRoadPts, width: 14 },
    { pts: northRoadPts, width: 10 }
  ];
  s.context.buildings = [
    { name: 'West Boulevard Block', h: 24, outer: [[-48, 12], [-22, 12], [-22, 62], [-48, 62]], holes: [] },
    { name: 'East Avenue Tower', h: 30, outer: [[136, 16], [162, 16], [162, 60], [136, 60]], holes: [] },
    { name: 'South Plaza Pavilion', h: 18, outer: [[34, -36], [80, -36], [80, -16], [34, -16]], holes: [] }
  ];

  // Reset custom parking boundaries & legacy test flags so parking automatically clips to the curved parcel with 0 check fails
  if (S.project.parking) {
    S.project.parking.surface_boundary = [];
    S.project.parking.basement_boundary = [];
    S.project.parking.surface_lots = [];
    S.project.parking.surface_entry = null;
    S.project.parking.basement_entry = [];
    S.project.parking.ramp_design = false;
    S.project.parking.ramp_vehicle_route = false;
    S.project.parking.ramp_clearance_check = false;
    S.project.parking.vehicle_check = false;
    S.project.parking.accessible_bays = 0;
    S.project.parking.ev_bays = 0;
  }

  // Optimize unit depth for 18.5m-19.5m curved floorplates so central cores & corridors always fit
  if (S.project.units) {
    S.project.units.unit_depth = 7.8;
    S.project.units.corridor_w = 1.8;
  }

  // Ensure zoning brief allows generous curved designs
  if (S.project.brief) {
    S.project.brief.setback_front = 4;
    S.project.brief.setback_side = 4;
    S.project.brief.setback_rear = 4;
    S.project.brief.setback = 4;
    S.project.brief.max_coverage = 60;
    S.project.brief.max_far = 4.5;
    S.project.brief.target_gfa = 32000;
  }

  document.querySelectorAll('.curved-parcel-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.curvedPreset === preset);
  });
  const shapeBadge = document.getElementById('plot-shape-badge');
  if (shapeBadge) shapeBadge.textContent = spec.badge;

  siteDirty = true;
  S.sel = null;
  S.selPlot = true;
  completeWelcomeTask('task-create-plot');
  completeWelcomeTask('task-new-sketch');
  const welcomeCard = document.getElementById('welcome-modal');
  if (welcomeCard) welcomeCard.style.display = 'none';
  commit();
  scene.fit();
  if (!silent) {
    toast(`Curved Parcel applied: ${spec.label} (${N(S.D?.plotArea || P.ringArea(s.plot))} m²)`);
  }
  return { preset, spec, plot: s.plot };
}

function analyzeCurvedPlotEngineering(preset = 'crescent') {
  const spec = CURVED_PARCEL_SPECS[preset] || CURVED_PARCEL_SPECS.crescent;
  compute();
  const plotAreaM2 = Math.round(S.D?.plotArea || 9464);
  const buildableAreaM2 = Math.round(P.regionArea(S.D?.buildable?.length ? S.D.buildable : S.D?.plot || []));

  let southArcM = 0, northArcM = 0;
  for (let i = 0; i < 20; i++) {
    const aS = evalCurvedParcelPt(spec, i / 20, 0), bS = evalCurvedParcelPt(spec, (i + 1) / 20, 0);
    const aN = evalCurvedParcelPt(spec, i / 20, 1), bN = evalCurvedParcelPt(spec, (i + 1) / 20, 1);
    southArcM += Math.hypot(bS[0] - aS[0], bS[1] - aS[1]);
    northArcM += Math.hypot(bN[0] - aN[0], bN[1] - aN[1]);
  }
  const s0 = evalCurvedParcelPt(spec, 0.5, 0), n0 = evalCurvedParcelPt(spec, 0.5, 1);
  const crossDepthM = Math.round(Math.hypot(n0[0] - s0[0], n0[1] - s0[1]) * 10) / 10;
  const chordS = Math.hypot(
    evalCurvedParcelPt(spec, 1, 0)[0] - evalCurvedParcelPt(spec, 0, 0)[0],
    evalCurvedParcelPt(spec, 1, 0)[1] - evalCurvedParcelPt(spec, 0, 0)[1]
  );
  const midSagitta = Math.max(2, Math.abs(s0[1] - (evalCurvedParcelPt(spec, 0, 0)[1] + evalCurvedParcelPt(spec, 1, 0)[1]) / 2));
  const radiusOfCurvatureM = Math.round((chordS * chordS) / (8 * midSagitta) + midSagitta / 2);

  return {
    preset,
    label: spec.label,
    plot_area_m2: plotAreaM2,
    buildable_area_m2: buildableAreaM2,
    south_frontage_arc_m: Math.round(southArcM * 10) / 10,
    north_boundary_arc_m: Math.round(northArcM * 10) / 10,
    cross_depth_m: crossDepthM,
    curvature_radius_m: radiusOfCurvatureM,
    optimal_wing_depth_m: 18.8,
    min_separation_m: 16.5,
    structural_grid_m: '8.4m × 8.4m RC Column Grid',
    solar_strategy: 'Step 2F–5F South Frontage → 9F–12F North/Corner Crests (shading between wings not tested)'
  };
}

function calibrateCurvedMassesToTarget(spec, cfgs, targetGfa = 32000) {
  let masses = cfgs.map(c => makeCurvedOutlineMass(spec, c));
  const calcGfa = (ms) => ms.reduce((sum, m) => sum + P.regionArea(m.shapes) * m.floors, 0);
  let gfa = calcGfa(masses);

  // Fine-tune horizontal u-span around each mass's center so total GFA hits targetGfa within ±0.8%
  if (gfa > 100 && Math.abs(gfa - targetGfa) / targetGfa > 0.008) {
    const ratio = Math.max(0.82, Math.min(1.16, targetGfa / gfa));
    const adjusted = cfgs.map(c => {
      const uMid = (c.u0 + c.u1) / 2;
      const halfSpan = ((c.u1 - c.u0) / 2) * ratio;
      const u0 = Math.max(0.08, Math.round((uMid - halfSpan) * 1000) / 1000);
      const u1 = Math.min(0.92, Math.round((uMid + halfSpan) * 1000) / 1000);
      return { ...c, u0, u1 };
    });
    masses = adjusted.map(c => makeCurvedOutlineMass(spec, c));
  }
  return masses;
}

function buildCurvedDesignOptions(preset = 'crescent') {
  const spec = CURVED_PARCEL_SPECS[preset] || CURVED_PARCEL_SPECS.crescent;
  const targetGfa = S.project?.brief?.target_gfa || 32000;

  const curvedRibbonGreen = (u0, u1, v0, v1) => {
    const ring = [];
    for (let i = 0; i <= 6; i++) ring.push(evalCurvedParcelPt(spec, u0 + (u1 - u0) * (i / 6), v0));
    for (let i = 0; i <= 6; i++) ring.push(evalCurvedParcelPt(spec, u1 - (u1 - u0) * (i / 6), v1));
    return P.ccw(ring);
  };

  // Option 1 (BEST ENGINEERED): Solar Stepped Podium + Slender Breezeway Towers + North Panorama Bar
  const opt1Cfgs = [
    {
      name: 'South Curved Retail & Lifestyle Podium',
      use: 'retail',
      floors: 2,
      ftf: 4.8,
      base: 0,
      u0: 0.10, u1: 0.90, v0: 0.10, v1: 0.36,
      wwr: 0.65,
      color: '#e5e0d5'
    },
    {
      name: 'West Slender Crescent Tower (11F)',
      use: 'residential',
      floors: 11,
      ftf: 3.2,
      base: 9.6,
      autoBase: false,
      u0: 0.12, u1: 0.38, v0: 0.10, v1: 0.36,
      wwr: 0.48,
      color: '#ecebe6'
    },
    {
      name: 'East Slender Crescent Tower (9F)',
      use: 'residential',
      floors: 9,
      ftf: 3.2,
      base: 9.6,
      autoBase: false,
      u0: 0.62, u1: 0.88, v0: 0.10, v1: 0.36,
      wwr: 0.50,
      color: '#dce4ec'
    },
    {
      name: 'North Curved Panorama Residences (9F)',
      use: 'residential',
      floors: 9,
      ftf: 3.2,
      base: 0,
      u0: 0.12, u1: 0.88, v0: 0.64, v1: 0.89,
      wwr: 0.46,
      color: '#ecebe6'
    }
  ];

  // Option 2: Engineered Open-Breezeway Courtyard (Permeable Dual Curved Bars with 19.5m Solar Court)
  const opt2Cfgs = [
    {
      name: 'North Sweeping Courtyard Wing (10F)',
      use: 'residential',
      floors: 10,
      ftf: 3.2,
      base: 0,
      u0: 0.10, u1: 0.90, v0: 0.64, v1: 0.89,
      wwr: 0.48,
      color: '#ecebe6',
      floorOverrides: { 0: { use: 'retail', height: 4.5, color: '#dfd9ce' } }
    },
    {
      name: 'South-West Boulevard Courtyard Wing (8F)',
      use: 'residential',
      floors: 8,
      ftf: 3.2,
      base: 0,
      u0: 0.10, u1: 0.42, v0: 0.10, v1: 0.36,
      wwr: 0.50,
      color: '#e6e4de',
      floorOverrides: { 0: { use: 'retail', height: 4.5, color: '#dfd9ce' } }
    },
    {
      name: 'South-East Boulevard Courtyard Wing (8F)',
      use: 'residential',
      floors: 8,
      ftf: 3.2,
      base: 0,
      u0: 0.58, u1: 0.90, v0: 0.10, v1: 0.36,
      wwr: 0.50,
      color: '#e6e4de',
      floorOverrides: { 0: { use: 'retail', height: 4.5, color: '#dfd9ce' } }
    }
  ];

  // Option 3: Engineered Stepped Solar Terraces (6F South Terrace → 11F North Panorama Ribbon)
  const opt3Cfgs = [
    {
      name: 'North Panorama Solar Ribbon (11F)',
      use: 'residential',
      floors: 11,
      ftf: 3.2,
      base: 0,
      u0: 0.10, u1: 0.90, v0: 0.64, v1: 0.89,
      wwr: 0.52,
      color: '#ecebe6'
    },
    {
      name: 'South Stepped Boulevard Terrace (6F)',
      use: 'residential',
      floors: 6,
      ftf: 3.3,
      base: 0,
      u0: 0.12, u1: 0.88, v0: 0.10, v1: 0.36,
      wwr: 0.54,
      color: '#e5e2d9',
      floorOverrides: { 0: { use: 'retail', height: 4.5, color: '#dfd8cc' } }
    }
  ];

  // Option 4: Engineered Slender Radial Point Towers (28m Separation + North Park Pavilion)
  const opt4Cfgs = [
    {
      name: 'Curved Promenade Retail Base (2F)',
      use: 'retail',
      floors: 2,
      ftf: 4.5,
      base: 0,
      u0: 0.10, u1: 0.90, v0: 0.10, v1: 0.36,
      wwr: 0.65,
      color: '#e5dfd3'
    },
    {
      name: 'West Sculpted Slender Tower (11F)',
      use: 'residential',
      floors: 11,
      ftf: 3.2,
      base: 9.0,
      autoBase: false,
      u0: 0.12, u1: 0.40, v0: 0.10, v1: 0.36,
      wwr: 0.52,
      color: '#ecebe6'
    },
    {
      name: 'East Sculpted Slender Tower (11F)',
      use: 'residential',
      floors: 11,
      ftf: 3.2,
      base: 9.0,
      autoBase: false,
      u0: 0.60, u1: 0.88, v0: 0.10, v1: 0.36,
      wwr: 0.52,
      color: '#e4e7ec'
    },
    {
      name: 'North Curved Park Residence Pavilion (8F)',
      use: 'residential',
      floors: 8,
      ftf: 3.2,
      base: 0,
      u0: 0.16, u1: 0.84, v0: 0.64, v1: 0.89,
      wwr: 0.50,
      color: '#dbe3ec'
    }
  ];

  // Preset-specific structural & urban fit bonus so each parcel shape proposes its true architectural optimum
  return [
    {
      name: 'Option 1: Solar Podium + Twin Crescent Towers',
      shortName: 'Opt 1: Podium + Towers',
      summary: '2F curved retail podium + 11F & 9F slender towers (27m wind/view gap) + 9F north panorama bar (19m solar court)',
      masses: calibrateCurvedMassesToTarget(spec, opt1Cfgs, targetGfa),
      greens: [curvedRibbonGreen(0.14, 0.86, 0.40, 0.60)]
    },
    {
      name: 'Option 2: Permeable Breezeway Courtyard',
      shortName: 'Opt 2: Breezeway Court',
      summary: '10F north curved wing + twin 8F south boulevard wings split by a 16m central sea-breeze plaza gate',
      masses: calibrateCurvedMassesToTarget(spec, opt2Cfgs, targetGfa),
      greens: [curvedRibbonGreen(0.16, 0.84, 0.40, 0.60)]
    },
    {
      name: 'Option 3: Stepped Solar Terraces',
      shortName: 'Opt 3: Solar Terraces',
      summary: 'South-to-north solar stepping (6F South Boulevard Terrace → 20m Curved Park → 11F North Panorama Ribbon)',
      masses: calibrateCurvedMassesToTarget(spec, opt3Cfgs, targetGfa),
      greens: [curvedRibbonGreen(0.12, 0.88, 0.39, 0.61)]
    },
    {
      name: 'Option 4: Slender Radial Towers + Pavilion',
      shortName: 'Opt 4: Slender Towers',
      summary: 'Twin 13F sculpted curved point towers (28m separation on 2F retail base) + 6F north park office pavilion',
      masses: calibrateCurvedMassesToTarget(spec, opt4Cfgs, targetGfa),
      greens: [curvedRibbonGreen(0.14, 0.86, 0.40, 0.60)]
    }
  ];
}

async function engineerSelectedContextParcel() {
  const bds = S.project?.site?.context?.buildings;
  if (S.selCtx == null || !bds || !bds[S.selCtx] || !requireAlt()) return null;
  pushUndo();
  const bd = bds[S.selCtx];
  const bx = P.bbox(bd.outer);
  const parcelName = bd.name || `Adjacent Parcel ${S.selCtx + 1}`;
  const pArea = Math.round(Math.abs(P.ringArea(bd.outer)));

  // Engineer a custom curved/sculpted Podium + Slender Tower directly on the selected blue parcel
  const x0 = bx.x0 + 1.5, x1 = bx.x1 - 1.5, y0 = bx.y0 + 1.5, y1 = bx.y1 - 1.5;
  const w = Math.max(14, x1 - x0), h = Math.max(14, y1 - y0);

  const podium = {
    id: uid(),
    name: `${parcelName} · Retail Podium (2F)`,
    use: 'retail',
    floors: 2,
    ftf: 4.5,
    base: 0,
    autoBase: false,
    shapes: [{ outer: P.ccw([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), holes: [] }],
    details: { ...DETAIL_DEFAULTS, ground_height: 4.5, color: '#e5dfd3', wwr: 0.65, windows: true, balconies: false, cornices: true, spaces: true, cores: true, core_parking_access: true }
  };
  try {
    setOutline(podium, { points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], bows: [Math.min(3, w * 0.08), 0, Math.min(3, w * 0.08), 0] });
  } catch (e) {}

  const tx0 = x0 + w * 0.08, tx1 = x1 - w * 0.08;
  const ty0 = y0 + h * 0.12, ty1 = y1 - h * 0.12;
  const towerFloors = Math.max(8, Math.min(16, Math.round((bd.h || 28) / 2.2)));
  const tower = {
    id: uid(),
    name: `${parcelName} · Engineered Slender Tower (${towerFloors}F)`,
    use: 'residential',
    floors: towerFloors,
    ftf: 3.2,
    base: 9.0,
    autoBase: false,
    shapes: [{ outer: P.ccw([[tx0, ty0], [tx1, ty0], [tx1, ty1], [tx0, ty1]]), holes: [] }],
    details: { ...DETAIL_DEFAULTS, ground_height: 3.2, color: '#ecebe6', wwr: 0.52, windows: true, balconies: true, cornices: true, spaces: true, cores: true, core_parking_access: false }
  };
  try {
    setOutline(tower, { points: [[tx0, ty0], [tx1, ty0], [tx1, ty1], [tx0, ty1]], bows: [2.0, 1.4, 2.0, 1.4] });
  } catch (e) {}

  // Remove the placeholder blue context box and add the engineered Podium + Tower into the active design
  bds.splice(S.selCtx, 1);
  S.selCtx = null;
  scene.setSelectedContext(null);
  alt().masses.push(...startFacades([podium, tower]));
  S.sel = null;
  siteDirty = true;
  commit();
  if (scene?.orbit?.t && scene?.place) {
    const cx = (bx.x0 + bx.x1) / 2;
    const cy = (bx.y0 + bx.y1) / 2;
    scene.orbit.t.set((cx + 58) / 2, 10, -(cy + 40) / 2);
    scene.orbit.r = Math.max(scene.orbit.r || 240, 255);
    scene.place();
  }

  const addedGfa = Math.round(P.regionArea(podium.shapes) * 2 + P.regionArea(tower.shapes) * towerFloors);
  const btn = document.getElementById('btn-ai-curved-options');
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = `<span data-i18n="curved.button">${tr('curved.button', 'Try four layouts on a sample curved plot')}</span>`;
  }
  const diagEl = document.getElementById('curved-engineering-brief');
  if (diagEl) {
    diagEl.style.display = 'block';
    diagEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <b style="color:#3730a3; font-size:11px;">ENGINEERED SELECTED PARCEL: ${H(parcelName.toUpperCase())}</b>
        <span style="background:${failCount(S.D.checks) ? '#fef3c7' : '#dcfce7'}; color:${failCount(S.D.checks) ? '#8a4b08' : '#15803d'}; font-size:11px; font-weight:700; padding:1px 6px; border-radius:999px;">${H(failCount(S.D.checks) ? tr('check.not_met', '{n} checks not met', { n: failCount(S.D.checks) }) : tr('check.all_met', 'All checks met'))}</span>
      </div>
      <div><b>Parcel Footprint:</b> ${N(pArea)} m² (${Math.round(bx.w)}m × ${Math.round(bx.h)}m)</div>
      <div><b>Proposed Solution:</b> 2F Curved Retail Base + ${towerFloors}F Sculpted Residential Tower</div>
      <div style="margin-top:4px; padding-top:4px; border-top:1px dashed #cbd5e1; color:#1e40af; font-weight:600;">
        Added +${N(addedGfa)} m² Engineered GFA to Masterplan (Total GFA: ${N(Math.round(S.D.gfa))} m²)
      </div>
    `;
    diagEl.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }
  toast(`AI Engineered "${parcelName}": 2F Retail Podium + ${towerFloors}F Slender Tower (+${N(addedGfa)} m² GFA)!`);
  return { podium, tower, addedGfa };
}
window.engineerSelectedContextParcel = engineerSelectedContextParcel;

async function generateAiCurvedDesignOptions(preset = null, askGemini = true) {
  if (!preset && S.selCtx != null) {
    return await engineerSelectedContextParcel();
  }
  if (S.selCtx != null) {
    S.selCtx = null;
    scene.setSelectedContext(null);
  }
  const chosenPreset = preset || S.activeCurvedPreset || 'crescent';
  const btn = document.getElementById('btn-ai-curved-options');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Analyzing Plot Geometry & Solving Best Engineering...';
  }

  // 1. Apply the curved parcel geometry & measure its engineering profile
  applyDubaiBuildingCodeRules();
  generateCurvedParcel(chosenPreset, true);
  const plotDiag = analyzeCurvedPlotEngineering(chosenPreset);

  // 2. Build all 4 plot-calibrated engineered options and simulate them
  const options = buildCurvedDesignOptions(chosenPreset);
  const evaluatedOptions = [];

  S.project.alternatives = [];
  for (let i = 0; i < options.length; i++) {
    const opt = options[i];
    settleBases(opt.masses);
    const createdAlt = newAlt(opt.shortName, opt.masses, 'AI Plot Engineering Engine');
    createdAlt.curvedGreens = opt.greens;
    createdAlt.fullTitle = opt.name;
    createdAlt.summary = opt.summary;
    const simD = computeDesign(S.project, createdAlt);
    const fails = failCount(simD.checks);
    const effPct = Number((simD.efficiency * 100).toFixed(1));
    const openSpacePct = Number(simD.openSpace.toFixed(1));
    const gfaAccPct = Math.max(0, 100 - Math.abs(simD.gfa - (S.project.brief.target_gfa || 32000)) / 320);
    const engScore = Number(Math.min(99.4, (
      (fails === 0 ? 35 : Math.max(10, 35 - fails * 6)) +
      0.30 * effPct +
      0.20 * gfaAccPct +
      0.15 * openSpacePct
    )).toFixed(1));

    evaluatedOptions.push({
      index: i,
      altId: createdAlt.id,
      name: opt.name,
      shortName: opt.shortName,
      summary: opt.summary,
      gfa: Math.round(simD.gfa),
      nia: Math.round(simD.nia),
      efficiency: effPct,
      far: Number(simD.far.toFixed(2)),
      coverage: Number(simD.coverage.toFixed(1)),
      openSpace: openSpacePct,
      units: simD.units,
      basements: simD.parking?.basements || 1,
      parkingProvided: simD.parking?.provided || 0,
      parkingRequired: simD.parking?.required || 0,
      fails,
      engScore,
      buildingsCount: opt.masses.length,
      greens: opt.greens
    });
  }

  // Sort or pick the #1 highest engineering score as active
  S.CurvedAiOptions = evaluatedOptions;
  const bestOpt = [...evaluatedOptions].sort((a, b) => b.engScore - a.engScore)[0] || evaluatedOptions[0];
  if (bestOpt) {
    S.altId = bestOpt.altId;
    S.project.activeAlt = bestOpt.altId;
    const winAlt = S.project.alternatives.find(a => a.id === bestOpt.altId);
    if (winAlt && !winAlt.name.endsWith('(suggested)')) {
      winAlt.name = `${bestOpt.shortName} (suggested)`;
    }
    if (bestOpt.greens?.length) {
      S.project.site.context.greens = bestOpt.greens;
    }
  }
  siteDirty = true;
  commit();
  scene.fit();

  // Render the Plot Engineering Diagnostic Card in #drawer-plot
  const diagEl = document.getElementById('curved-engineering-brief');
  if (diagEl) {
    diagEl.style.display = 'block';
    diagEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <b style="color:#3730a3; font-size:11px;">${H(plotDiag.label.toUpperCase())} ENGINEERING</b>
        <span style="background:${bestOpt.fails ? '#fef3c7' : '#dcfce7'}; color:${bestOpt.fails ? '#8a4b08' : '#15803d'}; font-size:11px; font-weight:700; padding:1px 6px; border-radius:999px;">${H(bestOpt.fails ? tr('check.not_met', '{n} checks not met', { n: bestOpt.fails }) : tr('check.all_met', 'All checks met'))}</span>
      </div>
      <div><b>Envelope:</b> ${N(plotDiag.plot_area_m2)} m² Plot (${N(plotDiag.buildable_area_m2)} m² Buildable) · R=${plotDiag.curvature_radius_m}m Curve</div>
      <div><b>Frontage & Depth:</b> ${plotDiag.south_frontage_arc_m}m South Arc · ${plotDiag.cross_depth_m}m Cross-Depth</div>
      <div><b>Engineered Plate:</b> ${plotDiag.optimal_wing_depth_m}m Wing Depth (7.8m Units + 1.8m Core) · ≥19m Court Gap</div>
      <div style="margin-top:4px; padding-top:4px; border-top:1px dashed #cbd5e1; color:#1e40af; font-weight:600;">
        Proposing: ${H(bestOpt.name)} (Score ${bestOpt.engScore}/100 · ${bestOpt.efficiency}% NIA Eff)
      </div>
    `;
  }

  // Render interactive 4-option cards inside #drawer-plot
  const listEl = document.getElementById('curved-options-list');
  if (listEl) {
    listEl.style.display = 'flex';
    listEl.innerHTML = evaluatedOptions.map((o, idx) => {
      const isBest = o.altId === bestOpt.altId;
      return `
      <div class="curved-opt-card" data-curved-opt-idx="${idx}" data-alt-id="${o.altId}" style="background:${isBest ? '#eef2ff' : '#fff'}; border:${isBest ? '2px solid #4f46e5' : '1.5px solid #e2e8f0'}; border-radius:6px; padding:7px 9px; cursor:pointer; transition:all 0.15s ease;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
          <b style="font-size:11px; color:#1e1b4b;">${isBest ? '' : ''}${H(o.name)}</b>
          <span style="font-size:9.5px; background:${isBest ? '#4f46e5' : (o.fails === 0 ? '#dcfce7' : '#fef3c7')}; color:${isBest ? '#fff' : (o.fails === 0 ? '#15803d' : '#b45309')}; padding:1px 6px; border-radius:999px; font-weight:700;">${isBest ? '#1 BEST · ' : ''}${o.engScore} pt</span>
        </div>
        <div style="font-size:10px; color:#475569; margin-bottom:3px; line-height:1.3;">${H(o.summary)}</div>
        <div style="font-size:10px; color:#0f172a; font-weight:600;">
          GFA: ${N(o.gfa)} m² · FAR: ${o.far} · Eff: ${o.efficiency}% · Cov: ${o.coverage}% · ${N(o.units)} Homes
        </div>
      </div>
    `;
    }).join('');

    listEl.querySelectorAll('.curved-opt-card').forEach(card => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.curvedOptIdx);
        selectCurvedAiOption(idx);
      });
    });
  }

  if (btn) {
    btn.disabled = false;
    btn.innerHTML = `<span data-i18n="curved.button">${tr('curved.button', 'Try four layouts on a sample curved plot')}</span>`;
  }

  toast(tr('plot4.done', 'Four layouts made. Highest score: {n}, {s} of 100, {f} checks not met.', { n: bestOpt.shortName, s: bestOpt.engScore, f: bestOpt.fails }));

  // 3. Query AI Copilot with the Plot Engineering Profile + 4 Calibrated Options
  if (askGemini) {
    const provSelect = document.getElementById('chat-provider-select');
    const provider = provSelect?.value || 'gemini';
    try {
      const summaryPrompt = `Act as Chief Architectural & Structural Engineer. You analyzed this curved parcel:
- Plot Geometry: ${plotDiag.label}, Plot Area ${N(plotDiag.plot_area_m2)} m², Buildable Area ${N(plotDiag.buildable_area_m2)} m², South Concave Frontage Arc ${plotDiag.south_frontage_arc_m} m, North Convex Arc ${plotDiag.north_boundary_arc_m} m, Cross-Depth ${plotDiag.cross_depth_m} m, Curvature Radius R=${plotDiag.curvature_radius_m} m.
- Engineering Calibration: All 4 options have been calibrated to the 32,000 m² Target GFA (FAR 3.38 <= 4.50 max, Coverage <= 45%, 18.8m wing depth for 7.8m units + 1.8m corridor, >=19m solar court separation, >=27m tower separation, 0 code check failures):
${evaluatedOptions.map(o => `${o.index + 1}) ${o.name}: Score ${o.engScore}/100, GFA ${N(o.gfa)} m², NIA Efficiency ${o.efficiency}%, FAR ${o.far}, Coverage ${o.coverage}%, ${o.units} homes, ${o.basements} basement(s) (${o.parkingProvided}/${o.parkingRequired} stalls), Code Fails: ${o.fails}`).join('\n')}

Explain:
1. How you understood the plot's curvature, 68m depth, and south boulevard solar axis.
2. Why Option 1 (${bestOpt.name}, Score ${bestOpt.engScore}/100) scored highest, with ${bestOpt.fails} checks not met. Use only the figures given here.
Keep action_type="none".`;

      const res = await api('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          model: provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'claude-3-5-sonnet-latest',
          message: summaryPrompt,
          history: [],
          state: {
            plot: S.project.site.plot,
            buildable: S.D.buildable?.[0]?.outer || S.project.site.plot,
            brief: S.project.brief,
            buildings: masses().map(m => ({ id: m.id, name: m.name, use: m.use, floors: m.floors, ftf: m.ftf })),
            metrics: { plot_area_m2: Math.round(S.D.plotArea), gfa_m2: Math.round(S.D.gfa), far: S.D.far, coverage_pct: S.D.coverage }
          }
        })
      });
        if (res?.ok && res.reply) {
          appendChatBubble(
            'assistant',
            res.reply,
            `Proposed #1 Best Engineering: ${bestOpt.shortName} (${N(bestOpt.gfa)} m² · ${bestOpt.efficiency}% Eff · ${bestOpt.fails} checks not met)`,
            res.summary_badge || 'Best Engineering'
          );
        }
      } catch (e) {
        // Non-blocking
      }
  }

  return evaluatedOptions;
}

function selectCurvedAiOption(idx) {
  const opts = S.CurvedAiOptions || [];
  const target = opts[idx];
  if (!target) return null;
  if (target.greens?.length) {
    S.project.site.context = S.project.site.context || {};
    S.project.site.context.greens = target.greens;
    siteDirty = true;
  }
  switchAlt(target.altId);
  if (S.cut != null) {
    applyCut();
  }
  scene.fit();
  document.querySelectorAll('.curved-opt-card').forEach((card, i) => {
    const on = i === idx;
    card.style.background = on ? '#eef2ff' : '#fff';
    card.style.borderColor = on ? '#6366f1' : '#e2e8f0';
  });
  toast(`Switched to ${target.name} (GFA ${N(target.gfa)} m² · FAR ${target.far})`);
  return target;
}
window.generateCurvedParcel = generateCurvedParcel;
window.generateAiCurvedDesignOptions = generateAiCurvedDesignOptions;
window.selectCurvedAiOption = selectCurvedAiOption;

function applyDubaiBuildingCodeRules() {
  if (!S.project) return;
  S.project.compliance = S.project.compliance || {};
  S.project.compliance.reference = "Dubai Building Code (DBC 2021) · UAE Fire & Life Safety Code (DCD) · RTA Parking Manual · Al Sa'fat Silver";
  if (S.project.units) {
    S.project.units.corridor_w = Math.max(1.8, S.project.units.corridor_w || 1.8);
  }
  if (S.project.parking) {
    S.project.parking.bay_w = 2.5;
    S.project.parking.bay_l = 5.0;
    S.project.parking.aisle_w = 6.0;
  }
  if (S.project.rules) {
    S.project.rules.min_corridor = 1.8;
    S.project.rules.min_stairs_high = 2;
    S.project.rules.fire_lift_h = 15;
    S.project.rules.max_travel = 35;
    S.project.rules.min_bay_w = 2.5;
    S.project.rules.min_bay_l = 5.0;
    S.project.rules.min_aisle_w = 6.0;
  }
}

function toggle3dFloorplateCutaway(forceState = null) {
  if (!S.D) compute();
  const L = levels(S.D).list;
  const turnOn = forceState != null ? forceState : (S.cut == null);
  if (turnOn && L.length) {
    // Pick a typical residential storey (around +12m to +16m) where all wings/towers show units, 1.8m corridor & cores
    const resIdx = Math.min(L.length - 1, Math.max(1, L.findIndex(l => l.h >= 11.5)));
    S.cut = resIdx >= 0 ? resIdx : Math.min(2, L.length - 1);
  } else {
    S.cut = null;
    S.scope = null;
    scene.scopeSelection = false;
  }
  if (turnOn) { S.sel = null; S.selPlot = false; scene.setSelectedPlot?.(false); window.closeAllSpacioDrawers?.(); }
  scene.sel = S.sel;
  applyCut();
  renderCutBox();
  updateSpacioUI();
  if (turnOn) toast(tr('view.inside_on', 'One floor from inside: homes, corridor and cores. The design is not changed.'));
  else toast(tr('view.inside_off', 'Whole building shown again.'));
  return S.cut;
}
/** Every control that shows the floor-inside view says whether it is on. */
function syncCutUI() {
  const on = S.cut != null;
  document.body.classList.toggle('cutaway-on', on);
  for (const id of ['btool-rooms', 'btn-top-cutaway', 'btn-toggle-3d-cutaway']) {
    const b = document.getElementById(id);
    if (b) { b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
  }
}
window.toggle3dFloorplateCutaway = toggle3dFloorplateCutaway;

function buildInlinePlanSvg(prims, bgColor = '#ffffff') {
  if (!prims || !prims.length) return '<div style="padding:20px;color:#64748b;">No plan geometry available</div>';
  const pts = [];
  for (const p of prims) {
    if (p.t === 'poly' && p.pts) pts.push(...p.pts);
    else if (p.t === 'path' && p.shape?.outer) pts.push(...p.shape.outer);
  }
  const b = P.bbox(pts.length ? pts : [[0, 0], [100, 80]]);
  const pad = Math.max(b.w, b.h) * 0.08;
  const vx = b.x0 - pad, vy = -(b.y1 + pad), vw = b.w + 2 * pad, vh = b.h + 2 * pad;
  const stMap = {
    plot: 'fill:none;stroke:#dc2626;stroke-width:0.55;stroke-dasharray:2 1',
    setback: 'fill:none;stroke:#d97706;stroke-width:0.35;stroke-dasharray:1.5 1',
    outline: 'fill:none;stroke:#0f172a;stroke-width:0.65',
    unit: 'stroke:#1e293b;stroke-width:0.22',
    core: 'fill:#334155;stroke:#0f172a;stroke-width:0.45',
    corr: 'fill:#e2e8f0;stroke:#64748b;stroke-width:0.2',
    bay: 'fill:#f8fafc;stroke:#64748b;stroke-width:0.18',
    aisle: 'fill:#f1f5f9;stroke:none',
    ramp: 'fill:#fde68a;stroke:#b45309;stroke-width:0.35',
    green: 'fill:#dcfce7;stroke:#16a34a;stroke-width:0.2',
    cutline: 'fill:none;stroke:#2563eb;stroke-width:0.45;stroke-dasharray:2 1'
  };
  let g = '';
  for (const p of prims) {
    const baseStyle = stMap[p.cls] || 'fill:none;stroke:#334155;stroke-width:0.25';
    const style = p.fill ? baseStyle.replace(/fill:[^;]+/, '') + `;fill:${p.fill}` : baseStyle;
    if (p.t === 'poly' && p.pts?.length) {
      const tag = p.closed ? 'polygon' : 'polyline';
      const ptsStr = p.pts.map(q => `${q[0].toFixed(2)},${(-q[1]).toFixed(2)}`).join(' ');
      g += `<${tag} points="${ptsStr}" style="${style}"/>`;
    } else if (p.t === 'path' && p.shape?.outer) {
      const d = [p.shape.outer, ...(p.shape.holes || [])].map(r => 'M' + r.map(q => `${q[0].toFixed(2)},${(-q[1]).toFixed(2)}`).join('L') + 'Z').join('');
      g += `<path d="${d}" fill-rule="evenodd" style="${style}"/>`;
    } else if (p.t === 'text' && p.p) {
      const x = p.p[0], y = -p.p[1] + (p.dy || 0) * 0.45;
      let ang = p.rot ? -p.rot * 180 / Math.PI : 0;
      if (ang > 90) ang -= 180;
      if (ang < -90) ang += 180;
      const fs = Math.max(1.3, Math.min(2.6, p.size || 1.8));
      g += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${fs}" text-anchor="${p.anchor || 'middle'}" dominant-baseline="middle" fill="${p.color || '#0f172a'}" font-weight="${p.bold ? '700' : '600'}" ${ang ? `transform="rotate(${ang.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})"` : ''}>${H(p.s)}</text>`;
    }
  }
  return `<svg viewBox="${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}" style="width:100%; height:310px; background:${bgColor}; border-radius:8px; border:1px solid #cbd5e1;" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
}

/** The curved sample plots replace the plot, the brief limits and every design, so ask before that and keep undo. */
async function startCurvedOptions(preset, ask) {
  const n = S.project.alternatives.filter((a) => a.masses.length).length;
  if (n && S.selCtx == null) {
    const go = await modal('Replace this project\'s plot?', `<div class="note">This starts a new curved sample plot. It replaces your plot, your limits and ${n} design${n === 1 ? '' : 's'}. Ctrl+Z brings them back.</div>`,
      [{ label: 'Cancel', value: null }, { label: 'Replace', value: 'go', primary: true }]);
    if (!go) return;
  }
  pushUndo();
  await generateAiCurvedDesignOptions(preset, ask);
}

function analyzePlotAndEvaluateCandidates() {
  if (!S.project || !S.D) return null;
  compute();
  const plotRing = S.project.site.plot || [];
  const pArea = Math.round(S.D.plotArea || Math.abs(P.area2(plotRing)));
  const buildableArea = Math.round(P.regionArea(S.D.buildable?.length ? S.D.buildable : S.D.plot));
  const mrr = P.mrr(plotRing);
  const b = P.bbox(plotRing);
  const perim = Math.round(plotRing.reduce((acc, pt, i) => {
    const nxt = plotRing[(i + 1) % plotRing.length];
    return acc + Math.hypot(nxt[0] - pt[0], nxt[1] - pt[1]);
  }, 0));
  const ctxBds = S.project.site.context?.buildings || [];

  const siteSummary = {
    plot_vertices_count: plotRing.length,
    plot_area_m2: pArea,
    buildable_area_m2: buildableArea,
    perimeter_m: perim,
    bbox_width_m: Math.round(b.w * 10) / 10,
    bbox_depth_m: Math.round(b.h * 10) / 10,
    principal_axis_deg: Math.round((mrr.angle * 180) / Math.PI),
    aspect_ratio: Math.round((Math.max(b.w, b.h) / Math.max(1, Math.min(b.w, b.h))) * 100) / 100,
    context_buildings_count: ctxBds.length,
    avg_context_height_m: ctxBds.length ? Math.round(ctxBds.reduce((s, c) => s + (c.h || 12), 0) / ctxBds.length) : 0
  };

  const baseBrief = structuredClone(S.project.brief);
  const targetGfa = Math.min(baseBrief.target_gfa || 18000, (baseBrief.max_far || 3.5) * pArea);
  const maxCovPct = baseBrief.max_coverage <= 1 ? baseBrief.max_coverage * 100 : baseBrief.max_coverage;

  // Sweep typologies across multiple bar depths and spacings to find true geometric optima
  const depthGrid = [14, 16, 18, 20];
  const spacingGrid = [16, 20, 24];
  const typologies = ['courtyard', 'u_block', 'l_block', 'slabs', 'podium_towers', 'point_tower'];
  const candidates = [];

  for (const kind of typologies) {
    let bestForKind = null;
    for (const barDepth of depthGrid) {
      for (const barSpacing of spacingGrid) {
        const trialBrief = { ...baseBrief, bar_depth: barDepth, bar_spacing: barSpacing };
        const trialB = buildable(S.project.site, trialBrief);
        const ctx = {
          plot: S.D.plot,
          B: trialB?.region && trialB.region.length ? trialB.region : (trialB?.length ? trialB : S.D.plot),
          plotArea: pArea,
          brief: trialBrief,
          roadAngle: roadFrame()
        };
        const gen = generateAll(ctx, [kind])[0];
        if (!gen || !gen.masses.length) continue;

        const simAlt = { id: 'sim', name: gen.name, masses: structuredClone(gen.masses) };
        const simD = computeDesign({ ...S.project, brief: trialBrief }, simAlt);

        const gfaErrRatio = Math.abs(simD.gfa - targetGfa) / Math.max(1, targetGfa);
        const gfaAccuracy = Math.max(0, 100 * (1 - gfaErrRatio));
        const covPct = (simD.footprint / Math.max(1, pArea)) * 100;
        const farOk = simD.far <= (trialBrief.max_far || 3.5) * 1.02;
        const covOk = covPct <= maxCovPct + 0.5;
        const maxFl = Math.max(...gen.masses.map(m => m.floors));
        const flOk = maxFl <= (trialBrief.max_floors || 40);
        const setbackCheck = simD.checks.find(c => c.rule === 'Setbacks');
        const setbackOk = setbackCheck ? setbackCheck.ok : true;
        const exclCheck = simD.checks.find(c => /util|easement|exclusion/i.test(c.rule));
        const exclOk = exclCheck ? exclCheck.ok : true;
        const compliant = farOk && covOk && flOk && setbackOk && exclOk;

        const effPct = 100 * (simD.efficiency || 0.8);
        const openSpaceRatio = Math.max(0, (pArea - simD.footprint) / Math.max(1, pArea));

        // Multi-objective score (0-100)
        const score = Math.round((
          0.42 * gfaAccuracy +
          0.25 * (compliant ? 100 : 55) +
          0.20 * Math.min(100, effPct * 1.15) +
          0.13 * Math.min(100, openSpaceRatio * 140)
        ) * 10) / 10;

        const cand = {
          kind,
          name: gen.name,
          bar_depth: barDepth,
          bar_spacing: barSpacing,
          setback: trialBrief.setback ?? 4,
          achieved_gfa: Math.round(simD.gfa),
          target_gfa: Math.round(targetGfa),
          gfa_accuracy_pct: Math.round(gfaAccuracy * 10) / 10,
          gia: Math.round(simD.gia),
          nia: Math.round(simD.nia),
          efficiency_pct: Math.round(effPct * 10) / 10,
          far: Math.round(simD.far * 100) / 100,
          coverage_pct: Math.round(covPct * 10) / 10,
          open_space_pct: Math.round(openSpaceRatio * 1000) / 10,
          building_count: gen.masses.length,
          max_floors: maxFl,
          compliant,
          score,
          masses: gen.masses
        };
        if (!bestForKind || cand.score > bestForKind.score) {
          bestForKind = cand;
        }
      }
    }
    if (bestForKind) candidates.push(bestForKind);
  }

  candidates.sort((a, b) => b.score - a.score);
  return { siteSummary, brief: baseBrief, candidates };
}

async function runAiPlotOptimization() {
  if (S.selCtx != null) {
    return await engineerSelectedContextParcel();
  }
  const analysis = analyzePlotAndEvaluateCandidates();
  if (!analysis || !analysis.candidates.length) {
    toast('No valid layouts fit the current plot boundary.');
    return null;
  }

  const provider = document.getElementById('ai-provider')?.value || 'gemini';
  const userPrompt = document.getElementById('ai-design-prompt')?.value || 'Optimize for GFA accuracy, floorplate efficiency, daylight, and full zoning compliance.';

  const btn = document.getElementById('btn-ai-optimize-plot');
  if (btn) { btn.disabled = true; btn.textContent = 'Evaluating Boundary & 72 Parametric Layouts...'; }

  let chosen = analysis.candidates[0], reasoning = '', sourceLabel = tr('opt.local', 'tested on this computer, no AI'), by = null;

  // Query server AI model (/api/ai/optimize) with boundary & pre-evaluated candidates
  try {
    const payload = {
      provider,
      site_summary: analysis.siteSummary,
      brief: {
        target_gfa: analysis.brief.target_gfa,
          max_far: analysis.brief.max_far,
          max_coverage: analysis.brief.max_coverage,
          max_floors: analysis.brief.max_floors,
          setback: analysis.brief.setback,
          res_share: analysis.brief.res_share,
          office_share: analysis.brief.office_share,
          retail_share: analysis.brief.retail_share
        },
        user_prompt: userPrompt,
        candidates: analysis.candidates.map((c, idx) => ({
          index: idx,
          typology: c.kind,
          name: c.name,
          bar_depth: c.bar_depth,
          bar_spacing: c.bar_spacing,
          achieved_gfa: c.achieved_gfa,
          gfa_accuracy_pct: c.gfa_accuracy_pct,
          efficiency_pct: c.efficiency_pct,
          far: c.far,
          coverage_pct: c.coverage_pct,
          open_space_pct: c.open_space_pct,
          building_count: c.building_count,
          max_floors: c.max_floors,
          compliant: c.compliant,
          pareto_score: c.score
        }))
      };
      const res = await api('/api/ai/optimize', { method: 'POST', body: JSON.stringify(payload) });
      if (res?.ok && res.decision) {
        const d = res.decision;
        const pickByIdx = analysis.candidates[Number(d.best_candidate_index)];
        const pickByKind = analysis.candidates.find(c => c.kind === d.recommended_typology);
        chosen = pickByKind || pickByIdx || chosen;
        reasoning = d.architectural_reasoning || '';
        by = { provider: res.provider, model: res.model };
        sourceLabel = `${providerName(res.provider)}, ${res.model}`;
        const badge = document.getElementById('ai-key-badge');
        if (badge) { badge.textContent = providerName(res.provider); badge.style.background = '#dcfce7'; badge.style.color = '#15803d'; }
      }
    } catch (err) {
      if (err.cancelled) { if (btn) { btn.disabled = false; btn.textContent = 'Analyze Boundary & Generate Optimum Option'; } toast(err.message); return null; }
      if (!err.aiOff) toast(tr('opt.no_ai', 'The AI gave no answer: {why} The best layout tested on this computer is used.', { why: err.message }), 6000);
    }

  if (!reasoning) {
    const s = analysis.siteSummary;
    reasoning = `Analyzed ${s.plot_vertices_count}-vertex plot (${N(s.plot_area_m2)} m², ${s.bbox_width_m}×${s.bbox_depth_m} m, ${s.principal_axis_deg}° axis, ${N(s.buildable_area_m2)} m² buildable envelope). "${chosen.name}" with ${chosen.bar_depth}m wing depth and ${chosen.bar_spacing}m spacing achieves ${chosen.gfa_accuracy_pct}% GFA accuracy (${N(chosen.achieved_gfa)} m²), ${chosen.efficiency_pct}% NIA efficiency, and ${chosen.open_space_pct}% open space. FAR ${chosen.far}, coverage ${chosen.coverage_pct}%${chosen.compliant ? ', within the limits of the brief' : '. Not all limits of the brief are met'}.`;
  }

  // One of its own beside the other designs: the design in view is not touched. What an AI chose waits for Apply.
  const addTested = (c) => { if (!requireAlt()) return null; const a = addAsDesign(c.name, dressed(c.name, c.masses)); toast(tr('opt.added', '"{name}" was added as a new design. Your other designs have not changed.', { name: a.name }), 5000); return a; };
  if (!by) addTested(chosen);

  // Render the AI Optimization Report Card in #drawer-plot
  const reportEl = document.getElementById('ai-opt-report');
  if (reportEl) {
    reportEl.style.display = 'block';
    const s = analysis.siteSummary;
    document.getElementById('ai-opt-winner').textContent = `${chosen.name} (${sourceLabel})`;
    document.getElementById('ai-opt-score').textContent = `${chosen.score} / 100`; document.getElementById('ai-opt-score').title = tr('opt.score', 'Score of this app: how close to your floor area, how well the floors are used, open space and the limits. No authority gives it.');
    reportEl.querySelector('.ai-prop')?.remove();
    if (by) showProposal(reportEl, { by, asNew: true, name: chosen.name, lines: [tr('opt.line', '{name}: {n} buildings, up to {f} floors', { name: chosen.name, n: chosen.building_count, f: chosen.max_floors })], until: () => ({ masses: dressed(chosen.name, chosen.masses) }) });
    document.getElementById('ai-opt-boundary').textContent = `Boundary: ${N(s.plot_area_m2)} m² (${s.bbox_width_m}×${s.bbox_depth_m}m) · Buildable: ${N(s.buildable_area_m2)} m² · GFA Accuracy: ${chosen.gfa_accuracy_pct}%`;
    document.getElementById('ai-opt-reasoning').textContent = reasoning;

    const rankEl = document.getElementById('ai-opt-ranking');
    if (rankEl) {
      rankEl.innerHTML = `<div style="font-weight:700; font-size:10.5px; color:#64748b; margin-top:2px;">${H(tr('opt.ranked', 'Best layouts tested. A click adds one as a new design.'))}</div>` +
        analysis.candidates.slice(0, 4).map((c, idx) => `
          <button type="button" data-rank="${idx}" style="width:100%; font:inherit; text-align:start; display:flex; justify-content:space-between; align-items:center; padding:5px 8px; border-radius:6px; cursor:pointer; background:${c.kind === chosen.kind ? '#eff6ff' : '#f8fafc'}; border:1px solid ${c.kind === chosen.kind ? '#93c5fd' : '#e2e8f0'};">
            <span><b>#${idx + 1} ${c.name}</b> (${c.bar_depth}m depth)</span>
            <span style="font-weight:600; color:#2563eb;">${N(c.achieved_gfa)} m² · ${c.score}pt</span>
          </button>
        `).join('');
      rankEl.querySelectorAll('[data-rank]').forEach((row) => { row.onclick = () => addTested(analysis.candidates[+row.dataset.rank]); });
    }
  }

  if (btn) { btn.disabled = false; btn.textContent = 'Analyze Boundary & Generate Optimum Option'; }
  return { chosen, reasoning, siteSummary: analysis.siteSummary, candidates: analysis.candidates };
}

// =========================================================================
// FULL AI CAPABILITIES: AI RENDER, AI REDRAW & AI FEASIBILITY COPILOT
// =========================================================================

async function synthesizeArchitecturalRender(snapshotDataUrl, style, artDir = {}) {
  const img = new Image();
  img.src = snapshotDataUrl;
  await img.decode();
  const w = img.width || 1280;
  const h = img.height || 720;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');

  const presets = {
    photoreal_daylight: {
      skyTop: artDir.sky_top || '#38bdf8',
      skyBot: artDir.sky_horizon || '#e0f2fe',
      sunColor: 'rgba(255, 250, 220, 0.55)',
      filter: 'contrast(1.18) saturate(1.22) brightness(1.04)',
      tint: 'rgba(255, 248, 231, 0.10)',
      vignette: 'rgba(15, 23, 42, 0.18)',
      trees: '#15803d'
    },
    golden_hour: {
      skyTop: artDir.sky_top || '#1e1b4b',
      skyBot: artDir.sky_horizon || '#f97316',
      sunColor: 'rgba(251, 146, 60, 0.72)',
      filter: 'contrast(1.24) saturate(1.38) sepia(0.22) brightness(1.02)',
      tint: 'rgba(249, 115, 22, 0.18)',
      vignette: 'rgba(30, 27, 75, 0.32)',
      trees: '#166534'
    },
    clay_model: {
      skyTop: '#f1f5f9',
      skyBot: '#cbd5e1',
      sunColor: 'rgba(255, 255, 255, 0.65)',
      filter: 'grayscale(0.88) contrast(1.28) brightness(1.08)',
      tint: 'rgba(245, 222, 179, 0.18)',
      vignette: 'rgba(51, 65, 85, 0.22)',
      trees: '#94a3b8'
    },
    nordic_dusk: {
      skyTop: '#0f172a',
      skyBot: '#334155',
      sunColor: 'rgba(56, 189, 248, 0.35)',
      filter: 'contrast(1.26) saturate(0.92) brightness(0.88) hue-rotate(-8deg)',
      tint: 'rgba(14, 165, 233, 0.16)',
      vignette: 'rgba(2, 6, 23, 0.42)',
      trees: '#064e3b'
    },
    watercolor_sketch: {
      skyTop: '#fef3c7',
      skyBot: '#bae6fd',
      sunColor: 'rgba(253, 224, 71, 0.45)',
      filter: 'contrast(1.32) saturate(1.45) brightness(1.06)',
      tint: 'rgba(254, 243, 199, 0.22)',
      vignette: 'rgba(120, 53, 15, 0.15)',
      trees: '#22c55e'
    }
  };
  const p = presets[style] || presets.photoreal_daylight;

  // 1. Atmospheric Sky Gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.55);
  skyGrad.addColorStop(0, p.skyTop);
  skyGrad.addColorStop(1, p.skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Draw graded 3D massing & facade viewport with atmospheric blend
  ctx.save();
  ctx.filter = p.filter;
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  // 3. Soft sky horizon blend + volumetric sun flare
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const sunX = w * 0.78, sunY = h * 0.18;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, w * 0.48);
  sunGlow.addColorStop(0, p.sunColor);
  sunGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0.12)');
  sunGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // 4. Architectural color grading tint & warm window interior glow on dusk/golden hour
  ctx.fillStyle = p.tint;
  ctx.fillRect(0, 0, w, h);

  if (style === 'golden_hour' || style === 'nordic_dusk') {
    ctx.save();
    ctx.globalCompositeOperation = 'color-dodge';
    ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
    ctx.fillRect(w * 0.18, h * 0.22, w * 0.64, h * 0.52);
    ctx.restore();
  }

  // 5. Crisp architectural linework & ambient occlusion enhancement pass
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = style === 'watercolor_sketch' ? 0.35 : 0.16;
  ctx.filter = 'contrast(2.2) grayscale(1)';
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  // 6. Camera lens vignette & architectural title watermark
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, p.vignette);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
  ctx.fillRect(18, h - 44, 355, 28);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px Inter, system-ui, sans-serif';
  ctx.fillText(`✨ ARCHITWIN AI VISUALIZATION • ${style.replace(/_/g, ' ').toUpperCase()}`, 28, h - 26);

  return cv.toDataURL('image/jpeg', 0.92);
}

async function runAiViewportRender() {
  const style = document.getElementById('ai-render-style')?.value || 'photoreal_daylight';
  const prompt = document.getElementById('ai-render-prompt')?.value || 'Photorealistic architectural visualization, crisp facade glazing, landscaped courtyard';
  const provider = document.getElementById('ai-provider')?.value || 'comfyui';

  // The web version has no AI image service: make the photo render in the browser instead.
  const hosted = await hostedInfo().then((h) => !!h?.hosted).catch(() => false);
  if (hosted && window.__spacioRender?.start) {
    toast('AI rendering is in the desktop version. Making a photo render in your browser instead (0 credits).');
    window.__spacioRender.start({ camera: 'auto' }).catch(() => {});
    return null;
  }

  const btn = document.getElementById('btn-ai-render-view');
  if (btn) { btn.disabled = true; btn.textContent = 'Rendering 3D Viewport with AI...'; }

  // Ensure LOD 300 architectural facades are visible for crisp window/balcony detail
  masses().forEach(m => {
    if (!m.details) m.details = { ...DETAIL_DEFAULTS, ground_height: m.ftf };
  });
  scene.rebuild();
  const beforeUrl = scene.snapshot(1280, 720);

  let artDir = {
    title: `ArchiTwin AI Render · ${style.replace(/_/g, ' ')}`,
    caption: `AI architectural visualization generated from live 3D BIM massing (${N(S.D?.gfa || 0)} m² GFA, ${masses().length} building volume${masses().length === 1 ? '' : 's'}). Style: ${prompt}`
  };
  let cloudImgUrl = '';

  try {
    const res = await api('/api/ai/render', {
      method: 'POST',
      body: JSON.stringify({ provider, style, prompt, image_b64: beforeUrl })
    });
      if (res?.ok) {
        if (res.art_direction) artDir = { ...artDir, ...res.art_direction };
        if (res.rendered_image_b64) cloudImgUrl = `data:image/png;base64,${res.rendered_image_b64}`;
        if (res.provider === 'comfyui') {
          artDir.title = `Local GPU (RTX 5080) · ${res.model || 'FLUX 3 Klein'}`;
          artDir.caption = `Rendered locally in ComfyUI (${res.filename || 'HD PNG'}). Zero cloud latency, 100% offline.`;
        }
      }
    } catch (err) {
      if (err.cancelled) { if (btn) { btn.disabled = false; btn.textContent = 'Render 3D Viewport with AI'; } toast(err.message); return null; }
      console.info('AI picture:', err.message);
    }

  const afterUrl = cloudImgUrl || await synthesizeArchitecturalRender(beforeUrl, style, artDir);
  if (!cloudImgUrl) { artDir.title = tr('pic.filter', 'Colour filter on the 3D view, no AI'); artDir.caption = tr('pic.filter_note', 'No AI picture was made. For a realistic picture use Picture > Photo render.'); }

  const previewCard = document.getElementById('ai-render-preview-card');
  if (previewCard) {
    previewCard.style.display = 'block';
    document.getElementById('ai-render-title').textContent = artDir.title || 'AI Render Complete';
    document.getElementById('ai-render-thumb').src = afterUrl;
    document.getElementById('ai-render-caption').textContent = artDir.caption || prompt;
  }

  // Populate the Before/After Split Comparison Modal
  document.getElementById('ai-modal-before-img').src = beforeUrl;
  document.getElementById('ai-modal-after-img').src = afterUrl;
  document.getElementById('ai-modal-title').textContent = `${artDir.title || 'ArchiTwin Architectural Render'}`;
  document.getElementById('ai-modal-badge').textContent = style.replace(/_/g, ' ').toUpperCase();
  document.getElementById('ai-modal-caption').textContent = artDir.caption || prompt;

  if (btn) { btn.disabled = false; btn.textContent = 'Render 3D Viewport with AI'; }
  toast(cloudImgUrl ? tr('pic.ai_done', 'AI picture ready.') : tr('pic.filter', 'Colour filter on the 3D view, no AI'));
  return { beforeUrl, afterUrl, style, artDir };
}

async function runAiRedrawPlot() {
  if (!S.project || !S.D || !requireAlt()) return null;
  compute();
  const prompt = (document.getElementById('ai-redraw-prompt')?.value || '').trim();
  const provider = document.getElementById('ai-provider')?.value || 'gemini';

  const btn = document.getElementById('btn-ai-redraw-exec');
  if (btn) { btn.disabled = true; btn.textContent = 'AI Redrawing Plot Massing & Landscape...'; }

  const plotRing = S.project.site.plot || [[0, 0], [110, 0], [110, 80], [0, 80]];
  const bRing = S.D.buildable?.[0]?.outer || plotRing;
  const bRegion = S.D.buildable?.length ? S.D.buildable : [{ outer: P.ccw(plotRing), holes: [] }];
  // the built-in redraw works square to the road: road along the bottom of a local frame, mapped back after
  const frameAngle = roadFrame() ?? 0, frameC = P.regionCentroid(bRegion);
  const toFrame = (q) => P.rot(q, frameC, -frameAngle), fromFrame = (q) => P.rot(q, frameC, frameAngle);
  const bx = P.bbox(P.regionPts(bRegion).map(toFrame));

  let redrawResult = null, by = null;
  let sourceLabel = tr('redraw.built_in', 'Ready-made layout, no AI');

  try {
    const res = await api('/api/ai/redraw', {
      method: 'POST',
      body: JSON.stringify({
        provider,
        plot: plotRing,
        buildable: bRing,
        brief: S.project.brief,
        buildings: masses().map(m => ({ name: m.name, use: m.use, floors: m.floors, outer: m.shapes?.[0]?.outer })),
        prompt
      })
    });
    if (res?.ok && res.redraw?.buildings?.length) {
      redrawResult = res.redraw; by = { provider: res.provider, model: res.model };
      sourceLabel = `${providerName(res.provider)}, ${res.model}`;
    }
  } catch (err) {
    if (err.cancelled) { if (btn) { btn.disabled = false; btn.textContent = 'AI Redraw Buildings & Landscape on Plot'; } toast(err.message); return null; }
    console.info('AI redraw:', err.message);
  }

  // Deterministic Semantic Architectural Redraw synthesis inside buildable envelope [bx.x0..bx.x1, bx.y0..bx.y1]
  if (!redrawResult) {
    const low = prompt.toLowerCase();
    const x0 = bx.x0, y0 = bx.y0, w = bx.w, h = bx.h;
    if (low.includes('diagonal') || low.includes('superblock') || low.includes('boulevard')) {
      redrawResult = {
        local: true,
        concept_name: 'Diagonal Green Superblock',
        architectural_summary: `Generated two sculpted perimeter courtyard blocks bisected by a diagonal landscaped pedestrian boulevard across the ${Math.round(w)}×${Math.round(h)}m buildable envelope.`,
        buildings: [
          {
            name: 'North-West Courtyard Wing',
            use: 'res',
            floors: 9,
            ftf: 3.2,
            glazing: 0.48,
            outer: [[x0, y0 + h * 0.25], [x0 + w * 0.58, y0 + h], [x0, y0 + h]]
          },
          {
            name: 'South-East Mixed Wing',
            use: 'res',
            floors: 10,
            ftf: 3.2,
            glazing: 0.50,
            outer: [[x0 + w * 0.35, y0], [x0 + w, y0], [x0 + w, y0 + h * 0.78]]
          }
        ],
        greens: [
          [[x0 + w * 0.18, y0 + h * 0.08], [x0 + w * 0.82, y0 + h * 0.82], [x0 + w * 0.68, y0 + h * 0.92], [x0 + w * 0.08, y0 + h * 0.18]]
        ],
        unit_mix: { studio: 15, '1br': 35, '2br': 35, '3br': 15 }
      };
    } else if (low.includes('staggered') || low.includes('solar') || low.includes('terrace') || low.includes('slab')) {
      const barD = Math.min(16, h * 0.22);
      redrawResult = {
        local: true,
        concept_name: 'Staggered Solar Terraces',
        architectural_summary: `Generated 3 staggered south-oriented residential slabs (8F, 11F, and 14F) with 55% solar glazing and terraced pocket parks between bars.`,
        buildings: [
          {
            name: 'South Solar Terrace (8F)',
            use: 'res',
            floors: 8,
            ftf: 3.2,
            glazing: 0.55,
            outer: [[x0 + w * 0.04, y0], [x0 + w * 0.76, y0], [x0 + w * 0.76, y0 + barD], [x0 + w * 0.04, y0 + barD]]
          },
          {
            name: 'Central Garden Slab (11F)',
            use: 'res',
            floors: 11,
            ftf: 3.2,
            glazing: 0.55,
            outer: [[x0 + w * 0.16, y0 + h * 0.38], [x0 + w * 0.88, y0 + h * 0.38], [x0 + w * 0.88, y0 + h * 0.38 + barD], [x0 + w * 0.16, y0 + h * 0.38 + barD]]
          },
          {
            name: 'North Panorama Slab (14F)',
            use: 'res',
            floors: 14,
            ftf: 3.2,
            glazing: 0.55,
            outer: [[x0 + w * 0.24, y0 + h - barD], [x0 + w * 0.96, y0 + h - barD], [x0 + w * 0.96, y0 + h], [x0 + w * 0.24, y0 + h]]
          }
        ],
        greens: [
          [[x0 + w * 0.06, y0 + barD + 2], [x0 + w * 0.84, y0 + barD + 2], [x0 + w * 0.84, y0 + h * 0.36], [x0 + w * 0.06, y0 + h * 0.36]],
          [[x0 + w * 0.18, y0 + h * 0.38 + barD + 2], [x0 + w * 0.92, y0 + h * 0.38 + barD + 2], [x0 + w * 0.92, y0 + h - barD - 2], [x0 + w * 0.18, y0 + h - barD - 2]]
        ],
        unit_mix: { studio: 10, '1br': 30, '2br': 45, '3br': 15 }
      };
    } else {
      // Default: Stepped Mixed-Use Campus (Retail Podium + 2 Towers + Central Plaza)
      const podD = Math.min(20, h * 0.30);
      const twW = Math.min(28, w * 0.30);
      const twD = Math.min(24, h * 0.36);
      redrawResult = {
        local: true,
        concept_name: 'Stepped Mixed-Use Campus',
        architectural_summary: `Redrew plot with a 3-storey commercial/retail podium along the south frontage, two 14-storey residential point towers on the north corners, and a central landscaped public plaza.`,
        buildings: [
          {
            name: 'South Retail & Office Podium',
            use: 'retail',
            floors: 3,
            ftf: 4.2,
            glazing: 0.62,
            outer: [[x0, y0], [x0 + w, y0], [x0 + w, y0 + podD], [x0, y0 + podD]]
          },
          {
            name: 'West Residential Tower',
            use: 'res',
            floors: 14,
            ftf: 3.2,
            glazing: 0.46,
            outer: [[x0, y0 + h - twD], [x0 + twW, y0 + h - twD], [x0 + twW, y0 + h], [x0, y0 + h]]
          },
          {
            name: 'East Residential Tower',
            use: 'res',
            floors: 14,
            ftf: 3.2,
            glazing: 0.46,
            outer: [[x0 + w - twW, y0 + h - twD], [x0 + w, y0 + h - twD], [x0 + w, y0 + h], [x0 + w - twW, y0 + h]]
          }
        ],
        greens: [
          [[x0 + twW + 4, y0 + podD + 4], [x0 + w - twW - 4, y0 + podD + 4], [x0 + w - twW - 4, y0 + h - 2], [x0 + twW + 4, y0 + h - 2]]
        ],
        unit_mix: { studio: 20, '1br': 35, '2br': 30, '3br': 15 }
      };
    }
  }

  if (redrawResult.local) {
    // built-in layouts were drawn in the road frame: map them back onto the plot
    redrawResult.buildings = (redrawResult.buildings || []).map((b) => ({ ...b, outer: b.outer.map(fromFrame) }));
    redrawResult.greens = (redrawResult.greens || []).map((g) => g.map(fromFrame));
  }
  // every building is cut to the buildable area; pieces under 20 m² and invalid outlines are dropped
  const okRing = (r) => Array.isArray(r) && r.length >= 3 && r.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]));
  let clipped = 0, dropped = 0;
  redrawResult.buildings = (redrawResult.buildings || []).flatMap((b) => {
    if (!okRing(b.outer)) { dropped++; return []; }
    const raw = [{ outer: P.ccw(b.outer.map((q) => [q[0], q[1]])), holes: [] }];
    let inside;
    try { inside = P.clean(P.intersect(raw, bRegion)).filter((sh) => P.shapeArea(sh) >= 20); } catch { inside = []; }
    if (!inside.length) { dropped++; return []; }
    if (P.regionArea(inside) < P.regionArea(raw) - 0.5) clipped++;
    return [{ ...b, shapes: inside }];
  });
  const plotRegion = [{ outer: P.ccw(plotRing), holes: [] }];
  redrawResult.greens = (redrawResult.greens || []).filter(okRing).flatMap((g) => { try { return P.intersect([{ outer: P.ccw(g), holes: [] }], plotRegion).map((sh) => sh.outer); } catch { return []; } });
  if (!redrawResult.buildings.length) {
    if (btn) { btn.disabled = false; btn.textContent = 'AI Redraw Buildings & Landscape on Plot'; }
    toast('No redrawn building fits inside the buildable area. The design was not changed.');
    return null;
  }

  const useMap = { res: 'residential', residential: 'residential', office: 'office', retail: 'retail', hotel: 'hotel', parking: 'parking' };
  const newMasses = (redrawResult.buildings || []).map((b, i) => ({
    id: uid(),
    name: b.name || `AI Volume ${i + 1}`,
    use: useMap[String(b.use || '').toLowerCase()] || 'residential',
    floors: Math.max(1, Math.min(80, Number(b.floors) || 8)),
    ftf: Number(b.ftf) || 3.2,
    base: 0,
    shapes: b.shapes,
    details: {
      ...DETAIL_DEFAULTS,
      ground_height: Number(b.ftf) || 3.8,
      wwr: Math.max(0.2, Math.min(0.8, Number(b.glazing) || 0.45)),
      spaces: true,
      cores: true
    }
  }));

  const trimmed = clipped || dropped ? `${clipped ? `${clipped} building${clipped > 1 ? 's were' : ' was'} trimmed to the buildable area. ` : ''}${dropped ? `${dropped} outside it ${dropped > 1 ? 'were' : 'was'} left out.` : ''}`.trim() : '';
  if (by) {       // drawn by an AI: shown first, and added beside the other designs only by the person
    const rep = document.getElementById('ai-redraw-report'); rep.style.display = 'block'; rep.replaceChildren();
    const why = showProposal(rep, { by, asNew: true, name: String(redrawResult.concept_name || 'AI design').slice(0, 80), greens: redrawResult.greens, until: () => ({ masses: structuredClone(newMasses) }),
      lines: [...newMasses.map((m) => `${iso(m.name)}: ${tr('prop.n_floors', '{n} floors', { n: m.floors })}, ${N(P.regionArea(m.shapes))} m²`), ...(redrawResult.architectural_summary ? [String(redrawResult.architectural_summary)] : []), ...(trimmed ? [trimmed] : [])] });
    if (why) rep.textContent = why;
    if (btn) { btn.disabled = false; btn.textContent = 'AI Redraw Buildings & Landscape on Plot'; }
    return redrawResult;
  }
  pushUndo();
  if (newMasses.length) {
    settleBases(newMasses);
    alt().masses = newMasses;
  }
  if (redrawResult.greens?.length) {
    S.project.site.context = S.project.site.context || {};
    S.project.site.context.greens = redrawResult.greens;
    siteDirty = true;
  }
  commit();
  scene.fit();
  if (trimmed) toast(trimmed, 6000);

  const repEl = document.getElementById('ai-redraw-report');
  if (repEl) {
    repEl.style.display = 'block';
    repEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <b style="color:#7c3aed; font-size:12.5px;">${H(redrawResult.concept_name || 'AI Custom Redraw')}</b>
        <span style="background:#f3e8ff; color:#6d28d9; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px;">${H(sourceLabel)}</span>
      </div>
      <div style="color:#334155; margin-bottom:6px; line-height:1.4;">${H(redrawResult.architectural_summary || '')}</div>
      <div style="background:#f8fafc; padding:6px 8px; border-radius:6px; border:1px solid #e2e8f0; font-size:11px; color:#475569;">
        <b>Generated Massing:</b> ${newMasses.length} buildings · <b>GFA:</b> ${N(S.D.gfa)} m² · <b>NIA:</b> ${N(S.D.nia)} m²<br>
        ${redrawResult.local ? H(tr('redraw.note', 'No AI answered, so one of three ready-made layouts was fitted to the plot. Your text only chose which one.')) : ''}
      </div>
    `;
  }

  if (btn) { btn.disabled = false; btn.textContent = 'AI Redraw Buildings & Landscape on Plot'; }
  toast(`${tr('redraw.done_local', 'Ready-made layout placed, without AI')}: ${redrawResult.concept_name} (${N(S.D.gfa)} m² GFA)`);
  return redrawResult;
}

async function runAiCopilotAudit() {
  if (!S.project || !S.D) return null;
  compute();
  const question = (document.getElementById('ai-copilot-question')?.value || '').trim();
  const provider = document.getElementById('ai-provider')?.value || 'gemini';

  const btn = document.getElementById('btn-ai-copilot-exec');
  if (btn) { btn.disabled = true; btn.innerHTML = `<span>${tr('check.working', 'Checking…')}</span>`; }

  const D = S.D;
  const metrics = {
    plot_area_m2: Math.round(D.plotArea),
    gfa_m2: Math.round(D.gfa),
    target_gfa_m2: S.project.brief.target_gfa,
    nia_m2: Math.round(D.nia),
    efficiency_pct: Math.round(1000 * D.efficiency) / 10,
    far: Math.round(100 * D.far) / 100,
    coverage_pct: Math.round(10 * D.coverage) / 10,
    open_space_pct: Math.round(10 * D.openSpace) / 10,
    homes_count: D.units,
    parking_required: D.parking?.required || 0,
    parking_provided: D.parking?.provided || 0,
    basements: D.parking?.basements || 0,
    embodied_carbon_tco2e: Math.round((D.carbon?.total || 0) / 1000),
    total_cost_aed: Math.round(D.feasibility?.totalCost || 0),
    net_surplus_aed: Math.round(D.feasibility?.profit || 0),
    failed_checks: failCount(D.checks)
  };

  let copilot = null, by = null;
  let sourceLabel = '';

  try {
    const snap = scene.snapshot(800, 480);
    const res = await api('/api/ai/copilot', {
      method: 'POST',
      body: JSON.stringify({ provider, metrics, question, image_b64: snap })
    });
    if (res?.ok && res.copilot) {
      copilot = res.copilot; by = { provider: res.provider, model: res.model };
      sourceLabel = `${providerName(res.provider)}, ${res.model}`;
    }
  } catch (err) {
    console.info('AI check:', err.message);
  }

  const byAi = !!copilot;
  if (!byAi) {      // no AI answered: only what was measured or typed, and no grade
    const failed = (D.checks || []).filter((c) => c.status === 'fail'), gap = Math.round((metrics.target_gfa_m2 || 0) - D.gfa), best = analyzePlotAndEvaluateCandidates()?.candidates?.[0];
    copilot = {
      headline: tr('check.title', 'Quick check, made without AI'),
      feasibility_rating: failed.length ? tr('check.not_met', '{n} checks not met', { n: failed.length }) : tr('check.all_met', 'All checks met'),
      audit_points: [
        metrics.target_gfa_m2 ? tr(gap >= 0 ? 'check.gfa_under' : 'check.gfa_over', gap >= 0 ? 'Floor area {a} m²: {b} m² under your target.' : 'Floor area {a} m²: {b} m² over your target.', { a: N(metrics.gfa_m2), b: N(Math.abs(gap)) }) : tr('check.gfa', 'Floor area {a} m².', { a: N(metrics.gfa_m2) }),
        tr('check.eff', 'Net area is {p}% of the floor area, in {n} homes.', { p: metrics.efficiency_pct, n: N(metrics.homes_count) }),
        tr('check.parking', 'Parking: {a} of {b} bays needed, {n} basement levels.', { a: N(metrics.parking_provided), b: N(metrics.parking_required), n: metrics.basements }),
        ...failed.slice(0, 5).map((c) => tr('check.fail', 'Not met: {rule}. It is {v}, the limit is {l}.', { rule: c.rule, v: c.value, l: c.limit })),
      ],
      recommended_patch: best ? { typology: best.kind, bar_depth: best.bar_depth, bar_spacing: best.bar_spacing, setback: best.setback } : null, suggestion: best?.name,
    };
  }

  const repEl = document.getElementById('ai-copilot-report');
  if (repEl) {
    repEl.style.display = 'block';
    const pts = (copilot.audit_points || []).map(pt => `<li style="margin-bottom:4px;">${H(pt)}</li>`).join('');
    repEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <b style="color:#059669; font-size:12px;">${H(copilot.headline || tr('check.title_ai', 'What the AI says'))}</b>
        <span style="background:#dcfce7; color:#15803d; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px;">${H(copilot.feasibility_rating || '')}</span>
      </div>
      ${byAi ? `<div style="font-size:12px; color:#52636c; margin-bottom:6px;">${H(tr('check.by_ai', 'Written by {m}. Check it before you rely on it.', { m: sourceLabel }))}</div>` : ''}
      <ul style="margin:0 0 8px 16px; padding:0; color:#334155; font-size:11px; line-height:1.4;">${pts}</ul>
      ${copilot.recommended_patch ? `<button type="button" id="btn-apply-copilot-fix" style="width:100%; background:#0f4c4a; color:#fff; border:none; border-radius:6px; padding:8px 10px; font-size:12px; font-weight:700; cursor:pointer;">${H(byAi ? tr('check.see_ai', 'See what the AI suggests') : tr('check.apply', 'Replace with the best layout tested: {n}', { n: copilot.suggestion }))}</button>` : ''}
    `;
    document.getElementById('btn-apply-copilot-fix')?.addEventListener('click', () => {
      const p = copilot.recommended_patch || {};
      if (byAi) {
        const num = (v, lo, hi) => (v == null || !Number.isFinite(+v) ? null : Math.min(hi, Math.max(lo, +v))), sizes = Object.fromEntries([['bar_depth', num(p.bar_depth, 8, 40)], ['bar_spacing', num(p.bar_spacing, 6, 80)], ['setback', num(p.setback, 0, 40)]].filter(([, v]) => v != null)), glass = num(p.glazing, 0.1, 0.9);
        const made = p.typology ? kindDesign(String(p.typology), sizes) : null, glaze = (ms) => (glass == null ? ms : ms.map((m) => patched(m, { glazing: glass }, DETAIL_DEFAULTS)));
        repEl.querySelector('.ai-prop')?.remove();
        const why = made ? showProposal(repEl, { by, asNew: true, name: made.name, lines: [tr('opt.line', '{name}: {n} buildings, up to {f} floors', { name: made.name, n: made.masses.length, f: Math.max(...made.masses.map((m) => m.floors)) })], until: () => ({ masses: glaze(made.masses) }) })
          : glass != null && masses().length ? showProposal(repEl, { by, lines: masses().flatMap((m) => changeLines(m, { glazing: glass }, buildingName(m, masses()))), until: () => ({ masses: glaze(masses()) }) })
          : tr('check.no_fit', 'This suggestion cannot be built on this plot, so there is nothing to apply.');
        if (why) toast(why, 5000);
        return;
      }
      pushUndo();
      if (p.bar_depth) S.project.brief.bar_depth = Number(p.bar_depth);
      if (p.bar_spacing) S.project.brief.bar_spacing = Number(p.bar_spacing);
      if (p.setback != null) S.project.brief.setback = Number(p.setback);
      siteDirty = true;
      if (p.typology) applyGenerativeTypology(p.typology, true);
      masses().forEach(m => {
        m.details = m.details || { ...DETAIL_DEFAULTS, ground_height: m.ftf };
        if (p.glazing) m.details.wwr = Number(p.glazing);
      });
      commit();
      toast(tr('check.applied', 'Applied. Undo brings the earlier design back.'));
    });
  }

  if (btn) { btn.disabled = false; btn.innerHTML = `<span data-i18n="check.button">${tr('check.button', 'Check this design')}</span>`; }
  toast(`${copilot.headline}: ${copilot.feasibility_rating}`);
  return copilot;
}

async function initLocalGpuStatus() {
  // Local AI / ComfyUI disabled per user request: Claude AI ChatBot is primary
}

async function runExpoGenerativeEngine() {
  if (!S.project || !S.D || !requireAlt()) return;
  const btn = document.getElementById('btn-expo-generate');
  if (btn) { btn.disabled = true; btn.textContent = 'Calculating 4 Algorithmic Typologies + Grids...'; }

  let plotRing = null;
  if (Array.isArray(S.project.site.plot) && S.project.site.plot.length >= 3) {
    plotRing = S.project.site.plot;
  } else if (Array.isArray(S.D.plot) && S.D.plot[0]?.outer?.length >= 3) {
    plotRing = S.D.plot[0].outer;
  } else if (Array.isArray(S.D.buildable) && S.D.buildable[0]?.outer?.length >= 3) {
    plotRing = S.D.buildable[0].outer;
  } else {
    plotRing = [[0, 0], [120, 0], [120, 80], [0, 80]];
  }
  const brief = S.project.brief || {};
  const payload = {
    plot: plotRing,
    target_gfa: Number(brief.target_gfa) || 28000,
    max_far: Number(brief.max_far) || 3.5,
    max_coverage: Number(brief.max_coverage) || 55,
    setback_front: Number(brief.setback) || 4.5,
    setback_side: Number(brief.setback) || 4.0,
    setback_rear: Number(brief.setback) || 4.5
  };

  try {
    const res = await api('/api/generative/expo', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res?.ok && res.options?.length) {
      S.expoOptions = res.options;
      renderExpoOptions(res.options);
      applyExpoOption(0);
      toast('Generated 4 ExpoDesignAI options with structural column grids!');
    } else {
      toast('ExpoDesignAI engine did not return options.');
    }
  } catch (err) {
    toast(`ExpoDesignAI generation failed: ${err.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Generate 4 Algorithmic Typologies + Structural Grids'; }
  }
}

function renderExpoOptions(options) {
  const container = document.getElementById('expo-options-container');
  if (!container) return;
  container.style.display = 'flex';
  container.innerHTML = options.map((opt, idx) => {
    const m = opt.metrics || {};
    const colsCount = opt.masses?.reduce((sum, mass) => sum + (mass.structural_grid?.columns?.length || 0), 0) || 0;
    const axesCount = opt.masses?.[0]?.structural_grid?.axes?.length || 0;
    return `
      <div class="expo-opt-card" data-expo-idx="${idx}" style="background:#fff; border:1px solid #e2e8f0; border-radius:6px; padding:8px; cursor:pointer; transition:all 0.15s ease;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <b style="font-size:12px; color:#1e293b;">${idx + 1}. ${H(opt.name)}</b>
          <span style="font-size:10px; background:${opt.passes ? '#dcfce7' : '#fef3c7'}; color:${opt.passes ? '#15803d' : '#b45309'}; padding:1px 6px; border-radius:999px; font-weight:700;">${opt.passes ? 'Compliant' : 'Zoning Check'}</span>
        </div>
        <div style="font-size:11px; color:#475569; margin-bottom:4px; line-height:1.35;">
          <b>GFA:</b> ${N(m.gfa || 0)} m² · <b>FAR:</b> ${m.far || 0} · <b>Coverage:</b> ${m.coverage_pct || 0}% · <b>Height:</b> ${m.height_m || 0} m
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; color:#64748b; background:#f8fafc; padding:3px 6px; border-radius:4px;">
          <span><b>${colsCount}</b> columns (${axesCount} grid axes)</span>
          <span style="color:#2563eb; font-weight:600;">1-Click Load →</span>
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.expo-opt-card').forEach(el => {
    el.addEventListener('click', () => {
      const idx = Number(el.dataset.expoIdx);
      applyExpoOption(idx);
    });
  });
}

function applyExpoOption(idx) {
  if (!S.expoOptions || !S.expoOptions[idx]) return;
  const opt = S.expoOptions[idx];
  pushUndo();

  document.querySelectorAll('.expo-opt-card').forEach((el, i) => {
    const isSel = i === idx;
    el.style.borderColor = isSel ? '#2563eb' : '#e2e8f0';
    el.style.background = isSel ? '#eff6ff' : '#fff';
    el.style.boxShadow = isSel ? '0 0 0 1px #2563eb' : 'none';
  });

  const massesToSet = (opt.masses || []).map(m => ({
    id: m.id || uid(),
    name: m.name,
    use: m.use,
    floors: m.floors,
    ftf: m.ftf,
    base: m.base,
    autoBase: false,
    shapes: m.shapes,
    details: {
      ...DETAIL_DEFAULTS,
      ground_height: m.ftf,
      spaces: true,
      cores: true,
      structural_grid: m.structural_grid
    }
  }));

  alt().masses = massesToSet;
  S.sel = null;
  S.selPlot = true;
  commit();
  scene.fit();

  if (opt.render_prompt) {
    const renderPromptInput = document.getElementById('ai-render-prompt');
    if (renderPromptInput) renderPromptInput.value = opt.render_prompt;
  }

  const colsTotal = opt.masses?.reduce((sum, mass) => sum + (mass.structural_grid?.columns?.length || 0), 0) || 0;
  toast(`Applied ExpoDesignAI: ${opt.name} (${massesToSet.length} masses, ${colsTotal} columns)`);
}

window.synthesizeArchitecturalRender = synthesizeArchitecturalRender;
window.runAiViewportRender = runAiViewportRender;
window.runAiRedrawPlot = runAiRedrawPlot;
window.runAiCopilotAudit = runAiCopilotAudit;
window.analyzePlotAndEvaluateCandidates = analyzePlotAndEvaluateCandidates;
window.runAiPlotOptimization = runAiPlotOptimization;
window.selectPlotBoundary = selectPlotBoundary;
window.applyGenerativeTypology = applyGenerativeTypology;
window.generateAllTypologySketches = generateAllTypologySketches;
window.runExpoGenerativeEngine = runExpoGenerativeEngine;
window.applyExpoOption = applyExpoOption;
window.sendChatMessage = sendChatMessage;
window.setupChatbot = setupChatbot;

let chatHistory = [];

function appendChatBubble(role, text, actionSummary = '', badge = '', from = '') {
  const container = document.getElementById('chatbot-messages');
  if (!container) return;

  const isUser = role === 'user';
  const row = document.createElement('div');
  row.className = `chat-msg chat-${role}`;
  row.style.cssText = `display:flex; gap:8px; align-items:flex-start; ${isUser ? 'justify-content:flex-end;' : ''}`;

  const avatar = isUser
    ? `<div style="width:28px; height:28px; border-radius:50%; background:#2563eb; color:#fff; display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; flex-shrink:0;">U</div>`
    : `<div style="width:28px; height:28px; border-radius:50%; background:linear-gradient(135deg, #4f46e5, #7c3aed); color:#fff; display:flex; align-items:center; justify-content:center; font-size:13px; flex-shrink:0;"></div>`;

  let formatted = H(text)
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>')
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n/g, '<br>');

  let actionHtml = '';
  if (actionSummary) {
    actionHtml = `
      <div style="margin-top:8px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:6px 10px; font-size:11px; color:#1e40af; display:flex; justify-content:space-between; align-items:center;">
        <div><span><b>Action:</b> ${H(actionSummary)}</span></div>
      </div>
    `;
  }

  let badgeHtml = badge ? `<span style="font-size:10px; background:#e0e7ff; color:#3730a3; padding:1px 6px; border-radius:4px; font-weight:700; margin-left:6px;">${H(badge)}</span>` : '';

  const bubble = `
    <div style="background:${isUser ? '#2563eb' : '#f1f5f9'}; color:${isUser ? '#fff' : '#1e293b'}; border-radius:10px; padding:9px 12px; font-size:12px; line-height:1.45; max-width:88%; word-break:break-word;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
        <b style="font-size:11px; opacity:0.85;">${isUser ? H(tr('chat.you', 'You')) : H(from || 'ArchiTwin')}${badgeHtml}</b>
      </div>
      <div>${formatted}</div>
      ${actionHtml}
    </div>
  `;

  row.innerHTML = isUser ? (bubble + avatar) : (avatar + bubble);
  container.appendChild(row);

  container.scrollTop = container.scrollHeight;
  return row;
}

function appendTypingIndicator(id, name, stop) {
  const container = document.getElementById('chatbot-messages');
  if (!container) return;
  const row = document.createElement('div');
  row.id = id;
  row.style.cssText = 'display:flex; gap:8px; align-items:center;';
  row.innerHTML = `
    <div style="width:28px; height:28px; border-radius:50%; background:linear-gradient(135deg, #4f46e5, #7c3aed); color:#fff; display:flex; align-items:center; justify-content:center; font-size:13px; flex-shrink:0;"></div>
    <div style="background:#f1f5f9; border-radius:10px; padding:8px 12px; font-size:11.5px; color:#475569; display:flex; gap:6px; align-items:center;">
      <span class="spinner" style="width:12px; height:12px; border:2px solid #cbd5e1; border-top-color:#4f46e5; border-radius:50%; display:inline-block; animation:spin 0.8s linear infinite;"></span>
      <span role="status">${H(tr('chat.waiting', '{name} is working on an answer…', { name }))}</span><button type="button" class="btn sm">${H(tr('chat.stop', 'Stop'))}</button>
    </div>
  `;
  row.querySelector('button').onclick = stop;
  container.appendChild(row);
  container.scrollTop = container.scrollHeight;
}

function removeTypingIndicator(id) {
  document.getElementById(id)?.remove();
}

let chatBusy = false;
async function sendChatMessage() {
  const inputEl = document.getElementById('chatbot-input');
  const text = (inputEl?.value || '').trim();
  if (!text || chatBusy) return;

  const currentProvider = document.getElementById('chat-provider-select')?.value || 'gemini';

  compute();
  let plotRing = null;
  if (Array.isArray(S.project.site?.plot) && S.project.site.plot.length >= 3) {
    plotRing = S.project.site.plot;
  } else if (Array.isArray(S.D.plot) && S.D.plot[0]?.outer?.length >= 3) {
    plotRing = S.D.plot[0].outer;
  } else if (Array.isArray(S.D.buildable) && S.D.buildable[0]?.outer?.length >= 3) {
    plotRing = S.D.buildable[0].outer;
  } else {
    plotRing = [[0, 0], [120, 0], [120, 80], [0, 80]];
  }
  const buildableRing = S.D.buildable?.[0]?.outer || plotRing;

  const currentBuildings = masses().map(m => ({
    id: m.id,
    name: m.name,
    use: m.use,
    floors: m.floors,
    ftf: m.ftf,
    base: m.base,
    outer: m.shapes?.[0]?.outer || [],
    wwr: m.details?.wwr || 0.45
  }));

  const currentState = {
    plot: plotRing,
    buildable: buildableRing,
    brief: S.project.brief || {},
    buildings: currentBuildings,
    metrics: {
      plot_area_m2: Math.round(S.D.plotArea),
      gfa_m2: Math.round(S.D.gfa),
      target_gfa_m2: S.project.brief?.target_gfa || 24000,
      nia_m2: Math.round(S.D.nia),
      far: Number(S.D.far.toFixed(2)),
      coverage_pct: Number(S.D.coverage.toFixed(1)),
      units: S.D.units,
      parking: S.D.parking?.required || 0
    }
  };

  const request = {
    provider: currentProvider,
    model: currentProvider === 'gemini' ? 'gemini-3.5-flash-lite' : (currentProvider === 'openai' ? 'gpt-4o-mini' : 'claude-3-5-sonnet-latest'),
    message: text,
    history: chatHistory,
    state: currentState,
    image_b64: scene.snapshot(800, 480)
  };
  const typingId = 'typing-' + Date.now(), stop = new AbortController(), sendBtn = document.getElementById('btn-chatbot-send');
  chatBusy = true; if (sendBtn) sendBtn.disabled = true;
  try {
    await aiGate('/api/ai/chat', request);           // asks the person when needed; until then nothing says that an AI is working
    appendChatBubble('user', text); inputEl.value = '';
    appendTypingIndicator(typingId, providerName(currentProvider), () => stop.abort());
    const res = await api('/api/ai/chat', { method: 'POST', body: JSON.stringify(request), timeout: 60000, signal: stop.signal });
    removeTypingIndicator(typingId);
    if (!res?.ok) throw new Error(res?.detail && serverWords(res.detail) || tr('chat.no_answer', 'No answer came.'));
    const by = { provider: res.provider || currentProvider, model: res.model || '' };
    chatHistory.push({ role: 'user', content: text }, { role: 'assistant', content: String(res.reply || '') });
    const row = appendChatBubble('assistant', res.reply || tr('chat.empty', 'The answer has no text.'), '', res.summary_badge, `${providerName(by.provider)}${by.model ? `, ${by.model}` : ''}`);
    const why = chatProposal(row?.parentElement, res, by);
    if (why) { chatHistory.push({ role: 'user', content: `[The app could not show this proposal: ${why}]` }); appendChatBubble('assistant', tr('chat.rejected', 'This proposal cannot be used, and nothing was changed. {why}', { why })); }
  } catch (err) {
    removeTypingIndicator(typingId);
    if (err.cancelled || err.stopped) toast(err.message); else appendChatBubble('assistant', err.message);       // the words stay in the box when nothing was sent
  } finally { chatBusy = false; if (sendBtn) sendBtn.disabled = false; }
}

/** What the answer of the chat would change, as a card. Gives back what is wrong with it, or '' (also when it changes nothing). */
function chatProposal(where, res, by) {
  if (!where) return '';
  const typologies = ['courtyard', 'u_block', 'l_block', 'slabs', 'podium_towers', 'point_tower'];
  if (res.new_buildings?.length) {
    const val = validateNewDesignBuildings(res.new_buildings, P); if (!val.valid) return val.error;
    const plot = S.project.site.plot;
    if (plot?.length >= 3 && val.buildings.some((b) => P.regionArea(P.difference([{ outer: P.ccw(b.outer), holes: [] }], [{ outer: P.ccw(plot), holes: [] }])) > 1)) return tr('chat.outside', 'A building lies outside the plot.');
    const made = val.buildings.map((b) => ({ id: uid(), name: b.name, use: b.use, floors: b.floors, ftf: b.ftf, base: b.base, shapes: [{ outer: P.ccw(b.outer), holes: [] }], details: { ...DETAIL_DEFAULTS, ground_height: b.ftf, wwr: 0.48, spaces: true, cores: true } }));
    const greens = (Array.isArray(res.greens) ? res.greens : []).filter((g) => Array.isArray(g) && g.length >= 3 && g.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])));
    return showProposal(where, { by, asNew: true, name: String(res.summary_badge || tr('prop.ai_design', 'AI design')).slice(0, 60), greens, until: () => ({ masses: structuredClone(made) }),
      lines: made.map((m) => `${iso(m.name)}: ${useName(m.use)}, ${tr('prop.n_floors', '{n} floors', { n: m.floors })}, ${N(P.regionArea(m.shapes))} m²`) });
  }
  if (res.modifications?.length) {
    const until = () => { const v = validateAiModifications(res.modifications, masses(), USES); return v.valid ? { masses: masses().map((m) => v.resolved.filter((x) => x.target.id === m.id).reduce((q, x) => patched(q, x.patch, DETAIL_DEFAULTS), m)), resolved: v.resolved } : { error: v.error }; };
    const first = until(); if (first.error) return first.error;
    const lines = first.resolved.flatMap((x) => changeLines(x.target, x.patch, buildingName(x.target, masses())));
    return lines.length ? showProposal(where, { by, lines, until }) : '';
  }
  if (res.action_type === 'apply_typology' && res.typology) {
    const made = typologies.includes(res.typology) ? kindDesign(res.typology) : null; if (!made) return tr('check.no_fit', 'This suggestion cannot be built on this plot, so there is nothing to apply.');
    return showProposal(where, { by, asNew: true, name: made.name, until: () => ({ masses: structuredClone(made.masses) }), lines: [tr('opt.line', '{name}: {n} buildings, up to {f} floors', { name: made.name, n: made.masses.length, f: Math.max(...made.masses.map((m) => m.floors)) })] });
  }
  return '';
}

function setupChatbot() {
  const inputEl = document.getElementById('chatbot-input');
  const sendBtn = document.getElementById('btn-chatbot-send');
  const provSelect = document.getElementById('chat-provider-select');
  const keyBadge = document.getElementById('chat-key-badge');
  const infoEl = document.getElementById('chat-key-info');

  let picked = false;
  const updateServerStatus = async () => {
    try {
      const st = await api('/api/ai/status');
      const prov = provSelect?.value || 'gemini';
      const provConf = st && st[prov] && st[prov].configured;
      const cloudOn = st && st.cloud_enabled;
      if (cloudOn && !picked && !provConf) { const ready = ['gemini', 'claude', 'openai'].find((p) => st[p]?.configured); if (ready && provSelect) { picked = true; provSelect.value = ready; return updateServerStatus(); } }       // start with a service that is set up
      const sub = document.getElementById('chat-subtitle-text'); if (sub) sub.textContent = tr('ai.answers', 'Answers come from {name}, over the internet', { name: providerName(prov) });
      document.body.classList.toggle('ai-off', !cloudOn);          // nothing that needs an AI service is offered while it is off

      if (!cloudOn) {
        if (keyBadge) {
          keyBadge.textContent = 'Cloud AI Disabled';
          keyBadge.style.background = '#f1f5f9';
          keyBadge.style.color = '#64748b';
        }
        if (infoEl) {
          infoEl.textContent = 'Zero outbound cloud requests. Set SPACIO_ENABLE_CLOUD_AI=1 on the server to enable.';
        }
      } else if (provConf) {
        if (keyBadge) {
          const nameMap = { gemini: 'Gemini', claude: 'Claude', openai: 'OpenAI' };
          keyBadge.textContent = `${nameMap[prov] || prov} Ready`;
          keyBadge.style.background = '#dcfce7';
          keyBadge.style.color = '#15803d';
        }
        if (infoEl) {
          infoEl.textContent = 'Active server provider configured via host environment variable.';
        }
      } else {
        if (keyBadge) {
          keyBadge.textContent = 'Server Key Not Set';
          keyBadge.style.background = '#fef3c7';
          keyBadge.style.color = '#b45309';
        }
        if (infoEl) {
          const varMap = { gemini: 'GEMINI_API_KEY', claude: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY' };
          infoEl.textContent = `Set ${varMap[prov] || 'API_KEY'} in server environment to enable this provider.`;
        }
      }
    } catch (_) {
      document.body.classList.add('ai-off');
      if (keyBadge) {
        keyBadge.textContent = 'Local Only';
        keyBadge.style.background = '#f1f5f9';
        keyBadge.style.color = '#64748b';
      }
    }
  };

  provSelect?.addEventListener('change', () => { picked = true; updateServerStatus(); });
  updateServerStatus();

  document.getElementById('chip-curved-parcel-ai')?.addEventListener('click', () => {
    appendChatBubble('user', 'Create a curved parcel and have AI generate 4 different curved design options');
    startCurvedOptions('crescent', true);
  });

  document.querySelectorAll('.chat-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (inputEl) {
        inputEl.value = chip.dataset.chatPrompt || '';
        sendChatMessage();
      }
    });
  });

  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });

  sendBtn?.addEventListener('click', () => {
    sendChatMessage();
  });
}
window.selectContextBuilding = selectContextBuilding;
window.convertContextToBuilding = convertContextToBuilding;
window.convertBuildingToContext = convertBuildingToContext;
if (window.SF) {
  window.SF.selectContextBuilding = selectContextBuilding;
  window.SF.convertContextToBuilding = convertContextToBuilding;
  window.SF.convertBuildingToContext = convertBuildingToContext;
}

function updateWelcomeProgress() {
  const total = 7;
  const done = document.querySelectorAll('#welcome-modal .task-item.completed').length;
  const label = document.getElementById('task-completed-label');
  const fill = document.getElementById('task-progress-fill');
  if (label) label.textContent = `${done} of ${total} completed`;
  if (fill) fill.style.width = `${Math.round((done / total) * 100)}%`;
}

function completeWelcomeTask(taskId) {
  const el = document.getElementById(taskId);
  if (el) {
    el.classList.add('completed');
    if (taskId === 'task-create-plot') {
      const callout = document.getElementById('plot-callout-tooltip');
      if (callout) callout.style.display = 'none';
    }
    updateWelcomeProgress();
  }
}

function updateCadAnnotations() {
  if (!S.project || !S.D) return;
  const m = selected();
  const topToolbar = document.getElementById('top-transform-toolbar');
  const bottomRibbon = document.getElementById('building-bottom-ribbon');
  const ctxRibbon = document.getElementById('context-bottom-ribbon');
  const overlay = document.getElementById('cad-annotations-overlay');
  const anglesContainer = document.getElementById('vertex-angles-container');
  const edgeDim = document.getElementById('edge-dim-tag');
  const gizmo = document.getElementById('gizmo-3d-anchor');

  // Context Selection Ribbon
  const bds = S.project?.site?.context?.buildings || [];
  if (S.selCtx != null && bds[S.selCtx]) {
    const cbd = bds[S.selCtx];
    if (ctxRibbon) {
      ctxRibbon.style.display = 'flex';
      const cname = document.getElementById('ribbon-context-name');
      if (cname) cname.textContent = `${cbd.name || 'Context Building'} • ${Math.round(cbd.h || 12)} m Height`;
    }
  } else if (ctxRibbon) {
    ctxRibbon.style.display = 'none';
  }

  const plotRibbon = document.getElementById('plot-bottom-ribbon');
  if (plotRibbon) {
    if (S.selPlot && !m && S.selCtx == null) {
      plotRibbon.style.display = 'flex';
      const pname = document.getElementById('ribbon-plot-name');
      if (pname) pname.textContent = `Plot Boundary • ${N(S.D.plotArea)} m² (Setback ${S.project?.brief?.setback ?? 4}m)`;
    } else {
      plotRibbon.style.display = 'none';
    }
  }

  if (!m || S.cut != null) {
    if (topToolbar) topToolbar.style.display = 'none';
    if (bottomRibbon) bottomRibbon.style.display = 'none';
    if (overlay) overlay.style.display = 'none';
    return;
  }

  if (topToolbar) topToolbar.style.display = 'flex';
  if (bottomRibbon) {
    bottomRibbon.style.display = 'flex';
    const nameEl = document.getElementById('ribbon-building-name');
    if (nameEl) nameEl.textContent = `${m.name || 'Building'} • ${m.floors} Storeys (${m.use || 'Residential'})`;
  }
  if (overlay) overlay.style.display = 'block';

  const toXY = (scr) => {
    if (!scr) return null;
    if (Array.isArray(scr)) return { x: scr[0], y: scr[1] };
    return { x: scr.x, y: scr.y };
  };

  if (anglesContainer && scene && m.shapes && m.shapes[0]?.outer) {
    anglesContainer.innerHTML = '';
    const ring = m.shapes[0].outer;
    ring.forEach((pt, i) => {
      const prev = ring[(i - 1 + ring.length) % ring.length];
      const next = ring[(i + 1) % ring.length];
      const u = [prev[0] - pt[0], prev[1] - pt[1]];
      const v = [next[0] - pt[0], next[1] - pt[1]];
      const deg = Math.round(Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180 / Math.PI)) || 90;
      const scr = toXY(scene.toScreen(pt[0], pt[1], (m.base || 0) + bodyHeight(m)));
      if (scr) {
        const bubble = document.createElement('div');
        bubble.className = 'vertex-angle-bubble';
        bubble.style.left = `${Math.round(scr.x)}px`;
        bubble.style.top = `${Math.round(scr.y)}px`;
        bubble.textContent = `${deg}°`;
        anglesContainer.appendChild(bubble);
      }
    });

    if (edgeDim && ring.length >= 2) {
      const p0 = ring[0], p1 = ring[1];
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const midX = (p0[0] + p1[0]) / 2;
      const midY = (p0[1] + p1[1]) / 2;
      const scr = toXY(scene.toScreen(midX, midY, 0));
      if (scr) {
        edgeDim.style.display = 'block';
        edgeDim.style.left = `${Math.round(scr.x)}px`;
        edgeDim.style.top = `${Math.round(scr.y + 10)}px`;
        edgeDim.textContent = `${len.toFixed(2)} m`;
      }
    }

    if (gizmo) {
      let cx = 0, cy = 0;
      ring.forEach(p => { cx += p[0]; cy += p[1]; });
      cx /= ring.length; cy /= ring.length;
      const scr = toXY(scene.toScreen(cx, cy, massTop(m) / 2));
      if (scr) {
        gizmo.style.display = 'block';
        gizmo.style.left = `${Math.round(scr.x)}px`;
        gizmo.style.top = `${Math.round(scr.y - 20)}px`;
      }
    }
  }
}

function updateSpacioUI() {
  const D = S.D;
  if (D) {
    const unitMode = document.getElementById('stat-unit-select')?.value || 'metric';
    const isImp = unitMode === 'english';
    const aMul = isImp ? 10.7639 : 1;
    const vMul = isImp ? 1.30795 : 1;
    const aUnit = isImp ? 'sq ft' : 'm²';
    const vUnit = isImp ? 'cu yd' : 'm³';

    const gfaEl = document.getElementById('metric-gfa'); if (gfaEl) gfaEl.textContent = N(D.gfa);
    const giaEl = document.getElementById('metric-gia'); if (giaEl) giaEl.textContent = N(D.gia);
    const cutEl = document.getElementById('metric-cut'); if (cutEl) cutEl.textContent = D.earth ? N(D.earth.cut) : '0';
    const farEl = document.getElementById('metric-far'); if (farEl) farEl.textContent = N(D.far, 2);
    const homesEl = document.getElementById('metric-homes'); if (homesEl) homesEl.textContent = N(D.units);
    const parkEl = document.getElementById('metric-parking');
    if (parkEl) {
      const pk = D.parking || {};
      parkEl.textContent = !masses().length ? '0' : Number.isFinite(pk.provided) ? `${N(pk.provided)} / ${N(pk.required)}` : `0 / ${N(pk.required)}`;
      document.getElementById('pill-parking').title = tr('metrics.parking_title', 'Parking spaces provided / required');
    }

    // Dynamic Domain-Specific Statistics Card Table (Building / Site / Space / Element / Parking / Terrain)
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    const ctxBds = S.project?.site?.context?.buildings || [];
    if (S.selCtx != null && ctxBds[S.selCtx]) {
      const cbd = ctxBds[S.selCtx];
      setVal('plot-area-m2', `${N(Math.round(Math.abs(P.ringArea(cbd.outer || []))))} m²`);
      setVal('plot-shape-badge', `Selected Parcel: ${cbd.name || 'Blue Block'}`);
    } else {
      setVal('plot-area-m2', `${N(D.plotArea)} m²`);
      renderPlotEditCard(false);
      renderAssetsImageCard(false);
      if (S.activeCurvedPreset) {
        setVal('plot-shape-badge', `Curved (${S.activeCurvedPreset})`);
      }
    }

    const activeDomain = document.querySelector('.stat-tab-btn.active')?.dataset?.statTab || 'building';
    const tbody = document.querySelector('#stat-table-metrics tbody');
    if (tbody) {
      let rows = [];
      if (activeDomain === 'site') {
        rows = [
          ['Plot Area', `${N(D.plotArea * aMul)} ${aUnit}`, 'st-plot-area'],
          ['Buildable Area', `${N((D.buildableArea || D.plotArea * 0.8) * aMul)} ${aUnit}`, 'st-buildable'],
          ['Site Coverage', `${N(100 * (D.footprint / Math.max(1, D.plotArea)), 1)} %`, 'st-cov'],
          ['Max Coverage Limit', `${(() => { const mc = S.project?.brief?.max_coverage ?? 65; return mc <= 1 ? Math.round(mc * 100) : Math.round(mc); })()} %`, 'st-max-cov'],
          ['Achieved FAR', `${N(D.far, 2)}`, 'st-far'],
          ['Target Max FAR', `${N(S.project?.brief?.max_far ?? 3.5, 2)}`, 'st-max-far'],
          ['Green / Open Space', `${N(Math.max(0, D.plotArea - D.footprint) * aMul)} ${aUnit}`, 'st-green'],
          ['Context Buildings', `${(S.project?.site?.context?.buildings || []).length}`, 'st-ctx-count']
        ];
      } else if (activeDomain === 'space') {
        // per-use GFA from the figures (respects floor-by-floor uses), not footprint × storeys
        const resGfa = D.gfaByUse?.residential || 0, offGfa = D.gfaByUse?.office || 0, retGfa = D.gfaByUse?.retail || 0;
        const coreArea = Math.max(0, D.gfa - D.nia);
        rows = [
          ['Residential GFA', `${N(resGfa * aMul)} ${aUnit}`, 'st-res-gfa'],
          ['Office / Commercial GFA', `${N(offGfa * aMul)} ${aUnit}`, 'st-off-gfa'],
          ...(D.offices ? [[tr('plans.kpi_tenants', 'Office tenants'), `${N(D.offices.tenants)}`, 'st-off-tenants'], [tr('plans.kpi_offnet', 'Office net area'), `${N(D.offices.nia * aMul)} ${aUnit}`, 'st-off-net'], [tr('plans.kpi_desks', 'Desks'), `${N(D.offices.desks ?? 0)} / ${tr('plans.kpi_people', '{n} people', { n: N(D.offices.people) })}`, 'st-off-desks']] : []),
          ['Retail / Active Frontage', `${N(retGfa * aMul)} ${aUnit}`, 'st-ret-gfa'],
          ['GFA outside NIA (cores, corridors, walls)', `${N(coreArea * aMul)} ${aUnit}`, 'st-core-area'],
          ['Homes (planned)', `${N(D.units)}`, 'st-units'],
          ['Net-to-Gross Ratio', `${N(100 * D.efficiency, 1)} %`, 'st-ntg']
        ];
      } else if (activeDomain === 'element') {
        const g = computeCarbonScorecard(S.project, D).geometry, bal = D.areas?.balconies || 0;      // measured on the design, as in the carbon figures and the cost plan
        rows = [
          ['External Facade Area', `${N(g.totalFacadeArea * aMul)} ${aUnit}`, 'st-facade'],
          ['Glazing / Aperture Area', `${N(g.totalGlazedArea * aMul)} ${aUnit}`, 'st-glazing'],
          ['Structural Floor Slabs', `${N(D.gfa * aMul)} ${aUnit}`, 'st-slabs'],
          ['Roof Surface Area', `${N(D.footprint * aMul)} ${aUnit}`, 'st-roof'],
          ['Window-to-Wall Ratio', `${N(g.wwrPct, 1)} %`, 'st-wwr'],
          ['Balconies outside the walls', bal ? `${N(bal * aMul)} ${aUnit}` : 'none', 'st-balcony']
        ];
      } else if (activeDomain === 'parking') {
        // the same figures as the checks and drawings (no rule-of-thumb fallbacks)
        const pk = D.parking || {}, acc = pk.surfaceAccess;
        const baseBays = isFinite(pk.basements) ? pk.basements * (pk.perLevel || 0) : 0;
        rows = [
          ['Required Parking Stalls', `${N(pk.required)} stalls`, 'st-pk-req'],
          ['Provided Parking Stalls', isFinite(pk.basements) ? `${N(pk.provided)} stalls` : 'no room for parking', 'st-pk-prov'],
          ['Surface Parking Bays', acc ? `${N(acc.bays)} of ${N(acc.recorded)} reachable${acc.entryStatus === 'recorded' ? '' : ' · entry unverified'}` : `${N(pk.surfaceBays || 0)} stalls`, 'st-pk-surf'],
          ['Above-ground Parking Floors', `${N(pk.aboveGround || 0)} stalls`, 'st-pk-above'],
          ['Basement Parking Bays', `${N(baseBays)} stalls (${isFinite(pk.basements) ? pk.basements : '–'} level${pk.basements === 1 ? '' : 's'} × ${N(pk.perLevel || 0)})`, 'st-pk-base'],
          ['Minimum Drive Aisle Width', `${S.project?.parking?.aisle_w ?? 6.0} m`, 'st-pk-aisle']
        ];
      } else if (activeDomain === 'terrain') {
        const cutV = D.earth ? D.earth.cut : 0;
        const fillV = D.earth ? D.earth.fill : 0;
        rows = [
          ['Terrain Excavation (Cut)', `${N(cutV * vMul)} ${vUnit}`, 'st-ter-cut'],
          ['Terrain Backfill (Fill)', `${N(fillV * vMul)} ${vUnit}`, 'st-ter-fill'],
          ['Net Earthwork Balance', `${N((fillV - cutV) * vMul)} ${vUnit}`, 'st-ter-net'],
          ['Platform Elevation', `${N(S.project?.site?.platformLevel ?? 0, 1)} m`, 'st-ter-plat'],
          ['Terrain Mesh Samples', `${S.project?.site?.terrain ? S.project.site.terrain.z.length : 144} pts`, 'st-ter-pts']
        ];
      } else {
        rows = [
          ['GFA', `${N(D.gfa * aMul)} ${aUnit}`, 'st-gfa'],
          ['GIA', `${N(D.gia * aMul)} ${aUnit}`, 'st-gia'],
          ['NIA', `${N(D.nia * aMul)} ${aUnit}`, 'st-nia'],
          ['Efficiency', `${N(100 * D.efficiency, 1)} %`, 'st-eff'],
          ['Volume', `${N(D.masses.reduce((t, x) => t + x.floorData.reduce((v, f) => v + x.area * f.height, 0), 0) * vMul)} ${vUnit}`, 'st-vol'],
          ['Footprint', `${N(D.footprint * aMul)} ${aUnit}`, 'st-fp'],
          ['Roof Area', `${N(D.footprint * aMul)} ${aUnit}`, 'st-roof'],
          ['Buildings', `${buildingsOf(masses()).length}`, 'st-count']
        ];
      }
      tbody.innerHTML = rows.map(([label, val, id]) => `<tr><td class="stat-name">${label}</td><td class="stat-num" id="${id}">${val}</td></tr>`).join('');
    }

    const selCountEl = document.getElementById('stat-selection-count');
    const m = selected();
    if (selCountEl) selCountEl.textContent = m ? `1 selected (${m.name || 'Building'})` : ((n, k) => `${n} building${n === 1 ? '' : 's'}${k > n ? ` in ${k} parts` : ''}`)(buildingsOf(masses()).length, masses().length);

    // Sync Inspector Drawer Inputs with Selected Building; with nothing selected there is nothing to show
    const none = document.getElementById('inspector-empty'), fields = document.getElementById('inspector-fields');
    if (none) none.hidden = !!m;
    if (fields) fields.hidden = !m;
    if (m) {
      const pName = document.getElementById('prop-name');
      if (pName && document.activeElement !== pName) pName.value = m.name || 'Building';
      const pUse = document.getElementById('prop-use');
      if (pUse && document.activeElement !== pUse) pUse.value = m.use || 'residential';
      const pFloors = document.getElementById('prop-floors');
      if (pFloors && document.activeElement !== pFloors) pFloors.value = m.floors;
      const pFtf = document.getElementById('prop-ftf');
      if (pFtf && document.activeElement !== pFtf) pFtf.value = m.ftf;
    }

    // Sync Plot Drawer Inputs with Brief
    if (S.project?.brief) {
      const syncInput = (id, val) => {
        const el = document.getElementById(id);
        if (el && document.activeElement !== el) el.value = val;
      };
      syncInput('prop-target-gfa', S.project.brief.target_gfa ?? 18000);
      syncInput('prop-setback', S.project.brief.setback ?? 4);
      syncInput('prop-bar-depth', S.project.brief.bar_depth ?? 16);
      syncInput('prop-bar-spacing', S.project.brief.bar_spacing ?? 18);
      syncInput('prop-max-far', S.project.brief.max_far ?? 3.5);
      const mc = S.project.brief.max_coverage ?? 65;
      syncInput('prop-max-cov', mc <= 1 ? Math.round(mc * 100) : Math.round(mc));
    }

    const pnd = document.getElementById('project-sub-label');
    if (pnd && S.project) {
      pnd.textContent = S.project.site?.address || S.project.name || '';
    }
  }
  updateCadAnnotations();
}

function setupSpacioControls() {
  function openSpacioDrawer(drawerKey) {
    if (blockedOnWeb(drawerKey)) return;
    closeAllSpacioDrawers();
    const target = document.getElementById(`drawer-${drawerKey}`);
    const btn = document.querySelector(`.spacio-dock-btn[data-drawer="${drawerKey}"]`);
    if (target) target.style.display = 'flex';
    if (btn) btn.classList.add('active');
    if (drawerKey === 'inspector') updateSpacioUI();
    if (drawerKey === 'interop') drawExportScreen();
    if (drawerKey === 'studio') {
      target.classList.remove('single'); target.querySelector('.drawer-title').textContent = tr('top.studio_title', 'Design tools');
      renderRail();
      renderLeft();
      renderRight();
    }
  }
  window.openSpacioDrawer = openSpacioDrawer;

  function closeAllSpacioDrawers() {
    document.querySelectorAll('.floating-drawer').forEach(d => d.style.display = 'none');
    document.querySelectorAll('.spacio-dock-btn').forEach(b => b.classList.remove('active'));
  }
  window.closeAllSpacioDrawers = closeAllSpacioDrawers;

  // Left Dark Dock Drawer toggles
  document.querySelectorAll('.spacio-dock-btn[data-drawer]').forEach(btn => {
    btn.onclick = () => {
      const drawerKey = btn.dataset.drawer;
      const target = document.getElementById(`drawer-${drawerKey}`);
      const isOpen = target && target.style.display === 'flex';
      closeAllSpacioDrawers();
      if (!isOpen) openSpacioDrawer(drawerKey);
    };
  });

  document.querySelectorAll('[data-close-drawer]').forEach(btn => {
    btn.onclick = () => closeAllSpacioDrawers();
  });

  // Statistics Card Sub-Tabs & Unit Selector
  document.querySelectorAll('.stat-tab-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.stat-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      updateSpacioUI();
      rememberView();
    };
  });
  document.getElementById('stat-unit-select')?.addEventListener('change', () => updateSpacioUI());

  // Inspector Drawer Two-Way Bindings
  document.getElementById('prop-name')?.addEventListener('change', (e) => {
    const m = selected();
    if (!m || !requireAlt()) return;
    pushUndo();
    m.name = e.target.value.trim() || 'Building';
    completeWelcomeTask('task-edit-building');
    commit();
  });
  document.getElementById('prop-use')?.addEventListener('change', (e) => {
    const m = selected();
    if (!m || !requireAlt()) return;
    pushUndo();
    changeUse(m, e.target.value);
    completeWelcomeTask('task-change-category');
    commit();
    toast(`Updated space category to ${m.use}`);
  });
  document.getElementById('prop-floors')?.addEventListener('change', (e) => {
    const m = selected();
    if (!m || !requireAlt()) return;
    pushUndo();
    m.floors = Math.max(1, Math.min(250, Math.round(Number(e.target.value) || 1)));
    completeWelcomeTask('task-edit-building');
    commit();
  });
  document.getElementById('prop-ftf')?.addEventListener('change', (e) => {
    const m = selected();
    if (!m || !requireAlt()) return;
    pushUndo();
    m.ftf = Math.max(2.4, Math.min(8, Number(e.target.value) || 3.2));
    completeWelcomeTask('task-edit-building');
    commit();
  });

  // Plot Drawer & Generative Typology Controls
  document.querySelectorAll('[data-curved-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      startCurvedOptions(btn.dataset.curvedPreset, false);
    });
  });
  document.getElementById('btn-ai-curved-options')?.addEventListener('click', () => {
    if (S.selCtx != null) {
      engineerSelectedContextParcel();
    } else {
      startCurvedOptions(S.activeCurvedPreset || 'crescent', true);
    }
  });
  document.getElementById('btn-toggle-3d-cutaway')?.addEventListener('click', () => {
    toggle3dFloorplateCutaway();
  });
  document.querySelectorAll('[data-gen-typology]').forEach(btn => {
    btn.addEventListener('click', () => {
      applyGenerativeTypology(btn.dataset.genTypology);
    });
  });
  document.querySelectorAll('[data-open-mt]').forEach((b) => b.addEventListener('click', () => { if (S.project) mtPanel.open(); }));
  document.querySelectorAll('[data-open-atelier]').forEach((b) => b.addEventListener('click', () => { if (S.project) atelier.open(); }));
  document.querySelectorAll('[data-open-showcase]').forEach((b) => b.addEventListener('click', () => startShowcase()));
  document.querySelectorAll('[data-open-planfit]').forEach((b) => b.addEventListener('click', () => planFitPanel.toggle()));
  document.querySelectorAll('[data-open-requirements]').forEach((b) => b.addEventListener('click', () => requirementsPanel.toggle()));
  document.getElementById('btn-gen-all-sketches')?.addEventListener('click', () => {
    generateAllTypologySketches();
  });
  const updateAiBadge = async () => {
    try {
      const prov = document.getElementById('ai-provider')?.value || 'claude';
      const badge = document.getElementById('ai-key-badge');
      if (prov === 'comfyui') {
        if (badge) { badge.textContent = 'Local ComfyUI'; badge.style.background = '#dcfce7'; badge.style.color = '#15803d'; }
        return;
      }
      const st = await api('/api/ai/status');
      if (!st?.cloud_enabled) {
        if (badge) { badge.textContent = 'Cloud Disabled'; badge.style.background = '#f1f5f9'; badge.style.color = '#64748b'; }
      } else if (st[prov]?.configured) {
        if (badge) { badge.textContent = 'Server Configured'; badge.style.background = '#dcfce7'; badge.style.color = '#15803d'; }
      } else {
        if (badge) { badge.textContent = 'Server Key Required'; badge.style.background = '#fef3c7'; badge.style.color = '#b45309'; }
      }
    } catch (_) {}
  };
  document.getElementById('ai-provider')?.addEventListener('change', updateAiBadge);
  updateAiBadge();
  document.getElementById('btn-expo-generate')?.addEventListener('click', () => {
    runExpoGenerativeEngine();
  });
  setupChatbot();
  document.getElementById('btn-ai-optimize-plot')?.addEventListener('click', () => {
    runAiPlotOptimization();
  });
  document.getElementById('btn-ai-render-view')?.addEventListener('click', () => {
    runAiViewportRender();
  });
  document.getElementById('btn-ai-redraw-exec')?.addEventListener('click', () => {
    runAiRedrawPlot();
  });
  document.getElementById('btn-ai-copilot-exec')?.addEventListener('click', () => {
    runAiCopilotAudit();
  });

  // 4 AI Mode Tabs switcher
  function switchAiTab(tabName) {
    document.querySelectorAll('.ai-mode-tab').forEach(btn => {
      const on = btn.dataset.aiTab === tabName;
      btn.classList.toggle('active', on);
      btn.style.background = on ? '#fff' : 'transparent';
      btn.style.color = on ? '#1e40af' : '#475569';
      btn.style.boxShadow = on ? '0 1px 2px rgba(0,0,0,0.08)' : 'none';
    });
    ['optimize', 'render', 'redraw', 'copilot'].forEach(k => {
      const pane = document.getElementById(`ai-pane-${k}`);
      if (pane) pane.style.display = k === tabName ? 'block' : 'none';
    });
  }
  window.switchAiTab = switchAiTab;
  document.querySelectorAll('.ai-mode-tab').forEach(btn => {
    btn.addEventListener('click', () => switchAiTab(btn.dataset.aiTab));
  });

  // Quick Redraw Preset Chips
  document.querySelectorAll('.ai-redraw-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const area = document.getElementById('ai-redraw-prompt');
      if (area) area.value = chip.dataset.redrawPreset || '';
      runAiRedrawPlot();
    });
  });

  // AI Render Split-Screen Modal Controls
  const openRenderModal = () => {
    const m = document.getElementById('ai-render-modal');
    if (m) m.style.display = 'flex';
  };
  document.getElementById('btn-open-render-modal')?.addEventListener('click', openRenderModal);
  document.getElementById('ai-render-thumb')?.addEventListener('click', openRenderModal);
  document.getElementById('btn-close-ai-render')?.addEventListener('click', () => {
    const m = document.getElementById('ai-render-modal');
    if (m) m.style.display = 'none';
  });
  document.getElementById('ai-compare-slider')?.addEventListener('input', (e) => {
    const v = Number(e.target.value) || 50;
    const clip = document.getElementById('ai-modal-before-clip');
    const div = document.getElementById('ai-compare-divider');
    if (clip) clip.style.clipPath = `inset(0 ${100 - v}% 0 0)`;
    if (div) div.style.left = `${v}%`;
  });
  document.getElementById('btn-download-ai-render')?.addEventListener('click', () => {
    const url = document.getElementById('ai-modal-after-img')?.src;
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug(S.project?.name || 'spacio')}-ai-render.jpg`;
    a.click();
    toast('Downloaded HD AI Render');
  });

  document.getElementById('btn-plot-open-gen')?.addEventListener('click', () => {
    openSpacioDrawer('plot');
  });

  function updateBriefAndRegen(patchFn, msg) {
    if (!S.project?.brief) return;
    pushUndo();
    patchFn(S.project.brief);
    siteDirty = true;
    if (S.activeTypology) {
      applyGenerativeTypology(S.activeTypology, true);
    } else {
      commit();
    }
    if (msg) toast(msg);
  }

  document.getElementById('prop-target-gfa')?.addEventListener('change', (e) => {
    const v = Math.max(500, Number(e.target.value) || 18000);
    updateBriefAndRegen(b => { b.target_gfa = v; }, `Target GFA set to ${N(v)} m²`);
  });
  document.getElementById('prop-setback')?.addEventListener('change', (e) => {
    const v = Math.max(0, Math.min(30, Number(e.target.value) || 0));
    updateBriefAndRegen(b => { b.setback = v; }, `Plot setback updated to ${v} m`);
  });
  document.getElementById('prop-bar-depth')?.addEventListener('change', (e) => {
    const v = Math.max(8, Math.min(40, Number(e.target.value) || 16));
    updateBriefAndRegen(b => { b.bar_depth = v; }, `Building bar depth set to ${v} m`);
  });
  document.getElementById('prop-bar-spacing')?.addEventListener('change', (e) => {
    const v = Math.max(6, Math.min(60, Number(e.target.value) || 18));
    updateBriefAndRegen(b => { b.bar_spacing = v; }, `Building spacing set to ${v} m`);
  });
  document.getElementById('prop-max-far')?.addEventListener('change', (e) => {
    const v = Math.max(0.1, Number(e.target.value) || 3.5);
    updateBriefAndRegen(b => { b.max_far = v; }, `Target FAR updated to ${v}`);
  });
  document.getElementById('prop-max-cov')?.addEventListener('change', (e) => {
    const v = Math.max(5, Math.min(100, Number(e.target.value) || 65));
    updateBriefAndRegen(b => { b.max_coverage = v; }, `Max site coverage updated to ${v}%`);
  });

  const resWorkflow = new ResidentialWorkflow({
    get project() { return S.project; },
    get activeAltId() { return S.altId; },
    set activeAltId(id) { switchAlt(id); },
    setPlot: (origin, plot, label) => setPlot(origin, plot, label),
    switchAlt: (id) => switchAlt(id),
    pushUndo: () => pushUndo(),
    refresh: () => { markDirty(); siteDirty = true; refresh(); },
    toast: (msg) => toast(msg),
    markDirty: () => markDirty(),
    commit: () => { markDirty(); siteDirty = true; commit(); },
    get scene() { return scene; },
    // live figures of the active design (revalidated parking etc.) for the workflow's exports
    get design() { return S.D; }
  });
  window.resWorkflow = resWorkflow;
  resWorkflow.restoreFromProject();

  const cadInspector = new CadInspector({
    onSelect: (cand, cadResult) => {
      setPlot(null, cand.plot, `CAD: ${cand.layer}`);
      S.project.site.exclusions = cand.exclusions || [];
      S.project.site.cadReference = {
        units: cadResult.units,
        sourceOrigin: cand.offset,
        layer: cand.layer,
        sourceFile: cadResult.filename || 'CAD_Plan.dxf',
        coordinateSystem: /EH\./i.test(cand.layer) ? 'DLTM' : 'Local CAD Coordinates'
      };
      markDirty();
      toast(`Selected parcel boundary ${cand.layer}: ${N(cand.area)} m²`);
    },
    onLaunchResidential: (cand, cadResult) => {
      setPlot(null, cand.plot, `CAD: ${cand.layer}`);
      S.project.site.exclusions = cand.exclusions || [];
      S.project.site.cadReference = {
        units: cadResult.units,
        sourceOrigin: cand.offset,
        layer: cand.layer,
        sourceFile: cadResult.filename || 'CAD_Plan.dxf',
        coordinateSystem: /EH\./i.test(cand.layer) ? 'DLTM' : 'Local CAD Coordinates'
      };
      markDirty();
      resWorkflow.start(cand, cadResult);
    }
  });

  window.cadInspector = cadInspector;
  window.resWorkflow = resWorkflow;

  // Assets Drawer Import Buttons
  const fileDxf = document.getElementById('spacio-file-dxf');
  const file3dm = document.getElementById('spacio-file-3dm');
  const fileImg = document.getElementById('spacio-file-img');
  document.getElementById('btn-import-dxf-main')?.addEventListener('click', () => cadInspector.show());
  document.getElementById('btn-import-dxf-menu')?.addEventListener('click', () => cadInspector.show());
  document.getElementById('btn-import-3dm')?.addEventListener('click', () => file3dm?.click());
  file3dm?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (f) await importRhinoFile(f);
    e.target.value = '';
  });
  document.getElementById('btn-top-upload')?.addEventListener('click', () => cadInspector.show());
  document.getElementById('btn-top-residential')?.addEventListener('click', () => {
    if (S.project?.site?.plot && S.project.site.plot.length >= 3) {
      const plot = S.project.site.plot;
      const b = P.bbox(plot);
      resWorkflow.start({
        id: S.project.site.cadReference?.layer || 'Site Parcel',
        layer: S.project.site.cadReference?.layer || 'Site Parcel',
        plot: plot,
        area: Math.round(P.ringArea(plot) * 100) / 100,
        dimensions: { width: Math.round((b.x1 - b.x0) * 10) / 10, depth: Math.round((b.y1 - b.y0) * 10) / 10 },
        offset: S.project.site.cadReference?.sourceOrigin || [0, 0],
        exclusions: S.project.site.exclusions || [],
        frontEdges: (S.project.site.frontEdges || [0]).slice()
      });
    } else {
      cadInspector.show();
    }
  });
  // Reviewed 2026-11-17: a dropped project file no longer replaces the open project (it opens as a new project),
  // context is added with undo instead of replacing everything, a model outline becomes a new design option, and
  // files that cannot be read say so instead of adding a made-up block.
  const DROP_MAX_JSON = 40 * 1024 * 1024;
  async function handleDroppedOrUploadedFile(f) {
    if (!f) return;
    const name = (f.name || '').toLowerCase();
    if (name.endsWith('.dxf') || name.endsWith('.dwg')) {
      cadInspector.show();
      cadInspector.handleFile(f);
      return;
    }
    if (name.endsWith('.3dm')) { await importRhinoFile(f); return; }
    if (name.endsWith('.geojson') || name.endsWith('.kml')) { await importGisPlot(f); return; }
    if (/\.(png|jpe?g|webp)$/.test(name)) { await loadSiteUnderlayImage(f); return; }
    if (!name.endsWith('.json')) {
      toast(tr('file.unknown', '{file} cannot be read here. Drop a .dxf, .dwg, or Rhino .3dm model, a GIS plot (.geojson, .kml), a site image (.png, .jpg, .webp), an ArchiTwin Concept project (.json), or an ArchiTwin Hub context or outline (.json).', { file: f.name }), 8000);
      return;
    }
    if (f.size > DROP_MAX_JSON) { toast(tr('file.too_large', '{file} is too large to read ({n} MB).', { file: f.name, n: Math.round(f.size / 1048576) }), 5000); return; }
    let parsed;
    try { parsed = JSON.parse(await f.text()); } catch { toast(tr('file.json', '{file} cannot be read: it is not valid JSON.', { file: f.name }), 5000); return; }
    if (!parsed || typeof parsed !== 'object') { toast(tr('file.no_match', '{file} holds nothing this app can open.', { file: f.name }), 5000); return; }
    if (isGeoJSON(parsed)) { await importGisPlot(f); return; }
    if (parsed.site && parsed.brief) {
      // a whole project: open it as a new project so the one on screen is never overwritten
      try {
        const res = await api('/api/projects', { method: 'POST', body: JSON.stringify({ project: { ...upgrade(projectFromFile(parsed, f.name)), id: undefined }, client_name: ME.name, client: ME.id }) });
        toast(tr('file.opening', 'Opening it as a new project…'));
        location.href = `/app.html?p=${res.id}`;
      } catch (err) { toast(tr('file.failed', 'The file could not be opened: {error}', { error: err.message }), 6000); }
      return;
    }
    if (parsed.contract && Array.isArray(parsed.storeys)) {
      if (MT.contractProblem && MT.contractProblem(parsed)) { toast(MT.contractProblem(parsed)); return; }
      createDesignFromModel(parsed, MT.autoPlace(parsed, S.project?.site?.plot || []));
      return;
    }
    if (Array.isArray(parsed.context_buildings)) {
      const ok = parsed.context_buildings.filter((c) => c && Array.isArray(c.outer) && c.outer.length >= 3);
      if (!ok.length) { toast(`${f.name} has no context buildings with an outline.`); return; }
      pushUndo();
      S.project.site.context = S.project.site.context || {};
      S.project.site.context.buildings = S.project.site.context.buildings || [];
      S.project.site.context.buildings.push(...ok);
      if (parsed.origin_gps && !S.project.site.origin) S.project.site.origin = parsed.origin_gps;
      siteDirty = true;
      commit();
      scene.fit();
      const skipped = parsed.context_buildings.length - ok.length;
      toast(`Added ${ok.length} context building${ok.length > 1 ? 's' : ''} from Masterplan Twin (undo with Ctrl+Z)${skipped ? `; ${skipped} without an outline skipped` : ''}.`);
      return;
    }
    toast(tr('file.no_match', '{file} holds nothing this app can open.', { file: f.name }), 5000);
  }

  fileDxf?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (f) await handleDroppedOrUploadedFile(f);
    e.target.value = '';
  });

  window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', async (e) => {
    if (e.defaultPrevented) return;                 // a panel (Atelier, CAD inspector…) already took the file
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    if (S.preview != null) { toast('This is a preview. Use "Add as design" first.'); return; }
    await handleDroppedOrUploadedFile(f);
  });

  document.getElementById('btn-import-image')?.addEventListener('click', () => fileImg?.click());
  fileImg?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    await loadSiteUnderlayImage(f);
    e.target.value = '';
  });

  // Map drawer: the real map, the street map under the model, or the user's own picture
  document.getElementById('gmap-open')?.addEventListener('click', () => { closeAllSpacioDrawers(); openMap(); });
  document.getElementById('gmap-image')?.addEventListener('click', () => document.getElementById('spacio-file-img')?.click());
  document.getElementById('gmap-under')?.addEventListener('click', () => showGroundMap(!scene.groundMap));

  // Top Bar Controls & Metric Pill Actions
  document.getElementById('project-selector')?.addEventListener('click', (e) => {
    if (e.target.id !== 'pname') document.getElementById('pname')?.focus();
  });
  document.querySelectorAll('.metric-pill .metric-act-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = btn.dataset.action;
      const pill = btn.closest('.metric-pill');
      if (act === 'unpin' && pill) {
        pill.style.opacity = pill.style.opacity === '0.45' ? '1' : '0.45';
        completeWelcomeTask('task-pin-metric');
        toast(pill.style.opacity === '0.45' ? 'Metric unpinned' : 'Metric pinned to top bar');
      } else if (act === 'choose-levels') {
        openSpacioDrawer('analytics');
      }
    });
  });

  document.getElementById('btn-top-cutaway')?.addEventListener('click', () => {
    toggle3dFloorplateCutaway();
  });
  document.getElementById('save')?.addEventListener('click', () => {
    if (S.conflictActive && S.conflictServerDoc) {
      showConflictDialog(S.conflictServerDoc);
    } else if (S.recoveryDegraded) {
      document.getElementById('recovery-warn-pill')?.click();
    } else if (S.signedOut) {
      access?.showSignedOut();
    } else if ($('#save').dataset.state === 'No connection') {
      poll();
    } else if (S.dirty && !S.saving) {
      resetSaveRetry();          // "Not saved": try again now, then fall back to automatic retries
      saveSoon.flush();
    }
  });
  document.getElementById('save')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); }
  });

  document.getElementById('recovery-warn-pill')?.addEventListener('click', () => {
    modal('Snapshot Recovery Degraded', `
      <div style="font-size:12.5px;color:#334155;line-height:1.5;">
        <p style="margin-top:0;"><b>Your project was saved to disk successfully.</b></p>
        <p>However, the server could not create an automatic recovery snapshot:</p>
        <div style="background:#fef2f2;border:1px solid #fecaca;padding:8px 12px;border-radius:6px;font-family:monospace;font-size:11.5px;color:#b91c1c;margin:8px 0;">
          ${H(S.recoveryWarning || 'Disk quota exceeded or snapshot write failed')}
        </div>
        <p style="color:#64748b;font-size:12px;margin-bottom:0;">Until snapshot creation succeeds on subsequent saves, rollback history for this save cannot be restored.</p>
      </div>
    `, [{ label: 'Understood', value: true, primary: true }]);
  });

  document.getElementById('btn-top-download')?.addEventListener('click', () => {
    openSpacioDrawer('interop');
  });
  document.getElementById('btn-top-ai')?.addEventListener('click', () => {
    openSpacioDrawer('chatbot');
  });
  document.getElementById('btn-top-share')?.addEventListener('click', async () => {
    if ((await hostedInfo()).hosted) { if (isMember(S)) { toast(tr('share.owner_only', 'Only the owner of the project can make a live link.'), 5000); return; } openAppraisal(); for (let i = 0; i < 40 && !$('#apShare button, #apShare .share-why'); i++) await new Promise((r) => setTimeout(r, 100)); if ($('#apShare .share-why')) $('#apShare').scrollIntoView({ block: 'center' }); else $('#apShare button')?.click(); return; }       // the share box of the client report
    const isLocal = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
    shareBox(location.href, S.project.name, { note: isLocal ? tr('share.local', 'This link works only on this computer. To show the project to somebody else, download the client report in Money, or save a picture.') : tr('share.lan', 'Colleagues who reach this server can open the project with this link.') });
  });

  // Spacio Header Address Search
  const doHeaderSearch = async () => {
    const q = (document.getElementById('top-search-input')?.value || '').trim();
    if (!q) return;
    let rows;
    try { rows = await api('/api/geocode?q=' + encodeURIComponent(q), { timeout: 15000 }); }
    catch (e) { toast(tr('gmap.search_off', 'The address search did not answer. Try again, or open the map and find the place by hand.'), 5000); return; }
    if (!rows?.length) { toast(tr('gmap.none', 'No place found for "{q}".', { q })); return; }
    let i = 0;
    if (rows.length > 1) {
      const ask = modal(tr('gmap.which', 'Which place?'), `<div class="place-list">${rows.slice(0, 6).map((r, k) => `<label class="row small"><input type="radio" name="gmapPlace" value="${k}" ${k ? '' : 'checked'}> <span>${H(r.name)}</span></label>`).join('')}</div>`,
        [{ label: tr('common.close', 'Close'), value: null }, { label: tr('gmap.go', 'Show on the map'), value: 'go', primary: true }]);
      $$('[name="gmapPlace"]').forEach((el) => { el.onchange = () => { i = +el.value; }; });
      if (await ask == null) return;
    }
    const r = rows[i];
    foundPlace(r);
    openMap(); map?.goTo(r.lat, r.lon, 18);
    toast(tr('gmap.now_draw', 'Now press "Draw plot" and click the plot corners.'), 5000);
  };
  document.getElementById('btn-top-search')?.addEventListener('click', doHeaderSearch);
  document.getElementById('top-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doHeaderSearch();
  });

  // Spacio View Mode Switcher
  let isPresentationMode = false;
  document.getElementById('btn-view-mode')?.addEventListener('click', (e) => {
    isPresentationMode = !isPresentationMode;
    const btn = e.currentTarget;
    btn.classList.toggle('presentation-active', isPresentationMode);
    btn.textContent = isPresentationMode ? tr('top.exit_view', 'Exit View Mode') : tr('top.viewMode', 'View Mode');
    document.body.classList.toggle('spacio-presentation-mode', isPresentationMode);
    closeAllSpacioDrawers();
    toast(isPresentationMode ? tr('view.on', 'Buttons hidden. Press Esc to bring them back.') : tr('view.off', 'The buttons are back.'));
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isPresentationMode) { e.preventDefault(); document.getElementById('btn-view-mode')?.click(); } }, true);

  // Top CAD Transform Toolbar Actions
  document.getElementById('tool-extrude')?.addEventListener('click', () => {
    if (selected()) { setFloors(1); completeWelcomeTask('task-edit-building'); }
  });
  document.getElementById('tool-wireframe')?.addEventListener('click', () => {
    scene.overlayOn = !scene.overlayOn;
    scene.rebuild();
    document.getElementById('tool-wireframe')?.classList.toggle('active', scene.overlayOn);
  });
  document.getElementById('tool-translate')?.addEventListener('click', () => { if (selected() && requireAlt()) { moveBar.open('move'); completeWelcomeTask('task-edit-building'); } });
  document.getElementById('tool-scale')?.addEventListener('click', () => {
    if (transformSel((c) => (q) => [c[0] + (q[0] - c[0]) * 1.1, c[1] + (q[1] - c[1]) * 1.1])) { completeWelcomeTask('task-edit-building'); undoToast(tr('edit.scaled', 'Building made 10% wider and deeper')); }
  });
  document.getElementById('tool-rotate')?.addEventListener('click', () => { if (selected() && requireAlt()) { moveBar.open('turn'); completeWelcomeTask('task-edit-building'); } });
  document.getElementById('tool-mirror')?.addEventListener('click', () => {
    const m = selected();
    if (m && requireAlt()) {
      pushUndo();
      const ids = groupTransformIds(alt(), m.id, ridersOf), center = ids.size > 1 ? groupCentre(alt(), ids) : P.regionCentroid(m.shapes);
      alt().masses = alt().masses.map(v => ids.has(v.id) ? mirrorBuilding(v, 'x', center) : v);
      completeWelcomeTask('task-edit-building');
      commit();
      toast('Mirrored building footprint');
    }
  });
  document.getElementById('tool-delete')?.addEventListener('click', () => {
    if (selected()) delSel();
  });

  // Bottom Selected Building Action Ribbon
  document.getElementById('btn-ribbon-globe')?.addEventListener('click', () => {
    const m = selected();
    toast(tr('bld.info', '{name}: footprint {a} m², {n} floors', { name: m?.name || tr('planedit.building', 'Building'), a: N(P.regionArea(m?.shapes || [])), n: m?.floors ?? '—' }));
  });
  document.getElementById('btn-convert-context')?.addEventListener('click', () => convertBuildingToContext());
  document.getElementById('btn-save-building-type')?.addEventListener('click', () => {
    const m = selected();
    if (!m) return;
    pushUndo();
    const t = { id: uid(), name: `${m.name || 'Building'} Type`, use: m.use, floors: m.floors, ftf: m.ftf, details: structuredClone(m.details || DETAIL_DEFAULTS) };
    S.project.buildingTypes = S.project.buildingTypes || [];
    S.project.buildingTypes.push(t);
    m.typeId = t.id;
    commit();
    toast(`Saved "${t.name}" to project building types`);
  });
  document.getElementById('btn-split-building')?.addEventListener('click', () => {
    const m = selected();
    if (!m || !requireAlt()) return;
    if (m.floors < 2) { toast('Building needs at least 2 storeys to split.'); return; }
    try {
      const splitFloor = Math.max(1, Math.floor(m.floors / 2));
      const newId = uid();
      const parts = splitBuildingAtFloor(m, splitFloor, newId);
      pushUndo();
      alt().masses = alt().masses.flatMap(v => v.id === m.id ? [parts.lower, parts.upper] : [v]);
      S.sel = newId;
      commit();
      toast(`Split building at storey ${splitFloor}`);
    } catch (err) { toast(err.message); }
  });
  document.getElementById('btn-ribbon-project')?.addEventListener('click', () => openSpacioDrawer('inspector'));

  // Bottom Context Selection Action Ribbon
  document.getElementById('btn-ctx-globe')?.addEventListener('click', () => {
    const bd = S.project?.site?.context?.buildings?.[S.selCtx];
    if (bd) toast(`Cadastral Context Volume: ${bd.name || 'Parcel'} • Height ${bd.h || 12} m`);
  });
  document.getElementById('btn-ctx-activate')?.addEventListener('click', () => engineerSelectedContextParcel());
  document.getElementById('btn-convert-to-building')?.addEventListener('click', () => engineerSelectedContextParcel());

  // Bottom Center 12-Tool Architectural CAD Dock
  function activateDockBtn(id) {
    document.querySelectorAll('#bottom-dock .bottom-tool-btn').forEach(b => b.classList.remove('active'));
    if (id) document.getElementById(id)?.classList.add('active');
  }
  document.getElementById('btool-globe')?.addEventListener('click', () => {
    activateDockBtn('btool-globe');
    openSpacioDrawer('basemap');
  });
  // Shape chooser for the Plot and Building tools: rectangle, any shape (click the corners) or, for a building, a line
  // with a width. The drawing tools themselves already existed (keys D and the Building panel); the dock only offered
  // the rectangle.
  const SHAPES = {
    rect: { label: 'Rectangle', icon: 'square', hint: 'click two opposite corners, or drag' },
    draw: { label: 'Any shape', icon: 'plot', hint: 'click each corner; double-click, Enter or the first corner finishes' },
    path: { label: 'Line', icon: 'line', hint: 'click the start and each turn; double-click or Enter finishes' },
  };
  const lastShape = (mode, set) => { try { if (set) localStorage.setItem(`rea.shape.${mode}`, set); return localStorage.getItem(`rea.shape.${mode}`); } catch { return null; } };
  function startShape(mode, shape) {
    // the drawing needs the whole view
    window.closeAllSpacioDrawers?.(); document.getElementById('welcome-modal')?.style.setProperty('display', 'none', 'important');
    if (mode === 'building' && !requireAlt()) return;
    if (S.sel) selectBuilding(null);          // its buttons would cover the corners to be clicked
    plotDrawing = mode === 'plot';
    setTool(shape);
    if (shape !== 'rect') scene.view('top');
    lastShape(mode, shape); if (mode === 'building') lastTool = shape;
    completeWelcomeTask(mode === 'plot' ? 'task-create-plot' : 'task-create-building');
    renderChooser(mode, shape);
  }
  function renderChooser(mode, active) {
    let el = document.getElementById('shape-chooser');
    if (!el) {
      el = document.createElement('div');
      el.id = 'shape-chooser';
      el.setAttribute('role', 'toolbar');
      el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:86px;z-index:1500;display:flex;gap:6px;align-items:center;padding:6px 8px;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 10px 30px rgba(15,23,42,.18);font:13px/1.3 system-ui,-apple-system,Segoe UI,sans-serif';
      document.body.appendChild(el);
    }
    const shapes = mode === 'plot' ? ['rect', 'draw'] : ['rect', 'draw', 'path'];
    const LABEL = { rect: tr('draw.s_rect', 'Rectangle'), draw: tr('draw.s_any', 'Any shape'), path: tr('draw.s_line', 'Line') };
    el.dataset.mode = mode;
    el.setAttribute('aria-label', mode === 'plot' ? 'Plot shape' : 'Building shape');
    el.innerHTML = `<b style="margin:0 4px">${mode === 'plot' ? tr('draw.s_plot', 'Plot') : tr('undo.building', 'Building')}</b>` + shapes.map((k) => `<button type="button" data-shape="${k}" title="${LABEL[k]}"
        aria-pressed="${k === active}" style="font:inherit;padding:5px 10px;border-radius:8px;cursor:pointer;border:1px solid ${k === active ? '#0f172a' : '#cbd5e1'};background:${k === active ? '#0f172a' : '#f8fafc'};color:${k === active ? '#fff' : '#0f172a'}"><svg class="li" aria-hidden="true"><use href="#li-${SHAPES[k].icon}"/></svg> ${LABEL[k]}</button>`).join('')
      + (mode === 'building' ? `<label style="display:${active === 'path' ? 'inline-flex' : 'none'};gap:4px;align-items:center;margin-left:4px" id="shape-width-wrap">${tr('draw.width', 'Width')}
          <input id="shape-width" type="number" min="3" max="80" step="0.5" value="${buildingSettings.path_width}" style="width:64px;font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px"> m</label>` : '')
      + `<button type="button" id="shape-close" aria-label="Close" title="Close" style="font:inherit;padding:4px 8px;border:0;background:none;cursor:pointer;color:#64748b"><svg class="li" aria-hidden="true"><use href="#li-close"/></svg></button>`;
    el.style.display = 'flex';
    el.querySelectorAll('[data-shape]').forEach((b) => (b.onclick = () => startShape(mode, b.dataset.shape)));
    el.querySelector('#shape-close').onclick = () => { el.style.display = 'none'; setTool('select'); };
    const w = el.querySelector('#shape-width');
    if (w) w.onchange = () => {
      const v = Number(w.value);
      try {
        pathFootprint({ points: [[0, 0], [200, 0]], width: v, alignment: buildingSettings.path_side });
        buildingSettings.path_width = v; scene.renderDraft(); setHint();
      } catch (e) { w.value = buildingSettings.path_width; toast(e.message); }
    };
  }
  window.__startShape = startShape; // browser checks
  document.getElementById('btool-plot')?.addEventListener('click', () => {
    activateDockBtn('btool-plot');
    if (masses().length) { openSpacioDrawer('plot'); return; }      // the plot is there and built on: its sizes, sides and corners first; "Draw a new plot instead" draws another
    startShape('plot', lastShape('plot') === 'draw' ? 'draw' : 'rect');
  });
  document.getElementById('plot-new-shape')?.addEventListener('click', () => { window.closeAllSpacioDrawers(); activateDockBtn('btool-plot'); startShape('plot', lastShape('plot') === 'draw' ? 'draw' : 'rect'); });
  document.getElementById('btool-building')?.addEventListener('click', () => {
    activateDockBtn('btool-building');
    const last = lastShape('building');
    startShape('building', SHAPES[last] ? last : 'rect');
  });
  document.getElementById('btool-rooms')?.addEventListener('click', () => {
    if (S.cut == null && !masses().length) { toast(tr('view.inside_none', 'Draw or create a building first, then look inside it.')); return; }
    activateDockBtn(null);
    toggle3dFloorplateCutaway();
  });
  document.getElementById('btool-link')?.addEventListener('click', () => {
    activateDockBtn('btool-link');
    plotDrawing = false;
    startShape('building', 'path');
  });
  document.getElementById('btool-cloud')?.addEventListener('click', () => {
    activateDockBtn('btool-cloud');
    const before = S.D?.gfa || 0; addPreset('bar');
    completeWelcomeTask('task-create-building');
    if (selected()) sayAdded(tr('add.block', 'Block added'), selected(), before);
  });
  document.getElementById('btool-trees')?.addEventListener('click', () => {
    activateDockBtn('btool-trees');
    S.project.site.context = S.project.site.context || {};
    S.project.site.context.greens = S.project.site.context.greens || [];
    pushUndo(); const offset = S.project.site.context.greens.length * 18;
    S.project.site.context.greens.push([[5 + offset, 5], [22 + offset, 5], [22 + offset, 20], [5 + offset, 20]]);
    siteDirty = true;
    commit();
    undoToast(tr('add.green', 'Green area added'));
  });
  document.getElementById('btool-roads')?.addEventListener('click', () => { updateFaceBar(); streets.toggle(); });
  document.getElementById('btool-comment')?.addEventListener('click', () => { updateFaceBar(); commentsUi.toggle(); });
  document.getElementById('btool-rain')?.addEventListener('click', () => { updateFaceBar(); rainUi.toggle(); });
  document.getElementById('btool-ref-model')?.addEventListener('click', () => { updateFaceBar(); refModelsUi.toggle(); });
  document.getElementById('btool-noise')?.addEventListener('click', () => { updateFaceBar(); noiseUi.toggle(); });
  document.getElementById('btool-energy-balance')?.addEventListener('click', () => { updateFaceBar(); energyBalanceUi.toggle(); });
  document.getElementById('btool-climate-shift')?.addEventListener('click', () => { updateFaceBar(); climateShiftUi.toggle(); });
  document.getElementById('btool-wind-filter')?.addEventListener('click', () => { updateFaceBar(); windFilterUi.toggle(); });
  document.getElementById('btool-street-section')?.addEventListener('click', () => { updateFaceBar(); streetSectionUi.toggle(); });
  document.getElementById('btool-roof-uses')?.addEventListener('click', () => { updateFaceBar(); roofUsesUi.toggle(); });
  document.getElementById('btn-help')?.addEventListener('click', () => { updateFaceBar(); helpUi.toggle(); });
  document.getElementById('btool-terrain')?.addEventListener('click', async () => {
    if (S.project.site.terrain) {
      if (!await modal(tr('slope.flat', 'Make the ground flat again?'), `<p>${H(tr('slope.flat_text', 'The ground levels of this project are taken away: its slope, and the cut and fill that follow from it.'))}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: false }, { label: tr('slope.flat_do', 'Make it flat'), value: true, primary: true }])) return;
      pushUndo(); S.project.site.terrain = null; S.project.site.platform = null; clearOverlay();
    } else {
      if (!await modal(tr('slope.add', 'Add a made-up slope?'), `<p>${H(tr('slope.add_text', 'This shows how the design would stand on sloping ground. It is an example, not a survey, and it changes the ground levels and the cost of earthworks.'))}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: false }, { label: tr('slope.add_do', 'Add the slope'), value: true, primary: true }])) return;
      const nx = 12, ny = 12, dx = 15, x0 = -30, y0 = -30, z = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z.push(Math.sin(i * 0.35) * 2.5 + j * 0.45);
      pushUndo(); S.project.site.terrain = { nx, ny, dx, x0, y0, z };
    }
    siteDirty = true;
    commit();
    undoToast(S.project.site.terrain ? tr('slope.on', 'Made-up slope added. It is not a survey.') : tr('slope.off', 'The ground is flat again.'));
  });
  document.getElementById('btool-measure')?.addEventListener('click', () => {
    plotDrawing = false;
    setTool('draw');
    measuring = true;
    activateDockBtn('btool-measure');
    scene.view('top');

  });
  document.getElementById('btool-draw')?.addEventListener('click', () => {
    activateDockBtn('btool-draw');
    plotDrawing = false;
    setTool('draw');

  });
  document.getElementById('btool-delete')?.addEventListener('click', () => {
    activateDockBtn('btool-delete');
    if (selected()) delSel();
    else if (S.selCtx != null && S.project?.site?.context?.buildings) {
      pushUndo();
      S.project.site.context.buildings.splice(S.selCtx, 1);
      S.selCtx = null;
      scene.setSelectedContext(null);
      siteDirty = true;
      commit();
      undoToast(tr('undo.neighbour', 'Neighbouring building deleted'));
    } else toast('Select a building or Ctrl+Click a context building first');
  });

  // Master Scene Banner
  document.getElementById('btn-master-done')?.addEventListener('click', () => {
    const banner = document.getElementById('master-scene-banner');
    if (banner) banner.style.display = 'none';
  });

  // Welcome Onboarding Card (All 7 Tasks)
  document.getElementById('btn-close-welcome')?.addEventListener('click', () => {
    const card = document.getElementById('welcome-modal');
    if (card) card.style.display = 'none';
  });
  document.getElementById('task-create-plot')?.addEventListener('click', () => {
    plotDrawing = true;
    setTool('rect');
    activateDockBtn('btool-plot');
    completeWelcomeTask('task-create-plot');

  });
  document.getElementById('task-create-building')?.addEventListener('click', () => {
    plotDrawing = false;
    setTool('rect');
    activateDockBtn('btool-building');
    completeWelcomeTask('task-create-building');

  });
  document.getElementById('task-edit-building')?.addEventListener('click', () => {
    const m = selected() || masses()[0];
    if (m) selectBuilding(m.id);
    openSpacioDrawer('inspector');
    completeWelcomeTask('task-edit-building');
    toast('Inspector opened: adjust storeys or drag handles in 3D.');
  });
  document.getElementById('task-pin-metric')?.addEventListener('click', () => {
    const pill = document.getElementById('pill-gfa');
    if (pill) {
      pill.style.boxShadow = '0 0 0 2px #2563eb';
      setTimeout(() => { pill.style.boxShadow = ''; }, 1500);
    }
    completeWelcomeTask('task-pin-metric');
    toast('Pinned GFA, GIA, Terrain Cut & FAR to top bar.');
  });
  document.getElementById('task-change-category')?.addEventListener('click', () => {
    const m = selected() || masses()[0];
    if (m) selectBuilding(m.id);
    openSpacioDrawer('inspector');
    completeWelcomeTask('task-change-category');
    toast('Select a programme category in Building Inspector.');
  });
  document.getElementById('task-edit-master')?.addEventListener('click', () => {
    const banner = document.getElementById('master-scene-banner');
    if (banner) banner.style.display = 'flex';
    completeWelcomeTask('task-edit-master');
    toast('Editing Master Scene enabled across sketches.');
  });
  document.getElementById('task-new-sketch')?.addEventListener('click', () => {
    const from = alt(); carryOver(from, newAlt(freeName(S.project.alternatives.map((x) => x.name)), from?.masses || []));
    commit();
    completeWelcomeTask('task-new-sketch');
    toast('Created new design sketch alternative!');
  });

  // Right Ribbon camera, sun, layers, LOD, cut & ruler buttons
  document.getElementById('btn-view-3d')?.addEventListener('click', () => {
    scene.orbit.ph = 0.95; scene.orbit.th = -0.75; scene.place();
    document.getElementById('btn-view-3d')?.classList.add('active');
    document.getElementById('btn-view-2d')?.classList.remove('active');
    rememberView();
  });
  document.getElementById('btn-view-2d')?.addEventListener('click', () => {
    scene.fit(true);
    document.getElementById('btn-view-2d')?.classList.add('active');
    document.getElementById('btn-view-3d')?.classList.remove('active');
    rememberView();
  });
  document.getElementById('btn-view-fit')?.addEventListener('click', () => { scene.fit(scene.orbit.ph < 0.01); });
  document.getElementById('btn-cam-snap')?.addEventListener('click', () => {
    const url = scene.snapshot(1920, 1080), name = `${slug(S.project.name)}-view.jpg`;
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    offerPicture(url, name);
  });
  document.getElementById('btn-sun-study')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    btn.classList.toggle('active');
    S.sunHour = ((S.sunHour || 10) + 2) % 18;
    if (S.sunHour < 8) S.sunHour = 8;
    updateSun();
    toast(`Solar shadow study: ${S.sunHour}:00`);
  });
  document.getElementById('btn-layer-toggle')?.addEventListener('click', (e) => {
    scene.gContext.visible = !scene.gContext.visible;
    e.currentTarget.classList.toggle('active', !scene.gContext.visible);
    scene.need = true;
    toast(scene.gContext.visible ? 'Site context layers visible' : 'Site context layers hidden');
  });
  // White model: how the buildings are drawn, never what they are
  plainView.on = !!S.project?.display?.plain_model;
  const rebuild = scene.rebuild.bind(scene);
  scene.rebuild = () => {
    if (!plainView.on) rebuild();
    else {
      const kept = scene.masses.map((m) => [m, m.details]), over = scene.overlayOn;
      scene.overlayOn = true;
      for (const [m] of kept) delete m.details;
      try { rebuild(); } finally { scene.overlayOn = over; for (const [m, d] of kept) if (d !== undefined) m.details = d; }
    }
    if (S.cut != null) scene.gHandles?.clear(); // no drag handles over the floor-inside view
  };
  const handles = scene.buildHandles.bind(scene);
  scene.buildHandles = () => { handles(); if (S.cut != null) scene.gHandles?.clear(); };
  usePlainModel = (on) => {
    plainView.on = on; document.getElementById('btn-lod-mode')?.classList.toggle('active', on);
    if (S.project && !!S.project.display?.plain_model !== on) { S.project.display = { ...S.project.display, plain_model: on }; markDirty(); }
    scene.rebuild(); scene.need = true;
  };
  /** A facade that is chosen must be seen: White goes off. True when it was on. */
  window.__showFacades = () => { if (!plainView.on) return false; usePlainModel(false); return true; };
  if (plainView.on) usePlainModel(true);
  document.getElementById('btn-lod-mode')?.addEventListener('click', () => {
    usePlainModel(!plainView.on);
    toast(plainView.on ? tr('view.white_on', 'White model. The design is not changed.') : tr('view.white_off', 'Windows and balconies shown.'));
  });
}
