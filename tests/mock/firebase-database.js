// In-memory Realtime Database stand-in that enforces the same rules as the real one.
const OWNERS = ['lilialatona@gmail.com', 'latona@gmail.com'];
const readTree = () => JSON.parse(localStorage.getItem('mockdb') || '{}');
const saveTree = (t) => localStorage.setItem('mockdb', JSON.stringify(t));
const listeners = [];
const segs = (p) => p.split('/').filter(Boolean);
function getAt(t, p) { let n = t; for (const s of segs(p)) { if (n == null || typeof n !== 'object') return null; n = n[s]; } return n === undefined ? null : n; }
function setAt(t, p, v) {
  const ss = segs(p); let n = t;
  for (const s of ss.slice(0, -1)) { if (typeof n[s] !== 'object' || n[s] === null) n[s] = {}; n = n[s]; }
  const last = ss[ss.length - 1];
  if (v === null || v === undefined) delete n[last]; else n[last] = JSON.parse(JSON.stringify(v));
}
const me = () => window.__auth.user;
const email = () => (me()?.email || '').toLowerCase();
const isOwner = () => !!me() && OWNERS.includes(email());
const listed = (t) => !!me() && (getAt(t, `access/emails/${email().replaceAll('.', ',')}`) === true || getAt(t, `access/people/${email().replaceAll('.', ',')}/wishlist`) === true);
const oldRules = () => !!localStorage.getItem('mockOldRules');
function canRead(t, p) {
  const s = segs(p);
  if (s[0] === 'profile') return !oldRules() && (isOwner() || listed(t));
  if (s[0] === 'access') return isOwner();
  if (s[0] === 'items') return isOwner() || listed(t);
  return false;
}
function canWrite(t, p) {
  const s = segs(p);
  if (s[0] === 'profile') return !oldRules() && isOwner();
  if (s[0] === 'items' && s[2] === 'picks' && !isOwner()) return !oldRules() && listed(t) && s[3] === me().uid;
  if (s[0] === 'access') return isOwner();
  if (s[0] === 'items' && s.length >= 2) {
    if (isOwner()) return true;
    if (s[2] === 'claim') { const cur = getAt(t, `items/${s[1]}/claim`); return listed(t) && (!cur || cur.uid === me().uid); }
  }
  return false;
}
const denied = () => Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' });
function notify() { const t = readTree(); for (const l of listeners) if (canRead(t, l.path)) l.cb({ val: () => getAt(t, l.path) }); }
window.__writes = [];
function write(p, v) { const t = readTree(); if (!canWrite(t, p)) throw denied(); setAt(t, p, v); saveTree(t); window.__writes.push(p); setTimeout(notify, 0); }

export function getDatabase() { return {}; }
export function ref(db, path) { return { path }; }
export function push(r) { return { path: `${r.path}/k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }; }
export function serverTimestamp() { return Date.now(); }
export function onValue(r, cb, err) {
  const l = { path: r.path, cb };
  setTimeout(() => {
    const t = readTree();
    if (!canRead(t, r.path)) return err && err(denied());
    listeners.push(l); cb({ val: () => getAt(t, r.path) });
  }, 20);
  return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
}
export async function set(r, v) { write(r.path, v); }
export async function remove(r) { write(r.path, null); }
export async function update(r, v) { for (const [k, val] of Object.entries(v)) write(`${r.path}/${k}`, val); }
export async function runTransaction(r, fn) {
  const t = readTree(); const nv = fn(getAt(t, r.path));
  if (nv === undefined) return { committed: false };
  write(r.path, nv); return { committed: true };
}
