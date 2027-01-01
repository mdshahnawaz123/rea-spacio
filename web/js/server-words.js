// What the server says, in the language of the page. The server answers in English; its words are looked up here. A text that is not in the
// list is technical: an Arabic page then gives the reason in general words, with the English behind it for whoever helps.
// tests/server-words.mjs reads server.py and teamwork.py and fails when a new message is in neither list.
import { getLocale, tr } from './i18n.js';

export const SERVER_WORDS = [
  ['server.disk_full', 'Your cloud storage is full ({mb} MB). Delete projects or stop links you no longer need, or download this project to your computer.'],
  ['server.large', 'Request is too large'],
  ['server.sign_down', 'Your sign-in cannot be checked at the moment. Your projects are safe. Try again in a minute.'],
  ['server.down', 'The account service could not be reached.'],
  ['server.no_answer', 'The account service gave no answer. Try again.'],
  ['server.sign_in', 'Please sign in.'],
  ['server.still_in', 'You are still signed in: the account service did not answer. Try again.'],
  ['server.cancelled', 'This request was cancelled. Start the action again.'],
  ['server.used_up', 'Your credits are used up.'],
  ['server.read_only', 'You can look at this project, but not change it. Ask its owner, or make your own copy.'],
  ['server.hub_off', 'ArchiTwin Hub is not connected to this server yet.'],
  ['server.hub_down', 'ArchiTwin Hub does not answer at the moment. Try again in a minute.'],
  ['server.hub_sign_in', 'ArchiTwin Hub did not accept your sign-in. Sign in again and try once more.'],
  ['server.hub_many', 'Too many requests to ArchiTwin Hub. Wait a minute and try again.'],
  ['server.hub_conf', 'This project is confidential. It can only be sent to a project that is marked confidential in ArchiTwin Hub.'],
  ['server.hub_conf2', 'This design is from a confidential project. Choose a project that was made as confidential.'],
  ['server.hub_already', 'This package is already in the project'],
  ['server.web_only', 'This feature is available in the desktop version of ArchiTwin Concept only.'],
  ['server.many_map', 'Too many map or climate requests. Wait a minute and try again.'],
  ['server.many_tries', 'Too many tries. Wait a minute.'],
  ['server.copy_wait', 'Wait a minute before you download it again.'],
  ['server.no_project', 'Project not found'],
  ['server.link_ended', 'This invite link has ended. Ask for a new one.'],
  ['server.links_five', 'There are already 5 open invite links. Stop them first.'],
  ['server.people_max', 'This project already has 20 people.'],
  ['server.joined_max', 'You already take part in 100 projects of others.'],
  ['server.own_project', 'This is your own project.'],
  ['server.owner_team', 'Only the owner can change who takes part.'],
  ['server.conf_share', 'A confidential project cannot be shared.'],
  ['server.conf_link', 'A confidential project cannot be shared by link'],
  ['server.not_in', 'This person is not in the project.'],
  ['server.people_many', 'Too many people in this project'],
  ['server.team_web', 'Working together by link is part of the web version of ArchiTwin Concept.'],
  ['server.link_web', 'Live links work in the web version of ArchiTwin Concept. Here, send the PDF.'],
  ['server.link_owner', 'Only the owner of the project can share it by link'],
  ['server.link_gone', 'This link does not exist or has ended'],
  ['server.link_save', 'Save the project first, then share it'],
  ['server.link_max', 'You have {n} live links. Stop one first.'],
  ['server.link_failed', 'The link could not be made. No credit was used.'],
  ['server.link_not_made', 'The link was not made and no credit was used. Try again.'],
  ['server.conf_version', 'This version is from a confidential period. Only the owner can restore it.'],
  ['server.changed', 'Project has been modified since history was loaded. Intervening save detected.'],
  ['server.first', 'Someone else saved this project first.'],
  ['server.owner_conf', 'Only the owner can change Confidential.'],
  ['server.owner_delete', 'Only the owner can delete this project. You can leave it instead.'],
  ['server.address', 'Address search is not reachable ({why}). Check the internet connection.'],
  ['server.weather', 'Weather data is not reachable ({why}). Check the internet connection.'],
  ['server.terrain', 'Terrain data is not reachable ({why}). Check the internet connection.'],
  ['server.osm', 'OpenStreetMap data is not reachable ({why}). Check the internet connection.'],
  ['server.summary', '10-year climate summary failed ({why}).'],
  ['server.area', 'The area is too large (max about 5 km).'],
  ['server.ai_conf', 'This project is marked confidential: it is never sent to cloud AI'],
  ['server.ai_unread', 'The project could not be read, so it is not sent to cloud AI'],
  ['server.ai_policy', 'Cloud AI is disabled by policy (SPACIO_ENABLE_CLOUD_AI=1 required)'],
  ['server.ai_render', 'Cloud AI is switched off. Set SPACIO_ENABLE_CLOUD_AI=1 on this computer to use AI Render.'],
  ['server.ai_failed', 'AI provider call failed ({why}). Verify your API key or model name.'],
  ['server.dwg_late', 'DWG conversion process timed out (> 60s).'],
  ['server.trash', 'Trash record not found'],
];
const rules = SERVER_WORDS.map(([key, english]) => { const names = []; return { key, english, names, re: new RegExp(`^${english.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, n) => { names.push(n); return '(.+?)'; })}$`) }; });
/** The message in the language of the page; '' when the server brought none. general: what is said when the message is not known. */
export function serverWords(detail, general = '') {
  if (typeof detail !== 'string' || !detail) return general;
  if (getLocale() === 'en') return detail;
  for (const r of rules) { const m = r.re.exec(detail); if (m) return tr(r.key, r.english, Object.fromEntries(r.names.map((n, i) => [n, m[i + 1]]))); }
  return /[\u0600-\u06ff]/.test(detail) ? detail : general ? `${general} (\u2066${detail}\u2069)` : detail;
}
