// Reads a project file somebody imports. A file that holds no project says so; an older file without a name gets the name of the file.
import { tr } from './i18n.js';

const thing = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export function projectFromFile(raw, fileName = '') {
  const p = thing(raw) && !raw.site && thing(raw.project) ? raw.project : raw;
  if (!thing(p) || !thing(p.site) || !thing(p.brief)) throw new Error(tr('file.not_project', 'This is not an ArchiTwin Concept project file.'));
  if (!Array.isArray(p.alternatives) && !(Array.isArray(p.site.plot) && p.site.plot.length > 2)) throw new Error(tr('file.empty', 'This file holds no plot and no design, so there is nothing to open.'));
  const name = typeof p.name === 'string' ? p.name.trim() : '';
  return { ...p, name: name || String(fileName).replace(/(\.siteform)?\.json$/i, '').trim() || tr('file.untitled', 'Untitled project') };
}
export function readJson(text) { try { return JSON.parse(text); } catch { throw new Error(tr('file.not_json', 'This file cannot be read: it is not valid JSON.')); } }
