// T-050: Affection Plan / Zoning Regulation Text & PDF Extractor.
// Deterministic, zero-dependency parser for Dubai Municipality / DDA / Trakhees / GCC affection plans.
// Never invents missing values: every extracted field carries its exact matched snippet,
// and fields absent from the text are explicitly listed as "not found in document".

const SQFT_TO_M2 = 0.09290304;
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Lightweight client-side text extractor for selectable-text PDFs (and plain .txt files).
 * Extracts literal (...) strings inside BT...ET text blocks; returns empty/low text when a PDF is scanned imagery.
 */
export function extractPdfPlainText(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const raw = new TextDecoder('latin1').decode(arr);
  if (!raw.startsWith('%PDF-')) {
    return new TextDecoder('utf-8', { fatal: false }).decode(arr);
  }
  const parts = [];
  const btRe = /BT([\s\S]*?)ET/g;
  let m;
  while ((m = btRe.exec(raw)) !== null) {
    const block = m[1];
    const strRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let s;
    const line = [];
    while ((s = strRe.exec(block)) !== null) {
      const unesc = s[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, ' ')
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/\\\\/g, '\\');
      if (unesc.trim()) line.push(unesc);
    }
    if (line.length) parts.push(line.join(' '));
  }
  return parts.join('\n').trim();
}

function parseNum(s) {
  const v = parseFloat(String(s || '').replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
}

/**
 * Parse an Affection Plan / Zoning regulation text into structured brief fields + transparent evidence.
 * Returns { extracted: [{ key, label, value, unit, matchedText }], missing: [label], metadata: { plotNumber, landUse, heightCode } }.
 */
/** Length from a match whose 2nd group is the unit; feet become metres (2 decimals). */
const metres = (m) => { const v = parseNum(m[1]); return v == null ? null : m[2] && !/^m$/i.test(m[2]) ? Math.round(v * 30.48) / 100 : v; };

export function parseAffectionPlanText(rawText) {
  const text = String(rawText || '').replace(/\u00a0/g, ' ').trim();
  const extracted = [];
  const seen = new Set();
  const add = (key, label, value, unit, matchedText) => {
    if (seen.has(key) || value == null || !Number.isFinite(value)) return;
    seen.add(key);
    extracted.push({ key, label, value: r2(value), unit, matchedText: String(matchedText).trim().slice(0, 80) });
  };

  const metadata = { plotNumber: null, landUse: null, heightCode: null };

  // 1. Plot number / reference (e.g. "Plot No: 345-6789", "Parcel ID: JVC12-04")
  const plotNoM = text.match(/(?:plot\s*(?:no\.?|number|#)|parcel\s*(?:no\.?|id)|رقم\s*القطعة)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-\/]{1,28})/i);
  if (plotNoM) metadata.plotNumber = plotNoM[1].trim();

  // 2. Land use (Residential, Mixed Use, Commercial, Villa, Hotel, Office)
  const useM = text.match(/(?:land\s*use|permitted\s*use|usage|zoning|الاستخدام)\s*[:\-]?\s*([A-Za-z][A-Za-z0-9 \/\-&]{2,40})/i);
  if (useM) metadata.landUse = useM[1].split(/[\r\n,;]/)[0].trim();

  // 3. Plot area (m² or sq.ft) — informational metadata (does not overwrite geometry directly)
  const plotAreaM = text.match(/(?:plot\s*area|site\s*area|land\s*area|مساحة\s*الأرض)\s*[:\-]?\s*([\d,]+(?:\.\d+)?)\s*(sq\.?\s*ft|sqft|ft2|ft²|m2|m²|sqm)?/i);
  if (plotAreaM) {
    let v = parseNum(plotAreaM[1]);
    if (v != null && plotAreaM[2] && /ft/i.test(plotAreaM[2])) v *= SQFT_TO_M2;
    if (v != null && v > 10) metadata.plotAreaM2 = r2(v);
  }

  // 4. Allowed GFA / Target GFA (m² or sq.ft)
  const gfaM = text.match(/(?:max(?:imum)?\s*gfa|allowed\s*gfa|permissible\s*gfa|target\s*gfa|total\s*gfa|gfa)\s*[:\-=]?\s*([\d,]+(?:\.\d+)?)\s*(sq\.?\s*ft|sqft|ft2|ft²|m2|m²|sqm)?/i);
  if (gfaM) {
    let v = parseNum(gfaM[1]);
    if (v != null && gfaM[2] && /ft/i.test(gfaM[2])) v *= SQFT_TO_M2;
    if (v != null && v >= 50) add('target_gfa', 'Target / allowed GFA', v, 'm²', gfaM[0]);
  }

  // 5. FAR / Plot Ratio
  const farM = text.match(/(?:\bfar\b|floor\s*area\s*ratio|plot\s*ratio|معامل\s*البناء)\s*[:\-=]?\s*(?:1\s*:\s*)?(\d+(?:\.\d+)?)/i);
  if (farM) {
    const v = parseNum(farM[1]);
    if (v != null && v > 0 && v <= 40) add('max_far', 'Max FAR', v, '', farM[0]);
  }

  // 6. Site Coverage (%)
  const covM = text.match(/(?:max(?:imum)?\s*(?:site\s*|plot\s*|ground\s*)?coverage|building\s*coverage|coverage\s*limit|نسبة\s*البناء)\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*%?/i);
  if (covM) {
    const v = parseNum(covM[1]);
    if (v != null && v > 0 && v <= 100) add('max_coverage', 'Max coverage', v, '%', covM[0]);
  }

  // 7. GCC Height formula: e.g. "2B + G + 3P + 18", "G+12", "G + 1"
  const formulaM = text.match(/\b(?:(\d+)\s*B\s*\+\s*)?G(?:\s*\+\s*(\d+)\s*P)?(?:\s*\+\s*(\d+))?(?:\s*\+\s*R)?\b/i);
  if (formulaM && (formulaM[2] != null || formulaM[3] != null)) {
    metadata.heightCode = formulaM[0].replace(/\s+/g, '');
    const pod = formulaM[2] ? parseInt(formulaM[2], 10) : 0;
    const upper = formulaM[3] ? parseInt(formulaM[3], 10) : 0;
    const totalFloors = 1 + pod + upper;
    add('max_floors', 'Max storeys', totalFloors, 'storeys', formulaM[0]);
    if (pod > 0) add('podium_floors', 'Podium storeys', pod, 'storeys', formulaM[0]);
  } else {
    const flM = text.match(/(?:max(?:imum)?\s*(?:floors?|storeys?|stories)|height\s*in\s*floors)\s*[:\-=]?\s*(\d+)/i);
    if (flM) {
      const v = parseInt(flM[1], 10);
      if (v >= 1 && v <= 200) add('max_floors', 'Max storeys', v, 'storeys', flM[0]);
    }
  }

  // 8. Max building height (m)
  const hM = text.match(/(?:max(?:imum)?\s*(?:building\s*)?height|height\s*limit|الارتفاع\s*الأقصى)\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(m|ft|feet|foot|')(?!\w)/i);
  if (hM) {
    const v = metres(hM);
    if (v != null && v >= 3 && v <= 1000) add('max_height', 'Max height', v, 'm', hM[0]);
  }

  // 9. Setbacks: Front / Road, Side, Rear (plus uniform setback fallback)
  const sbFrontM = text.match(/(?:front\s*(?:\/?\s*road)?\s*setback|road\s*setback|setback\s*[-:]?\s*front|الارتداد\s*الأمامي)\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(m|ft|feet|foot|')?(?!\w)/i);
  if (sbFrontM) add('setback_front', 'Front (road) setback', metres(sbFrontM), 'm', sbFrontM[0]);

  const sbSideM = text.match(/(?:side\s*setbacks?|setback\s*[-:]?\s*sides?|الارتداد\s*الجانبي)\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(m|ft|feet|foot|')?(?!\w)/i);
  if (sbSideM) add('setback_side', 'Side setback', metres(sbSideM), 'm', sbSideM[0]);

  const sbRearM = text.match(/(?:rear\s*setback|back\s*setback|setback\s*[-:]?\s*(?:rear|back)|الارتداد\s*الخلفي)\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(m|ft|feet|foot|')?(?!\w)/i);
  if (sbRearM) add('setback_rear', 'Rear setback', metres(sbRearM), 'm', sbRearM[0]);

  if (!seen.has('setback_front') && !seen.has('setback_side') && !seen.has('setback_rear')) {
    const sbAllM = text.match(/(?:setbacks?\s*(?:all\s*sides|around)?)\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(m|ft|feet|foot|')(?!\w)/i);
    if (sbAllM) {
      const v = metres(sbAllM);
      add('setback_front', 'Front (road) setback', v, 'm', sbAllM[0]);
      add('setback_side', 'Side setback', v, 'm', sbAllM[0]);
      add('setback_rear', 'Rear setback', v, 'm', sbAllM[0]);
    }
  }

  // Explicitly list standard zoning fields not found in the document (never invent values)
  const ALL_LABELS = [
    ['target_gfa', 'Target / allowed GFA'],
    ['max_far', 'Max FAR'],
    ['max_coverage', 'Max coverage'],
    ['max_floors', 'Max storeys'],
    ['max_height', 'Max height'],
    ['setback_front', 'Front (road) setback'],
    ['setback_side', 'Side setback'],
    ['setback_rear', 'Rear setback'],
  ];
  const missing = ALL_LABELS.filter(([k]) => !seen.has(k)).map(([, label]) => label);

  return { extracted, missing, metadata };
}

/** Apply selected extracted fields to a project brief (mutates a clone and returns `{ brief, appliedCount }`). */
export function applyAffectionPlanToBrief(brief, extracted, selectedKeys = null) {
  const next = { ...(brief || {}) };
  const allow = selectedKeys ? new Set(selectedKeys) : null;
  let appliedCount = 0;
  for (const item of extracted || []) {
    if (allow && !allow.has(item.key)) continue;
    if (Number.isFinite(item.value)) {
      next[item.key] = item.value;
      appliedCount++;
    }
  }
  return { brief: next, appliedCount };
}
