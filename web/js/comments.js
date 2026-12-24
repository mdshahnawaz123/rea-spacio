// T-058: Model-pinned comments (pure data, limits, relative-to-building positioning).
// project.comments = [{ id, alt, mass?, at: [x, y, z], text, by, when, done, replies: [{ id, text, by, when }] }]
// Comments never affect figures, checks, drawings, exports, or analysis hashes.
import * as P from './poly.js';

export const COMMENT_LIMITS = Object.freeze({
  maxComments: 300,
  maxReplies: 30,
  maxText: 1000,
  maxName: 80,
});

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const uid = () => 'c' + Math.random().toString(36).slice(2, 10);

/** Strip email addresses so display names never expose an email. */
export function sanitizeDisplayName(name) {
  const s = String(name || '').trim().slice(0, COMMENT_LIMITS.maxName);
  if (!s) return '';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    return s.split('@')[0].slice(0, COMMENT_LIMITS.maxName);
  }
  return s;
}

/** Deterministic anchor [cx, cy, base] of a mass in world plan coords (x, y, z-up). */
export function massAnchor(m) {
  if (!m?.shapes?.length) return [0, 0, fin(m?.base) ? m.base : 0];
  const c = P.regionCentroid(m.shapes);
  return [r3(c[0]), r3(c[1]), r3(fin(m.base) ? m.base : 0)];
}

/** Convert a world point [x, y, z] (plan x, plan y, elevation z) to stored `at` (relative to mass if attached). */
export function toStoredAt(worldPt, mass) {
  const wx = fin(worldPt?.[0]) ? worldPt[0] : 0;
  const wy = fin(worldPt?.[1]) ? worldPt[1] : 0;
  const wz = fin(worldPt?.[2]) ? worldPt[2] : 0;
  if (!mass) return [r3(wx), r3(wy), r3(wz)];
  const a = massAnchor(mass);
  return [r3(wx - a[0]), r3(wy - a[1]), r3(wz - a[2])];
}

/** Resolve a comment's current world position [x, y, z], or null if its attached building was removed. */
export function commentWorldPos(comment, alt) {
  if (!comment || !Array.isArray(comment.at) || comment.at.length !== 3) return null;
  if (!comment.mass) return [comment.at[0], comment.at[1], comment.at[2]];
  const m = (alt?.masses || []).find((x) => x.id === comment.mass);
  if (!m) return null;
  const a = massAnchor(m);
  return [r3(a[0] + comment.at[0]), r3(a[1] + comment.at[1]), r3(a[2] + comment.at[2])];
}

/** True when a comment was attached to a building that no longer exists in its design. */
export function isBuildingRemoved(comment, alt) {
  if (!comment?.mass) return false;
  return !(alt?.masses || []).some((x) => x.id === comment.mass);
}

/** Validate a single comment object; returns '' if valid or an error string. */
export function commentIssue(c) {
  if (!c || typeof c !== 'object') return 'Invalid comment.';
  if (typeof c.id !== 'string' || !c.id || c.id.length > 40) return 'Comment id is required.';
  if (typeof c.alt !== 'string' || c.alt.length > 40) return 'Comment design id is invalid.';
  if (c.mass != null && (typeof c.mass !== 'string' || !c.mass || c.mass.length > 40)) return 'Comment building id is invalid.';
  if (!Array.isArray(c.at) || c.at.length !== 3 || !c.at.every(fin)) return 'Comment position must be [x, y, z].';
  if (typeof c.text !== 'string' || !c.text.trim() || c.text.length > COMMENT_LIMITS.maxText) return 'Comment text must be 1 to 1,000 characters.';
  if (typeof c.by !== 'string' || c.by.length > COMMENT_LIMITS.maxName) return 'Comment author is invalid.';
  if (typeof c.done !== 'boolean') return 'Comment done flag must be boolean.';
  if (!Array.isArray(c.replies) || c.replies.length > COMMENT_LIMITS.maxReplies) return 'Too many replies (max 30).';
  for (const r of c.replies) {
    if (!r || typeof r !== 'object') return 'Invalid reply.';
    if (typeof r.text !== 'string' || !r.text.trim() || r.text.length > COMMENT_LIMITS.maxText) return 'Reply text must be 1 to 1,000 characters.';
    if (typeof r.by !== 'string' || r.by.length > COMMENT_LIMITS.maxName) return 'Reply author is invalid.';
  }
  return '';
}

export function listComments(project) {
  return Array.isArray(project?.comments) ? project.comments : [];
}

/** Create and append a new comment on `project.comments`. */
export function addComment(project, { altId, mass = null, worldAt, text, by = '' }) {
  const list = listComments(project);
  if (list.length >= COMMENT_LIMITS.maxComments) {
    throw new Error(`Comment limit reached (${COMMENT_LIMITS.maxComments}).`);
  }
  const cleanText = String(text || '').trim().slice(0, COMMENT_LIMITS.maxText);
  if (!cleanText) throw new Error('Comment text cannot be empty.');
  const item = {
    id: uid(),
    alt: String(altId || ''),
    ...(mass ? { mass: String(mass.id) } : {}),
    at: toStoredAt(worldAt, mass),
    text: cleanText,
    by: sanitizeDisplayName(by),
    when: new Date().toISOString(),
    done: false,
    replies: [],
  };
  const err = commentIssue(item);
  if (err) throw new Error(err);
  if (!Array.isArray(project.comments)) project.comments = [];
  project.comments.push(item);
  return item;
}

/** Append a reply to an existing comment. */
export function addReply(project, commentId, { text, by = '' }) {
  const c = listComments(project).find((x) => x.id === commentId);
  if (!c) throw new Error('Comment not found.');
  if (!Array.isArray(c.replies)) c.replies = [];
  if (c.replies.length >= COMMENT_LIMITS.maxReplies) {
    throw new Error(`Reply limit reached (${COMMENT_LIMITS.maxReplies}).`);
  }
  const cleanText = String(text || '').trim().slice(0, COMMENT_LIMITS.maxText);
  if (!cleanText) throw new Error('Reply text cannot be empty.');
  const rep = {
    id: uid(),             // so that two people can reply at the same moment
    text: cleanText,
    by: sanitizeDisplayName(by),
    when: new Date().toISOString(),
  };
  c.replies.push(rep);
  return rep;
}

export function toggleCommentDone(project, commentId) {
  const c = listComments(project).find((x) => x.id === commentId);
  if (!c) return null;
  c.done = !c.done;
  return c;
}

export function deleteComment(project, commentId) {
  if (!Array.isArray(project?.comments)) return false;
  const idx = project.comments.findIndex((x) => x.id === commentId);
  if (idx < 0) return false;
  project.comments.splice(idx, 1);
  return true;
}

/** Filter comments by design (`altId` or 'all') and status ('all' | 'open' | 'done'). */
export function filterComments(project, { altId = 'all', status = 'all' } = {}) {
  return listComments(project).filter((c) => {
    if (altId !== 'all' && c.alt !== altId) return false;
    if (status === 'open' && c.done) return false;
    if (status === 'done' && !c.done) return false;
    return true;
  });
}
