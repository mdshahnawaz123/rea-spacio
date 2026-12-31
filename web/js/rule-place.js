// The rules in this app are Dubai's. A plot somewhere else is told so, wherever rules are used.
import { tr } from './i18n.js';
const PLACES = [
  ['abu_dhabi', 'Abu Dhabi', /\babu\s?dhabi\b|\bal ain\b|أبو\s?ظبي|ابوظبي|العين/i], ['sharjah', 'Sharjah', /\bsharjah\b|الشارقة/i], ['ajman', 'Ajman', /\bajman\b|عجمان/i],
  ['rak', 'Ras Al Khaimah', /\bras al[ -]khaimah\b|رأس الخيمة/i], ['fujairah', 'Fujairah', /\bfujairah\b|الفجيرة/i], ['uaq', 'Umm Al Quwain', /\bumm al[ -]quwain\b|أم القيوين/i],
];
/** The emirate outside Dubai that a text names: { key, name } or null. A text that also names Dubai (a street called after another emirate) counts as Dubai. */
export function otherEmirate(text) {
  const t = String(text || ''); if (/\bdubai\b|دبي/i.test(t)) return null;
  const q = PLACES.find(([, , re]) => re.test(t)); return q ? { key: q[0], name: q[1] } : null;
}
const nameOf = (q) => ({ abu_dhabi: () => tr('place.abu_dhabi', 'Abu Dhabi'), sharjah: () => tr('place.sharjah', 'Sharjah'), ajman: () => tr('place.ajman', 'Ajman'), rak: () => tr('place.rak', 'Ras Al Khaimah'), fujairah: () => tr('place.fujairah', 'Fujairah'), uaq: () => tr('place.uaq', 'Umm Al Quwain') }[q.key]());
/** What to say about the rules for a plot outside Dubai; '' for Dubai or when the place is not known. */
export function placeNote(project, text = '') {
  const q = otherEmirate(text) || otherEmirate(project?.site?.address); if (!q) return '';
  return tr('place.note', 'Your plot is in {place}. The rules used here are Dubai’s: the rules of {place} are not in this app. Check setbacks, height, parking and room sizes with the authority there.', { place: nameOf(q) });
}
