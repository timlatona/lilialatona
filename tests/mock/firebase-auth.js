const subs = [];
const load = () => { try { return JSON.parse(localStorage.getItem('mockUser')); } catch (e) { return null; } };
let user = load();
window.__auth = { get user() { return user; } };
export function getAuth() { return {}; }
export class GoogleAuthProvider { setCustomParameters() {} }
export function onAuthStateChanged(a, cb) { subs.push(cb); setTimeout(() => cb(user), 10); return () => {}; }
export async function signInWithPopup() {
  user = JSON.parse(localStorage.getItem('mockNext')); localStorage.setItem('mockUser', JSON.stringify(user));
  subs.forEach((s) => s(user)); return { user };
}
export async function signInWithRedirect() { throw new Error('redirect'); }
export async function signOut() { user = null; localStorage.removeItem('mockUser'); subs.forEach((s) => s(null)); }
// Test hooks: a brief "signed out" blip, or a real signed-out state the page didn't ask for.
window.__authBlip = (ms = 600) => { const u = user; subs.forEach((s) => s(null)); setTimeout(() => subs.forEach((s) => s(u)), ms); };
window.__authLost = () => { user = null; localStorage.removeItem('mockUser'); subs.forEach((s) => s(null)); };
