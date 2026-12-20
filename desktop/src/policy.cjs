'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const ORIGIN = 'portal01://workspace';
function appURL(value) {
  try { const u = new URL(value); return u.protocol === 'portal01:' && u.hostname === 'workspace' && !u.port && !u.username && !u.password; }
  catch { return false; }
}
async function assetPath(root, value) {
  if (!appURL(value)) throw new Error('Invalid application origin');
  const u = new URL(value);
  let pathname = decodeURIComponent(u.pathname);
  if (!pathname.startsWith('/portal01/') || pathname.includes('\\') || pathname.includes('\0')) throw new Error('Invalid asset path');
  let relative = pathname.slice('/portal01/'.length);
  if (!relative || relative.endsWith('/')) relative += 'index.html';
  const resolvedRoot = await fs.realpath(root);
  const target = await fs.realpath(path.resolve(resolvedRoot, relative));
  const relation = path.relative(resolvedRoot, target);
  if (relation.startsWith('..') || path.isAbsolute(relation)) throw new Error('Asset outside application');
  if (!(await fs.stat(target)).isFile()) throw new Error('Asset is not a file');
  return target;
}
// E04: window.open policy. Only three flows are allowed inside the app:
// - the Insight data detail page (existing opener flow),
// - an empty same-origin window ('' or about:blank) that the app fills itself:
//   the shell "별도 창" button and Write Studio "새 탭" (named _blank or unnamed),
//   and the PM WBS dashboard window (named wbs_<project id>, filled with document.write).
// Plain http(s) links (e.g. link blocks) are handed to the OS browser; everything else is denied.
const INSIGHT_DETAIL = '/portal01/apps/insight/data-detail.html';
const BLANK_NAME = /^(?:|_blank|wbs_[A-Za-z0-9_-]{1,80})$/;
function windowOpenDecision({ url = '', frameName = '' } = {}) {
  if (url === '' || url === 'about:blank') return BLANK_NAME.test(frameName) ? 'blank' : 'deny';
  if (appURL(url)) return new URL(url).pathname === INSIGHT_DETAIL ? 'detail' : 'deny';
  try {
    const u = new URL(url);
    if ((u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password) return 'external';
  } catch {}
  return 'deny';
}
// E04: permission policy. The app origin may write to folders the person picked in the
// OS folder dialog (File System Access) and write plain text to the clipboard.
// Every other permission (camera, location, notifications, ...) stays denied.
const ALLOWED_PERMISSIONS = new Set(['fileSystem', 'clipboard-sanitized-write']);
function permissionAllowed(permission, requestingUrl) {
  return ALLOWED_PERMISSIONS.has(permission) && appURL(requestingUrl || '');
}
module.exports = { ORIGIN, appURL, assetPath, windowOpenDecision, permissionAllowed, INSIGHT_DETAIL };
