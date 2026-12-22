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
const SUPER = 'latona@gmail.com';   // Tim: can create any list
const key = () => email().replaceAll('.', ',');
// Lilia's list sits at the top of the database; every other list sits under lists/<id>/ with its own owners and people.
const scope = (t, p) => {
  const s = segs(p);
  if (s[0] === 'lists' && s[1]) {
    const base = `lists/${s[1]}/`;
    return { s: s.slice(2), base,
      owner: !!me() && (email() === SUPER || getAt(t, `${base}meta/owners/${key()}`) === true),
      listed: !!me() && getAt(t, `${base}access/emails/${key()}`) === true, nested: true };
  }
  return { s, base: '', owner: !!me() && OWNERS.includes(email()),
    listed: !!me() && (getAt(t, `access/emails/${key()}`) === true || getAt(t, `access/people/${key()}/wishlist`) === true), nested: false };
};
const oldRules = () => !!localStorage.getItem('mockOldRules');
function canRead(t, p) {
  const raw = segs(p);
  if (raw[0] === 'memberships') return !!me() && raw[1] === key();   // only your own entry
  const { s, owner, listed, nested } = scope(t, p);
  if (nested && s.length === 0) return owner || listed;   // reading the whole list at once is not allowed
  if (s[0] === 'meta') return owner || listed;
  if (s[0] === 'profile') return !oldRules() && (owner || listed);
  if (s[0] === 'access') return owner;
  if (s[0] === 'items') return owner || listed;
  return false;
}
function canWrite(t, p) {
  const raw = segs(p);
  if (raw[0] === 'memberships') return !!me() && raw.length >= 3 && (email() === SUPER || getAt(t, `lists/${raw[2]}/meta/owners/${key()}`) === true || (raw[2] === 'lilia' && email() === 'lilialatona@gmail.com'));
  const { s, owner, listed, nested } = scope(t, p);
  if (s[0] === 'meta') return nested && !!me() && email() === SUPER;   // only Tim creates or changes a list
  if (s[0] === 'profile') return !oldRules() && owner;
  if (s[0] === 'items' && s[2] === 'picks' && !owner) return !oldRules() && listed && s[3] === me().uid;
  if (s[0] === 'access') return owner;
  if (s[0] === 'items' && s.length >= 2) {
    if (owner) return true;
    if (s[2] === 'claim') { const cur = getAt(t, `${scope(t, p).base}items/${s[1]}/claim`); return listed && (!cur || cur.uid === me().uid); }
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
