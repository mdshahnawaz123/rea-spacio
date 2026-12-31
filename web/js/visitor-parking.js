// Visitor parking for homes is the user's choice: the Dubai Building Code (Table B.13) lists none, the app used to add 10%.
// A new project adds nothing until the question is answered; projects from before keep their figure.
import { H } from './util.js';
import { tr } from './i18n.js';
import { isViewer } from './view-only.js';

export const VISITOR_SHARE = 10;
/** Whether the question is still open for a project that has homes. */
export const visitorsOpen = (project, D) => project?.parking?.visitor_asked === false && (!D || (D.units || 0) > 0);
export function setVisitors(project, yes) {
  const pk = project.parking; pk.visitor_pct = yes ? (pk.visitor_pct > 0 ? pk.visitor_pct : VISITOR_SHARE) : 0; pk.visitor_asked = true;
}
/** The question as a card with two buttons; '' when it is answered. app.js listens for [data-visitors]. */
export function visitorCard(S) {
  if (!visitorsOpen(S.project, S.D) || isViewer(S)) return '';
  const base = S.D?.parking?.required, words = tr('visitors.why', 'The Dubai Building Code lists no visitor bays for homes. The papers of the plot or the authority may still ask for them. None are added now.');
  return `<div class="ap-warn" role="group" aria-label="${H(tr('visitors.title', 'Visitor parking'))}" data-visitor-card><b>${H(tr('visitors.ask', 'Add 10% visitor parking for the homes?'))}</b> ${H(words)}${base ? ` ${H(tr('visitors.now', 'Bays needed now: {n}.', { n: base }))}` : ''}
    <div class="row" style="margin-top:8px"><button type="button" class="btn" data-visitors="yes">${H(tr('visitors.yes', 'Yes, add 10%'))}</button><button type="button" class="btn" data-visitors="no">${H(tr('visitors.no', 'No visitor bays'))}</button></div></div>`;
}
