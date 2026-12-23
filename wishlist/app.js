import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut }
  from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getDatabase, ref, onValue, push, set, update, remove, runTransaction, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js';

// Public web config. Access is controlled by the database rules, not by keeping this secret.
const app = initializeApp({
  apiKey: 'AIzaSyDb6TIqn7Z8h9vnzL5helNfAD6GfZ5TDDs',
  authDomain: 'buzr-71cd8.firebaseapp.com',
  databaseURL: 'https://buzr-71cd8-default-rtdb.firebaseio.com',
  projectId: 'buzr-71cd8',
  storageBucket: 'buzr-71cd8.firebasestorage.app',
  messagingSenderId: '977001661603',
  appId: '1:977001661603:web:1f33de82dac9f63516eb16',
});
const auth = getAuth(app);
const db = getDatabase(app);

// Must match the owner emails in the database rules.
// Bump with every change, and say what's new in a few words.
const VERSION = {
  number: '1.49',
  date: 'Dec 23',
  whatsNew: 'Tidier bottom of the page.',
};

// Everything that makes this list "Lilia's" lives here, so a list for someone else only needs a different
// LIST. (Later steps load it from the database; for now it is Lilia's.)
//   owners: may add and edit wishes.  organizers: see who is giving what (never the list's own person, so
//   gifts stay a surprise).  surpriseFor: the list's own person, who never sees claims.
const LIST = {
  id: 'lilia', name: 'Lilia', obj: 'her', poss: 'her', organizerLabel: 'Dad',
  owners: ['lilialatona@gmail.com', 'latona@gmail.com'],
  organizers: ['latona@gmail.com'],
  surpriseFor: 'lilialatona@gmail.com',
  birthday: { month: 9, day: 18 },   // month is 0-based: 9 = October
};
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// Which list is this page showing? Lilia's lives at the top of the database (so nothing of hers moves);
// every other list lives under lists/<id>/. After sign-in the page picks the list: a link's ?list=, else the
// last one chosen, else the person's own list, else the only one they are on. A switcher moves between lists.
const LILIA = JSON.parse(JSON.stringify(LIST));
const validListId = (v) => (/^[a-z0-9-]{2,30}$/.test(v || '') ? v : '');
const listParam = validListId((new URLSearchParams(location.search).get('list') || '').toLowerCase());
let LIST_ID = 'lilia', DBP = '';
function setList(id) {
  LIST_ID = id; DBP = id === 'lilia' ? '' : `lists/${id}/`;
  if (id === 'lilia') Object.assign(LIST, JSON.parse(JSON.stringify(LILIA)));
  LIST.id = id;
  for (const m of document.querySelectorAll('link[rel=manifest]')) m.hidden = !!DBP;
  if (!DBP) { OWNERS.splice(0, OWNERS.length, ...LIST.owners); ORGANIZER_EMAILS.splice(0, ORGANIZER_EMAILS.length, ...LIST.organizers); applyListText(); renderCountdowns(); renderFooter(); }
}
if (listParam) { store('wishlist.list', listParam); history.replaceState(null, '', '/wishlist/'); }   // a shared link: remember it, then tidy the address
const dbRef = (path) => ref(db, DBP + path);
const OWNERS = [...LIST.owners];
const ORGANIZER_EMAILS = [...LIST.organizers];

// Fill in the words on the page that name the list's person (the page ships with Lilia's as the default).
function applyListText() {
  const fill = (t) => t.replace(/\{name\}/g, LIST.name).replace(/\{obj\}/g, LIST.obj).replace(/\{poss\}/g, LIST.poss);
  document.title = `${LIST.name}'s Wish List`;
  const h1 = document.querySelector('h1'); if (h1) h1.firstChild.textContent = `${LIST.name}'s `;
  for (const e of document.querySelectorAll('[data-tpl]')) e.textContent = fill(e.dataset.tpl);
}
applyListText();
const OCCASIONS = { christmas: 'Christmas', birthday: 'Birthday' };
// <guesser>
// Guess which category an item belongs in from its name, notes, link labels and store.
// Returns a category key, or null when it can't tell. Only a guess: people always get to check it.
const _w = (...words) => new RegExp('\\b(?:' + words.join('|') + ')\\b', 'i');
const CAT_GUESS = {
  giftcards: {
    strong: _w('gift ?cards?', 'e-?gift', 'gift certificates?'),
    weak: null, hosts: [],
  },
  beauty: {
    strong: _w('skin ?care', 'serums?', 'moisturi[sz]ers?', 'cleansers?', 'toners?', 'sunscreen', 'lotions?', 'body (?:wash|scrub|butter|mist|spray|care)',
      'shower (?:gel|foam|care)', 'shampoo', 'conditioner', 'hair ?spray', 'hair (?:oil|mask|cream|care|dryer|straightener)', 'curl (?:cream|creme|crème|refresh\\w*|spray)',
      'cr[eè]me', 'mascara', 'eyeliner', 'eye ?shadow', 'blush', 'bronzer', 'concealer', 'foundation', 'lip(?: ?(?:gloss|balm|tint|stick|oil|liner|mask|products?))?',
      'gloss', 'perfumes?', 'parfum', 'eau de \\w+', 'fragrance', 'cologne', 'make-?up', 'nail polish', 'face (?:mask|wash)', 'hair ?brush', 'round brush', 'detangl\\w*', 'body mist'),
    weak: _w('skin', 'hair', 'scent', 'mist', 'balm', 'masks?', 'cream'),
    hosts: ['sephora', 'ulta', 'glossier', 'ouai', 'rhode', 'tarte', 'elfcosmetics', 'nyxcosmetics', 'iliabeauty', 'byoma', 'pacifica', 'sundae', 'saltair', 'moroccanoil',
      'amika', 'bumbleandbumble', 'dae', 'origins', 'treehut', 'summerfridays', 'diptyque', 'phlur', 'tangleteezer', 'drunkelephant', 'fentybeauty', 'charlottetilbury', 'rarebeauty', 'kosas', 'laneige'],
  },
  clothes: {
    strong: _w('tanks?(?: tops?)?', 'crop tops?', 'tees?', 't-?shirts?', 'shirts?', 'hoodies?', 'sweatshirts?', 'sweaters?', 'cardigans?', 'jackets?', 'coats?', 'jeans', 'pants',
      'leggings', 'shorts', 'skirts?', 'dress(?:es)?', 'cami(?:s|soles?)?', 'bralettes?', 'pajamas?', 'pjs?', 'sweatpants', 'joggers', 'socks?', 'sneakers?', 'shoes?', 'boots?', 'slippers?',
      'sandals?', 'spezials?', 'nike pros?', 'swimsuits?', 'bikinis?'),
    weak: _w('oversized', 'size', 'cotton', 'fleece'),
    hosts: ['hollister', 'aerie', 'pacsun', 'brandymelville', 'americaneagle', 'ae', 'johngalt', 'tillys', 'garageclothing', 'lululemon', 'adidas', 'nike', 'ugg', 'uniqlo', 'zara', 'abercrombie', 'freepeople'],
  },
  room: {
    strong: _w('candles?', 'pillows?', 'pillow ?cases?', 'blankets?', 'throws?', 'rugs?', 'posters?', 'wall (?:decor|art|hangings?)', 'decor', 'decorations?', 'frames?', 'lamps?',
      'string lights?', 'fairy lights?', 'tapestr(?:y|ies)', 'trinket', 'dish(?:es)?', 'trays?', 'vases?', 'bedding', 'duvet', 'comforters?', 'curtains?', 'mirrors?', 'plants?',
      'shelf|shelves', 'bunting', 'garland', 'bed ?room', 'dorm', 'for her room', 'room'),
    weak: _w('cozy', 'wall', 'home'),
    hosts: ['potterybarn', 'anthropologie', 'ikea', 'westelm', 'crateandbarrel', 'wayfair'],
  },
  accessories: {
    strong: _w('necklaces?', 'bracelets?', 'earrings?', 'anklets?', 'jewel(?:ry|lery)', 'pendants?', 'charms?', 'watch(?:es)?', 'sunglasses', 'purses?', 'handbags?', 'bags?', 'totes?',
      'backpacks?', 'wallets?', 'cosmetic bags?', 'make-?up bags?', 'phone cases?', 'keychains?', 'scrunchies?', 'headbands?', 'hair clips?', 'claw clips?', 'barrettes?', 'belts?', 'beanies?', 'scarf|scarves'),
    weak: _w('gold', 'silver', 'leather'),
    hosts: ['kendrascott', 'pandora', 'mejuri', 'coach', 'katespade', 'claires'],
  },
  journaling: {
    strong: _w('journals?', 'journaling', 'notebooks?', 'planners?', 'diary|diaries', 'stickers?', 'sticker books?', 'washi', 'markers?', 'pens?', 'highlighters?', 'brush ?tips?',
      'watercolou?rs?', 'sketch(?:book|es)?', 'paint(?:s|ing)?', 'colou?red pencils?', 'art supplies', 'crafts?', 'scrapbook(?:ing)?', 'stationery', 'notepads?', 'sticky notes',
      'emily lex', 'natasha ahmed', 'ransom note'),
    weak: _w('art', 'dotted', 'paper'),
    hosts: ['michaels', 'papersource', 'leuchtturm1917', 'moleskine'],
  },
};
function guessCategory(it) {
  const title = String(it.title || '');
  const rest = [it.notes, it.urlLabel, ...Object.values(it.links || {}).map((l) => l && l.label)].filter(Boolean).join(' ');
  const hosts = [it.url, ...Object.values(it.links || {}).map((l) => l && l.url)].filter(Boolean).map((u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } });
  const scores = {};
  for (const [key, r] of Object.entries(CAT_GUESS)) {
    let n = 0;
    if (r.strong) { if (r.strong.test(title)) n += 6; if (r.strong.test(rest)) n += 3; }
    if (r.weak) { if (r.weak.test(title)) n += 2; if (r.weak.test(rest)) n += 1; }
    if (r.hosts.some((h) => hosts.some((x) => x === h + '.com' || x.split('.').includes(h) || x.startsWith(h + '.')))) n += 2;
    scores[key] = n;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [best, second] = [ranked[0], ranked[1]];
  return best[1] >= 3 && best[1] - second[1] >= 1 ? best[0] : null;
}
// </guesser>

// Built-in categories, in the order they show. "Misc" is always last. Anyone who edits the list
// can add more (saved under profile/categories, so no database rule changes are needed).
const DEFAULT_CATS = [
  { key: 'room', label: 'Room decor', short: 'Room' },
  { key: 'beauty', label: 'Beauty' },
  { key: 'clothes', label: 'Clothes' },
  { key: 'giftcards', label: 'Gift cards' },
  { key: 'accessories', label: 'Accessories' },
  { key: 'journaling', label: 'Journaling & art', short: 'Journaling' },
];
const MAX_CATS = 15;
const catOf = (it) => it.category || 'misc';   // older items have no category: they live in Misc
const titleize = (k) => String(k).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const slugify = (label) => label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);

const $ = (id) => document.getElementById(id);
const views = ['loading', 'signedOut', 'denied', 'list'];
let currentView = 'loading';
function show(view) {
  if (view !== currentView) snaplog(`view ${currentView} → ${view} (y=${Math.round(scrollY)})`);
  currentView = view;
  for (const v of views) $(v).hidden = v !== view;
}

// ---------- "Snapback" diagnostics ----------
// Snapback = scrolling down the list on iPhone and the page snapping back to the top.
// This keeps a short log for the current tab. Open the page with #debug on the end of
// the address to see it.
const SNAPLOG = 'wishlist.snaplog';
function snaplog(msg) {
  try {
    const a = JSON.parse(sessionStorage.getItem(SNAPLOG) || '[]');
    a.push(new Date().toTimeString().slice(0, 8) + ' ' + msg);
    sessionStorage.setItem(SNAPLOG, JSON.stringify(a.slice(-80)));
  } catch (e) {}
  if (location.hash === '#debug') showSnaplog();
}
function showSnaplog() {
  let box = document.getElementById('snaplog');
  if (!box) {
    box = el('pre', { id: 'snaplog' });
    box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99;max-height:40vh;overflow:auto;margin:0;padding:8px;'
      + 'font:11px/1.35 ui-monospace,Menlo,monospace;background:rgba(0,0,0,.85);color:#9f9;border-radius:8px;white-space:pre-wrap;';
    document.body.append(box);
  }
  try { box.textContent = JSON.parse(sessionStorage.getItem(SNAPLOG) || '[]').join('\n'); } catch (e) {}
  box.scrollTop = box.scrollHeight;
}
const nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
snaplog(`page load (${nav ? nav.type : 'unknown'})`);

// How long each stage of loading took on this device, shown at the bottom of the #debug log.
const marks = {};
function tmark(name) {
  if (marks[name] !== undefined) return;
  marks[name] = Math.round(performance.now());
  snaplog(`⏱ ${name}: ${(marks[name] / 1000).toFixed(2)}s`);
}
try {
  new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') tmark('first paint'); }).observe({ type: 'paint', buffered: true });
} catch (e) {}
document.addEventListener('DOMContentLoaded', () => tmark('page parsed'));
tmark('Firebase files loaded');
function afterListShown() {
  tmark('list shown');
  setTimeout(() => {
    const imgs = [...document.querySelectorAll('#items img')].filter((i) => { const r = i.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
    Promise.all(imgs.map((i) => (i.complete ? 0 : new Promise((ok) => { i.addEventListener('load', ok); i.addEventListener('error', ok); }))))
      .then(() => tmark('first photos loaded'));
  }, 50);
  setTimeout(() => {   // anything unusually slow, so we can see who to blame
    try {
      for (const x of performance.getEntriesByType('resource').filter((r) => r.duration > 400).sort((a, b) => b.duration - a.duration).slice(0, 4)) {
        const u = new URL(x.name); snaplog(`🐢 ${u.host}${u.pathname.slice(0, 30)} took ${(x.duration / 1000).toFixed(2)}s`);
      }
    } catch (e) {}
  }, 6000);
}
addEventListener('pageshow', (e) => { if (e.persisted) snaplog('pageshow from back/forward cache'); });
addEventListener('pagehide', () => snaplog(`pagehide (y=${Math.round(scrollY)})`));
document.addEventListener('visibilitychange', () => snaplog(`tab ${document.visibilityState}`));
addEventListener('error', (e) => snaplog('error: ' + e.message));
addEventListener('unhandledrejection', (e) => snaplog('rejection: ' + (e.reason && (e.reason.code || e.reason.message))));

// Remember the scroll position so an unexpected reload can put people back where they were.
const SCROLLKEY = 'wishlist.scroll';
let lastY = 0, scrollSaveT = 0;
addEventListener('scroll', () => {
  const y = Math.round(scrollY);
  if (lastY > 600 && y < 40) snaplog(`jump to top from y=${lastY}`);
  lastY = y;
  const now = Date.now();
  if (now - scrollSaveT > 400 && currentView === 'list') {
    scrollSaveT = now;
    try { sessionStorage.setItem(SCROLLKEY, JSON.stringify({ y, t: now })); } catch (e) {}
  }
}, { passive: true });
let restoredScroll = false;
function restoreScrollOnce() {
  if (restoredScroll) return;
  restoredScroll = true;
  try {
    const s = JSON.parse(sessionStorage.getItem(SCROLLKEY) || 'null');
    if (s && Date.now() - s.t < 120000 && s.y > 200) {
      requestAnimationFrame(() => { scrollTo(0, s.y); snaplog(`restored scroll to y=${s.y}`); });
    }
  } catch (e) {}
}
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (location.hash === '#debug') showSnaplog();
addEventListener('hashchange', () => { if (location.hash === '#debug') showSnaplog(); else document.getElementById('snaplog')?.remove(); });
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function store(key, value) {
  try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch (e) { return null; }
}

let me = null;            // { uid, email, name, owner, surprise }
let items = {};
let filter = store('wishlist.filter') || 'all';
const filterVals = { level: store('wishlist.level') || 'all', store: store('wishlist.store') || 'all' };   // 'all' or a choice
let profile = null;       // { text, imported: { deck2026: true } }

// "New" and "Updated" tags: anything added or changed since this person last had the
// list open on this device. The cut-off is fixed when the tab opens, so tags survive
// reloads and live updates. First visit on a device: the last few days count as new.
const NEW_FALLBACK_DAYS = 3;
let showNewOnly = false;
const since = (() => {
  let s = null, last = null;
  try { s = sessionStorage.getItem('wishlist.since'); } catch (e) {}
  try { last = Number(localStorage.getItem('wishlist.lastVisit')) || null; } catch (e) {}
  if (s === null) {
    s = last || Date.now() - NEW_FALLBACK_DAYS * 864e5;
    try { sessionStorage.setItem('wishlist.since', String(s)); } catch (e) {}
  }
  const touch = () => { try { localStorage.setItem('wishlist.lastVisit', String(Date.now())); } catch (e) {} };
  touch(); setInterval(touch, 60 * 1000);
  return Number(s);
})();
let profileDenied = false; // true until the updated database rules are published
let unsubs = [];

// On phones, don't pop the keyboard the moment a popup opens: it covers the popup.
// People tap the field when they're ready. On computers, jump straight into the field.
const touch = matchMedia('(pointer: coarse)').matches;
function focusOnDesktop(input) { if (!touch) input.focus(); }

// iPhones don't shrink the page when the keyboard opens, so bottom-anchored popups end up
// behind it. Track the keyboard's height and lift popups by that much.
if (window.visualViewport) {
  const vv = window.visualViewport;
  const lift = () => {
    const kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty('--kb', kb + 'px');
  };
  vv.addEventListener('resize', lift);
  vv.addEventListener('scroll', lift);
  lift();
}

// ---------- version + what's new ----------
function renderFooter() {
  const foot = document.getElementById('siteFoot');
  const how = document.createElement('a');
  how.href = '/wishlist/how-it-works/'; how.target = '_blank'; how.rel = 'noopener'; how.textContent = 'How it works';
  foot.replaceChildren(`${LIST.name}'s wish list · v${VERSION.number} · updated ${VERSION.date} · `, how);
}
renderFooter();
(function whatsNew() {
  let seen = null;
  try { seen = localStorage.getItem('wishlist.version'); } catch (e) {}
  const remember = () => { try { localStorage.setItem('wishlist.version', VERSION.number); } catch (e) {} };
  if (!seen) return remember();          // first visit: nothing to announce
  if (seen === VERSION.number) return;
  document.getElementById('whatsNewTitle').textContent = `Updated to v${VERSION.number}:`;
  document.getElementById('whatsNewText').textContent = VERSION.whatsNew;
  const box = document.getElementById('whatsNew');
  box.hidden = false;
  document.getElementById('whatsNewOk').addEventListener('click', () => { box.hidden = true; remember(); });
})();

// Pause the snow once the header scrolls away.
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => document.querySelector('.hero').classList.toggle('offscreen', !e.isIntersecting))
    .observe(document.querySelector('.hero'));
}

// ---------- themes ----------
// A list's look is saved at profile/theme (no theme = the original look). The variables live in themes.css.
const LOOKS = [['starlight', 'Starlight', 'Soft and starry'], ['harbor', 'Harbor', 'Clean and simple'], ['hearth', 'Hearth', 'Warm and classic'], ['arcade', 'Arcade', 'Bold and bright']];
// Header art for each theme (the only thing that differs besides the variables in themes.css).
const THEME_ART = {"starlight": ["viewBox=\"0 0 390 200\" preserveAspectRatio=\"xMaxYMid slice\" fill=\"#FFF6EC\" fill-opacity=\"0.85\"", "<circle cx=\"24\" cy=\"18\" r=\"1.2\"/><circle cx=\"70\" cy=\"10\" r=\"1\"/><circle cx=\"118\" cy=\"22\" r=\"1.4\"/><circle cx=\"170\" cy=\"12\" r=\"1\"/><circle cx=\"214\" cy=\"26\" r=\"1.6\"/><circle cx=\"262\" cy=\"14\" r=\"1.1\"/><circle cx=\"330\" cy=\"30\" r=\"1.6\"/><circle cx=\"340\" cy=\"18\" r=\"1.3\"/><circle cx=\"372\" cy=\"52\" r=\"1.6\"/><circle cx=\"318\" cy=\"82\" r=\"1.2\"/><circle cx=\"356\" cy=\"104\" r=\"2\"/><circle cx=\"296\" cy=\"118\" r=\"1.2\"/><circle cx=\"330\" cy=\"146\" r=\"1.5\"/><circle cx=\"376\" cy=\"138\" r=\"1.2\"/><circle cx=\"304\" cy=\"176\" r=\"1.8\"/><circle cx=\"352\" cy=\"184\" r=\"1.2\"/><circle cx=\"262\" cy=\"190\" r=\"1.2\"/><circle cx=\"208\" cy=\"186\" r=\"1\"/><circle cx=\"150\" cy=\"192\" r=\"1.3\"/><circle cx=\"90\" cy=\"188\" r=\"1\"/><circle cx=\"36\" cy=\"192\" r=\"1.3\"/><circle cx=\"284\" cy=\"66\" r=\"1\"/><path d=\"M354 40l2.500 8.500 8.500 2.500-8.500 2.500-2.500 8.500-2.500-8.500-8.500-2.500 8.500-2.500zM312 134l1.800 6 6 1.800-6 1.800-1.800 6-1.800-6-6-1.800 6-1.800z\"/>"], "harbor": ["viewBox=\"0 0 390 200\" preserveAspectRatio=\"xMaxYMid slice\" fill=\"none\" stroke=\"#7FA3B5\" stroke-opacity=\"0.38\" stroke-width=\"1.5\"", "<g transform=\"translate(36 16)\"><path d=\"M322 96c4-20 26-30 42-20s16 34 2 44-48-2-44-24z\"/><path d=\"M304 98c2-32 38-50 64-36s26 54 4 70-70 2-68-34z\"/><path d=\"M285 100c0-46 52-70 88-52s38 76 6 98-94 6-94-46z\"/><path d=\"M264 102c-2-60 66-92 114-68s50 98 8 126-120 10-122-58z\"/></g>"], "hearth": ["viewBox=\"0 0 390 200\" preserveAspectRatio=\"xMaxYMid slice\"", "<defs><linearGradient id=\"plaidfade-hearth\"><stop offset=\"0.62\" style=\"stop-color:var(--art-1)\" stop-opacity=\"0.78\"/><stop offset=\"0.88\" style=\"stop-color:var(--art-1)\" stop-opacity=\"0\"/></linearGradient></defs><rect x=\"-6\" y=\"0\" width=\"30\" height=\"200\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"46\" y=\"0\" width=\"2\" height=\"200\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"52\" y=\"0\" width=\"5\" height=\"200\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"72\" y=\"0\" width=\"30\" height=\"200\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"124\" y=\"0\" width=\"2\" height=\"200\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"130\" y=\"0\" width=\"5\" height=\"200\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"150\" y=\"0\" width=\"30\" height=\"200\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"202\" y=\"0\" width=\"2\" height=\"200\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"208\" y=\"0\" width=\"5\" height=\"200\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"228\" y=\"0\" width=\"30\" height=\"200\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"280\" y=\"0\" width=\"2\" height=\"200\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"286\" y=\"0\" width=\"5\" height=\"200\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"306\" y=\"0\" width=\"30\" height=\"200\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"358\" y=\"0\" width=\"2\" height=\"200\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"364\" y=\"0\" width=\"5\" height=\"200\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"384\" y=\"0\" width=\"30\" height=\"200\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"436\" y=\"0\" width=\"2\" height=\"200\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"442\" y=\"0\" width=\"5\" height=\"200\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"0\" y=\"-14\" width=\"390\" height=\"30\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"0\" y=\"38\" width=\"390\" height=\"2\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"0\" y=\"44\" width=\"390\" height=\"5\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"0\" y=\"64\" width=\"390\" height=\"30\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"0\" y=\"116\" width=\"390\" height=\"2\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"0\" y=\"122\" width=\"390\" height=\"5\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect x=\"0\" y=\"142\" width=\"390\" height=\"30\" fill=\"#0B2418\" fill-opacity=\"0.42\"/><rect x=\"0\" y=\"194\" width=\"390\" height=\"2\" fill=\"#E3B65B\" fill-opacity=\"0.42\"/><rect x=\"0\" y=\"200\" width=\"390\" height=\"5\" fill=\"#A63D29\" fill-opacity=\"0.5\"/><rect width=\"390\" height=\"200\" fill=\"url(#plaidfade-hearth)\"/>"], "arcade": ["viewBox=\"0 0 390 200\" preserveAspectRatio=\"xMaxYMid slice\"", "<circle cx=\"356\" cy=\"30\" r=\"34\" style=\"fill:var(--art-1)\"/><path d=\"M390 82v64a64 64 0 0 1-64-64z\" style=\"fill:var(--art-2)\"/><path d=\"M322 200l32-46 32 46z\" style=\"fill:var(--art-3)\"/>"]};
const validTheme = (t) => (LOOKS.some(([k]) => k === t) ? t : '');
const themed = () => !!document.documentElement.dataset.theme;
const headerArt = (t) => (t ? `<svg class="heroart" aria-hidden="true" ${THEME_ART[t][0]}>${THEME_ART[t][1]}</svg>` : '');
const FONTS = { starlight: 'family=Fraunces:opsz,wght@9..144,700&family=DM+Sans:wght@400..800', harbor: 'family=Hanken+Grotesk:wght@400..800',
  hearth: 'family=Bitter:wght@700&family=Source+Sans+3:wght@400..800', arcade: 'family=Lilita+One&family=Rubik:wght@400..800' };
function loadFont(t) {
  if (!FONTS[t] || document.getElementById('font-' + t)) return;
  const l = Object.assign(document.createElement('link'), { id: 'font-' + t, rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${FONTS[t]}&display=swap` });
  document.head.append(l);
}
function paintBar() {   // the phone's status bar colour follows the header
  const bar = themed() ? getComputedStyle(document.documentElement).getPropertyValue('--bar').trim() : '';
  document.querySelector('meta[name=theme-color]').content = bar || '#0f1f45';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintBar);
function paintTheme(name) {
  const t = validTheme(name), was = document.documentElement.dataset.theme || '';
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const hero = document.querySelector('.hero');
  hero.querySelector('.heroart')?.remove();
  if (t) { hero.insertAdjacentHTML('afterbegin', headerArt(t)); loadFont(t); }
  paintBar();
  return t !== was;
}

paintTheme(document.documentElement.dataset.theme || '');

// The tab and Home Screen icons ship as Lilia's "L". Other lists draw their own initial, in their look's colour.
function paintIcon() {
  if (!DBP) return;   // switching lists reloads the page, so Lilia's icons never need restoring
  const css = getComputedStyle(document.documentElement);
  const c = Object.assign(document.createElement('canvas'), { width: 180, height: 180 }), g = c.getContext('2d');
  g.fillStyle = (themed() && css.getPropertyValue('--accent').trim()) || '#1a3570';
  g.fillRect(0, 0, 180, 180);
  g.fillStyle = (themed() && css.getPropertyValue('--on-accent').trim()) || '#ffffff';
  g.font = '700 112px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText((LIST.name || '?').trim().charAt(0).toUpperCase(), 90, 98);
  const href = c.toDataURL('image/png');
  for (const l of document.querySelectorAll('link[rel=icon], link[rel=apple-touch-icon]')) { l.removeAttribute('sizes'); l.href = href; }
}

// ---------- countdowns ----------
// Both pills show together, the one coming up soonest first: Lilia's birthday (Oct 18) all year
// round, and Christmas once it's within 75 days. Change the numbers to show either earlier or later.
const COUNTDOWN_DAYS = { birthday: 366, christmas: 75 };
function renderCountdowns() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const until = (month, day) => {
    let t = new Date(now.getFullYear(), month, day);
    if (today > t) t = new Date(now.getFullYear() + 1, month, day);
    return Math.round((t - today) / 864e5);
  };
  const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;
  const events = [
    { key: 'birthday', days: until(LIST.birthday.month, LIST.birthday.day), text: (n) => (n === 0 ? `🎂 Happy birthday, ${LIST.name}!` : `🎂 ${plural(n)} until ${LIST.name}’s birthday`) },
    { key: 'christmas', days: until(11, 25), text: (n) => (n === 0 ? '🎄 Merry Christmas!' : `🎄 ${plural(n)} until Christmas`) },
  ].filter((e) => e.days <= COUNTDOWN_DAYS[e.key]).sort((x, y) => x.days - y.days);   // soonest first
  // Themed lists drop the emoji and put the number in bold.
  const words = (t) => {
    if (!themed()) return [t];
    const [, before, num, after] = t.replace(/^\S+ /, '').match(/^(.*?)(\d+ days?)?(.*)$/);
    return num ? [before, el('strong', { textContent: num }), after] : [before + after];
  };
  $('countdowns').replaceChildren(...events.map((e) => el('span', { className: 'countdown' }, el('span', {}, ...words(e.text(e.days))))));
}
renderCountdowns();

// ---------- auth ----------

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

$('signIn').addEventListener('click', async () => {
  $('signInErr').textContent = '';
  const t0 = Date.now();
  const secs = () => Math.round((Date.now() - t0) / 1000);
  try {
    await signInWithPopup(auth, provider);
    snaplog(`sign-in ok after ${secs()}s`);
  } catch (e) {
    snaplog(`sign-in failed after ${secs()}s: ${e.code || e.message}`);
    // No redirect fallback on purpose: redirect sign-in breaks on phones because the
    // sign-in helper lives on a different domain (firebaseapp.com) than this page.
    if (e.code === 'auth/cancelled-popup-request') return;
    if (e.code === 'auth/popup-closed-by-user') {
      // A quick close is someone changing their mind. A slow one usually means the browser
      // stopped the Google window from handing the sign-in back to this page.
      if (secs() < 8) return;
      $('signInErr').textContent = "The Google window closed before sign-in finished. If you did finish signing in, your browser is likely blocking it: try Chrome, or in Safari turn off Settings → Privacy → Prevent cross-site tracking, then try again.";
      return;
    }
    const blocked = e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-environment';
    $('signInErr').textContent = blocked
      ? "Your browser blocked the Google sign-in window. Allow pop-ups for this site, or open this page in Safari or Chrome, then try again."
      : e.code === 'auth/unauthorized-domain'
      ? `Sign-in isn't switched on for ${location.hostname} yet. Add it in Firebase under Authentication → Settings → Authorized domains.`
      : `Sign-in didn't work (${e.code || e.message}). Try again?`;
  }
});
let signingOut = false;
let signOutGrace = null;
$('signOut').addEventListener('click', () => { signingOut = true; signOut(auth); });

onAuthStateChanged(auth, (user) => {
  tmark('sign-in state known');
  snaplog(`auth: ${user ? 'signed in' : 'signed out'}${signingOut ? ' (sign-out tapped)' : ''}`);
  // Firebase can re-announce the same signed-in user (e.g. after a token refresh or when the
  // tab wakes up). Re-subscribing would flash the loading view and throw the page back to the top.
  if (user && me && user.uid === me.uid) {
    if (signOutGrace) { clearTimeout(signOutGrace); signOutGrace = null; snaplog('auth blip ignored'); }
    return;
  }
  // It can also briefly report "signed out" and then "signed in" again. Unless someone tapped
  // Sign out, wait a moment before believing it, so the list doesn't get torn down for a blip.
  if (!user && me && !signingOut) {
    if (!signOutGrace) signOutGrace = setTimeout(() => { signOutGrace = null; applyAuth(null); }, 3000);
    return;
  }
  clearTimeout(signOutGrace); signOutGrace = null;
  signingOut = false;
  applyAuth(user);
});

function applyAuth(user) {
  unsubs.forEach((u) => u()); unsubs = [];
  items = {};
  profile = null;
  if (!user) {
    memberships = {};
    canSeeLilia = false;
    me = null;
    $('who').hidden = true;
    $('addBtn').hidden = true;
    const pending = listParam || validListId(store('wishlist.list') || '');   // which list they're headed for
    $('subtitle').textContent = pending && pending !== 'lilia' ? 'Sign in to see this list.' : "Things she's hoping for, all in one place.";
    return show('signedOut');
  }
  const email = (user.email || '').toLowerCase();
  show('loading');
  // Which lists is this person on? Their own entry in memberships/ says so. People who aren't listed there
  // yet (Lilia's family, before a sync) just land on Lilia's list, as always.
  let chosen = false;
  unsubs.push(onValue(ref(db, `memberships/${toKey(email)}`), (snap) => {
    memberships = snap.val() || {};
    if (chosen) return renderListSwitch();
    chosen = true;
    startList(user, email);
  }, () => { memberships = {}; if (!chosen) { chosen = true; startList(user, email); } }));
}

let memberships = {};
const toKey = (email) => email.replaceAll('.', ',');
const mineOf = () => Object.keys(memberships).find((id) => memberships[id] && memberships[id].mine);
function startList(user, email) {
  const ids = Object.keys(memberships).sort();
  const stored = validListId(store('wishlist.list') || '');
  const id = (listParam && listParam)                                  // a shared link wins
    || (stored && (stored === 'lilia' || memberships[stored] || !ids.length) ? stored : '')   // then the one they used last (Lilia's needs no membership record)
    || mineOf()                                                          // then their own list
    || (ids.length === 1 ? ids[0] : '')                                  // then the only one they're on
    || ids[0] || 'lilia';
  setList(id);
  paintTheme(store('wishlist.theme.' + id) || '');
  renderCountdowns();
  if (!DBP) { beginList(user, email); renderListSwitch(); return; }
  // Someone else's list: its settings (name, owners, birthday...) come from the database first.
  let started = false;
  unsubs.push(onValue(ref(db, `${DBP}meta`), (snap) => {
    const m = snap.val();
    if (!m) { $('deniedEmail').textContent = email; return show('denied'); }
    applyMeta(m);
    if (started) return;
    started = true;
    beginList(user, email);
    renderListSwitch();
    // Her family are managed on the home page, which doesn't record memberships, so just ask: can they read it?
    readOnce('profile/reveal').then(() => { if (me && me.email === email) { canSeeLilia = true; renderListSwitch(); } }, () => {});
  }, () => { $('deniedEmail').textContent = email; show('denied'); }));
}

// ---------- pick a look ----------
const lookDlg = $('lookDlg');
let lookDone = null, lookPick = '';
function choose(key) {
  lookPick = key; lookDlg.dataset.look = key; loadFont(key);
  for (const b of $('lookGrid').children) b.setAttribute('aria-pressed', String(b.dataset.key === key));
}
function openLook({ title, sub, ok, cancel, current, original, done }) {
  $('lookTitle').textContent = title; $('lookSub').textContent = sub; $('lookOk').textContent = ok; $('lookCancel').textContent = cancel;
  const options = original ? [...LOOKS, ['original', 'Original', 'How it looks today']] : LOOKS;
  $('lookGrid').replaceChildren(...options.map(([key, name, blurb]) => {
    loadFont(key);
    const prev = el('span', { className: 'lookprev', ariaHidden: 'true' });
    prev.dataset.look = key;
    prev.innerHTML = `<span class="lp-head">${headerArt(validTheme(key)).replace(/plaidfade-hearth/g, 'plaidfade-prev')}<span>Aa</span></span><span class="lp-body"><span class="lp-chips"><i></i><i></i><i></i></span><span class="lp-card"><i></i><u></u></span></span>`;
    const b = el('button', { className: 'lookopt', type: 'button' }, prev, el('b', { textContent: name }), el('small', { textContent: blurb }));
    b.dataset.key = key;
    b.addEventListener('click', () => choose(key));
    return b;
  }));
  lookDone = done;
  choose(current);
  lookDlg.showModal();
}
$('lookCancel').addEventListener('click', () => lookDlg.close());
$('lookForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('lookOk').disabled = true;
  try { await lookDone(lookPick); lookDlg.close(); }
  catch (err) { alert(`That didn't save (${err.code || err.message}).`); }
  finally { $('lookOk').disabled = false; }
});
$('lookBtn').addEventListener('click', () => openLook({
  title: 'Change look', sub: 'Everyone who opens this list will see it.', ok: 'Save', cancel: 'Cancel', original: true,
  current: validTheme(profile && profile.theme) || 'original',
  done: (key) => (key === 'original' ? remove(dbRef('profile/theme')) : set(dbRef('profile/theme'), key)),
}));

// ---------- creating lists (only Tim; the database rules enforce it) ----------
const SUPER = 'latona@gmail.com';
const RESERVED = ['lilia', 'wishlist', 'trivia', 'favicon', 'img', 'firebase', 'tests'];
const PRONOUNS = { he: ['him', 'his'], she: ['her', 'her'], they: ['them', 'their'] };
let canSeeLilia = false;
const readOnce = (path) => new Promise((res, rej) => {
  let un = null;
  un = onValue(ref(db, path), (snap) => { setTimeout(() => un && un(), 0); res(snap.val()); }, rej);
});
const emailList = (t) => [...new Set(t.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
$('newList').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!me || me.email !== SUPER) return;
  const f = e.target.elements;
  const id = f.lid.value.trim().toLowerCase(), name = f.lname.value.trim(), surprise = f.lsurprise.value.trim().toLowerCase();
  const organizers = emailList(f.lorganizers.value);
  const bad = !validListId(id) || RESERVED.includes(id) ? 'The short name needs 2 to 30 letters, numbers or dashes, and can’t be “' + id + '”.'
    : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(surprise) ? 'Add the Google email of the person the list is for.'
    : organizers.includes(surprise) ? 'The organizer can’t be the person the list is for, or there’s no surprise.' : '';
  if (bad) return alert(bad);
  const owners = [...new Set([SUPER, surprise, ...organizers, ...emailList(f.lowners.value)])];
  const [obj, poss] = PRONOUNS[f.lpronoun.value];
  const keyed = (list) => Object.fromEntries(list.map((m) => [toKey(m), true]));
  const form = e.target;
  const create = async (theme) => {
  try {
    if (await readOnce(`lists/${id}/meta`)) return alert(`There is already a list called “${id}”.`);
    await set(ref(db, `lists/${id}/meta`), { name, obj, poss, organizerLabel: f.llabel.value.trim() || 'the organizer', surpriseFor: surprise,
      owners: keyed(owners), organizers: keyed(organizers), birthday: { month: Number(f.lmonth.value), day: Number(f.lday.value) } });
    for (const m of owners) await set(ref(db, `memberships/${toKey(m)}/${id}`), { name, role: 'owner', mine: m === surprise });
    await set(ref(db, `lists/${id}/profile/theme`), theme);
    form.reset();
    $('newListDlg').close();
    toast(`${name}’s list is ready`);
  } catch (err) { alert(`That didn't save (${err.code || err.message}). Are the new database rules published?`); }
  };
  openLook({ title: 'Pick a look', sub: 'Choose how the new list will look.', ok: 'Create list', cancel: 'Back', current: 'harbor', done: create });
});
$('newListBtn').addEventListener('click', () => $('newListDlg').showModal());
$('newListClose').addEventListener('click', () => $('newListDlg').close());
// Lilia's family were added on the home page, which doesn't write memberships/. This fills them in.
$('syncLilia').addEventListener('click', async () => {
  if (!me || me.email !== SUPER) return;
  try {
    const [people, legacy] = await Promise.all([readOnce('access/people'), readOnce('access/emails')]);
    const keys = new Set([...LILIA.owners.map(toKey), ...Object.keys(people || {}).filter((k) => people[k] && people[k].wishlist),
      ...Object.keys(legacy || {}).filter((k) => legacy[k])]);
    for (const k of keys) await set(ref(db, `memberships/${k}/lilia`), { name: LILIA.name, role: LILIA.owners.includes(fromKey(k)) ? 'owner' : 'member', mine: fromKey(k) === LILIA.surpriseFor });
    $('newListDlg').close();
    toast(`Lilia’s list is now in ${keys.size} people’s menus`);
  } catch (err) { alert(`That didn't save (${err.code || err.message}). Are the new database rules published?`); }
});

// The switcher: one pill with the person's lists, own list first. Hidden when there is only one list.
function renderListSwitch() {
  const opts = new Map(Object.entries(memberships).map(([id, m]) => [id, m]));
  if (!opts.has(LIST_ID)) opts.set(LIST_ID, { name: LIST.name, role: 'member' });
  // Anyone who can open Lilia's list gets it in the menu, however and whenever they were added.
  if (me && (canSeeLilia || LILIA.owners.includes(me.email)) && !opts.has('lilia')) opts.set('lilia', { name: LILIA.name, role: 'owner', mine: me.email === LILIA.surpriseFor });
  const label = (id, m) => (m.mine ? `My list (${m.name || id})` : `${m.name || id}'s list`);
  const sorted = [...opts].sort(([, a], [, b]) => (!!b.mine - !!a.mine) || (a.name || '').localeCompare(b.name || ''));
  const row = $('listSwitchRow'), sel = $('listSwitch');
  row.hidden = sorted.length < 2;
  sel.replaceChildren(...sorted.map(([id, m]) => new Option(label(id, m), id)));
  sel.value = LIST_ID;
  row.querySelectorAll('.ls-av, .ls-name, .ls-go').forEach((n) => n.remove());
  if (themed()) {
    const mine = opts.get(LIST_ID), name = mine.name || LIST.name;
    row.prepend(el('span', { className: 'ls-av', ariaHidden: 'true', textContent: name.charAt(0).toUpperCase() }),
      el('span', { className: 'ls-name', ariaHidden: 'true', textContent: label(LIST_ID, mine) }), el('span', { className: 'ls-go', ariaHidden: 'true', textContent: 'Switch list ▾' }));
    $('list').prepend(row);
  } else document.querySelector('.hero-inner').append(row);
}
// Re-draw what differs between the original look and a themed one.
function applyTheme(name) {
  const changed = paintTheme(name);
  store('wishlist.theme.' + LIST_ID, validTheme(name));
  if (!changed) return;
  renderCountdowns();
  paintIcon();
  if (me) { renderListSwitch(); render(); }
}
$('listSwitch').addEventListener('change', (e) => { store('wishlist.list', e.target.value); location.reload(); });

// Settings saved in the database as lists/<id>/meta. Emails are stored with commas for dots (like access/).
const fromKey = (k) => k.replace(/,/g, '.').toLowerCase();
function applyMeta(m) {
  const emails = (o) => Object.keys(o || {}).filter((k) => o[k] === true).map(fromKey);
  LIST.name = m.name || LIST.name; LIST.obj = m.obj || 'them'; LIST.poss = m.poss || 'their';
  LIST.organizerLabel = m.organizerLabel || 'the organizer';
  LIST.birthday = m.birthday || LIST.birthday;
  LIST.surpriseFor = (m.surpriseFor || '').toLowerCase();
  OWNERS.splice(0, OWNERS.length, ...emails(m.owners));
  ORGANIZER_EMAILS.splice(0, ORGANIZER_EMAILS.length, ...emails(m.organizers));
  applyListText(); renderCountdowns(); renderFooter(); paintIcon();
  if (me) { me.owner = OWNERS.includes(me.email); me.surprise = me.email === LIST.surpriseFor; }
}

function beginList(user, email) {
  me = {
    uid: user.uid,
    email,
    name: (user.displayName || email).split(' ')[0],
    fullName: user.displayName || email.split('@')[0],
    owner: OWNERS.includes(email),
    surprise: email === LIST.surpriseFor,
  };
  $('whoEmail').textContent = email;
  $('who').hidden = false;
  show('loading');

  unsubs.push(onValue(dbRef('items'), (snap) => {
    tmark('list data arrived');
    items = snap.val() || {};
    if (me && me.owner) {
      // A removed item is kept only until its claimer has seen the heads-up.
      for (const [id, it] of Object.entries(items)) {
        if (it && it.removed && !it.claim && !Object.keys(it.picks || {}).length) remove(dbRef(`items/${id}`)).catch(() => {});
      }
    }
    render();
    show('list');
    afterListShown();
    restoreScrollOnce();
  }, () => {
    $('deniedEmail').textContent = email;
    $('addBtn').hidden = true;
    show('denied');
  }));

  if (DBP && me.owner) unsubs.push(onValue(dbRef('access/emails'), (snap) => { listAccess = snap.val() || {}; renderListAccess(); }, () => {}));
  unsubs.push(onValue(dbRef('profile'), (snap) => {
    profile = snap.val() || {};
    profileDenied = false;
    applyTheme(profile.theme);
    refreshCats(); renderChips();
    renderProfile();
    renderAsk();
    renderRevealUi();
    renderImport();
  }, () => { profile = null; profileDenied = true; renderProfile(); renderImport(); }));

  setupChrome();
}

// ---------- list ----------

// Who can see this list. Lilia's is managed on the home page; every other list manages its own people here.
let listAccess = {};
function renderListAccess() {
  const own = !!DBP && me && me.owner;
  $('accessHome').hidden = !!DBP;
  $('accessList').hidden = !own;
  if (!own) return;
  $('accessPeople').replaceChildren(...Object.keys(listAccess).filter((k) => listAccess[k] === true).sort().map((k) => el('li', {},
    el('span', { textContent: fromKey(k) }),
    btn('Remove', 'small ghost', () => confirm(`Remove ${fromKey(k)} from this list?`) && Promise.all([remove(dbRef(`access/emails/${k}`)), remove(ref(db, `memberships/${k}/${LIST_ID}`))]).catch((e) => alert(`That didn't save (${e.code || e.message}).`))))));
  if (!Object.values(listAccess).some(Boolean)) $('accessPeople').replaceChildren(el('li', { className: 'muted', textContent: 'Nobody yet. Owners always have access.' }));
}
$('accessAdd').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('accessEmail').value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return alert('That doesn’t look like an email address.');
  if (OWNERS.includes(email)) { $('accessEmail').value = ''; return alert(`${email} already has full access.`); }
  try {
    await set(dbRef(`access/emails/${toKey(email)}`), true);
    await set(ref(db, `memberships/${toKey(email)}/${LIST_ID}`), { name: LIST.name, role: 'member', mine: email === LIST.surpriseFor });
    $('accessEmail').value = '';
  }
  catch (err) { alert(`That didn't save (${err.code || err.message}).`); }
});

function setupChrome() {
  $('addBtn').hidden = !me.owner;
  $('accessPanel').hidden = !me.owner;
  renderListAccess();
  $('adminPanel').hidden = me.email !== SUPER;
  $('lookPanel').hidden = !me.owner;
  $('hideTakenWrap').hidden = me.surprise; $('onlyMineWrap').hidden = me.surprise;
  $('onlyMine').checked = false;
  $('hideTaken').checked = store('wishlist.hideTaken') === '1';
  $('subtitle').textContent = me.surprise
    ? `Hi ${me.name}! Add anything you're hoping for. You won't see who's getting what.`
    : `Hi ${me.name}! Mark what you're getting so nobody doubles up. ${LIST.name} can't see what's taken.`;

  chipSig = '';
  refreshCats();
  renderChips();
}

// ---------- categories ----------
let CATS = [], CAT_LABEL = {}, chipSig = '';

// Built-ins, then ones people added, then any that only exist on items, then Misc.
function refreshCats() {
  const out = DBP ? [] : [...DEFAULT_CATS];   // other people's lists start blank and add their own
  const have = new Set(['misc', ...out.map((c) => c.key)]);
  const custom = Object.entries((profile && profile.categories) || {})
    .filter(([k, v]) => v && v.label && !have.has(k)).sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
  for (const [k, v] of custom) { out.push({ key: k, label: String(v.label).slice(0, 24) }); have.add(k); }
  for (const it of Object.values(items || {})) {
    const k = it && it.category;
    if (k && !have.has(k)) { out.push({ key: k, label: titleize(k) }); have.add(k); }   // never leave an item unreachable
  }
  out.push({ key: 'misc', label: 'Misc' });
  CATS = out; CAT_LABEL = Object.fromEntries(out.map((c) => [c.key, c.label]));
}

// The filter buttons: everyone sees categories that have items; owners see them all.
function renderChips() {
  if (!me) return;
  const counts = {};
  for (const it of Object.values(items || {})) if (it && it.title && !it.removed && !it.received) counts[catOf(it)] = (counts[catOf(it)] || 0) + 1;
  if (filter !== 'all' && !CAT_LABEL[filter]) filter = 'all';
  const list = [{ key: 'all', label: 'All' },
    ...CATS.filter((c) => me.owner || counts[c.key] || c.key === filter).map((c) => ({ key: c.key, label: c.short || c.label }))];
  const sig = list.map((c) => c.key + ':' + c.label).join('|') + '#' + filter;
  if (sig === chipSig) return;
  chipSig = sig;
  const chips = $('chips'), scroll = chips.scrollLeft;
  chips.replaceChildren(...list.map((c) => {
    const b = el('button', { className: 'chip', type: 'button', textContent: c.label });
    b.setAttribute('aria-pressed', String(c.key === filter));
    b.addEventListener('click', () => { filter = c.key; store('wishlist.filter', c.key); chipSig = ''; renderChips(); render(); });
    return b;
  }));
  chips.scrollLeft = scroll;
}

$('newPill').addEventListener('click', () => { showNewOnly = !showNewOnly; render(); scrollTo(0, 0); });
$('onlyMine').addEventListener('change', render);
$('hideTaken').addEventListener('change', (e) => { store('wishlist.hideTaken', e.target.checked ? '1' : '0'); render(); });

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
}

function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch (e) { return null; }
}
// An item's links: the main link (url + urlLabel) first, then any extras (links: [{url, label}]).
const MAX_LINKS = 5;
function linksOf(it) {
  const out = [], seen = new Set();
  const add = (u, label) => {
    const href = safeUrl(u);
    if (!href || seen.has(href) || out.length >= MAX_LINKS) return;
    seen.add(href);
    out.push({ href, label: String(label || '').trim(), host: storeName(href) });
  };
  add(it.url, it.urlLabel);
  for (const l of Object.values(it.links || {})) if (l) add(l.url, l.label);
  return out;
}
// Which places you can buy it, ignoring order and labels: used to tell if the links really changed.
const linkSet = (it) => linksOf(it).map((l) => l.href).sort().join('\n');

function storeName(u) {
  try { return new URL(u).hostname.replace(/^(www|shop|m)\./, ''); } catch (e) { return ''; }
}
// Retailers: a link's site name, like "Sephora" for sephora.com. Known stores get their proper
// spelling; any other site is shown by its name with a capital.
const RETAILERS = {
  'sephora.com': 'Sephora', 'ulta.com': 'Ulta', 'amazon.com': 'Amazon', 'target.com': 'Target', 'hollisterco.com': 'Hollister',
  'pacsun.com': 'PacSun', 'kendrascott.com': 'Kendra Scott', 'inprintwetrust.co': 'In Print We Trust', 'owalalife.com': 'Owala',
  'stanley1913.com': 'Stanley', 'lululemon.com': 'Lululemon', 'brandymelville.com': 'Brandy Melville', 'aerie.com': 'Aerie',
  'ae.com': 'American Eagle', 'tjmaxx.com': 'TJ Maxx', 'dickssportinggoods.com': "Dick's", 'nike.com': 'Nike', 'adidas.com': 'Adidas',
  'etsy.com': 'Etsy', 'walmart.com': 'Walmart', 'nordstrom.com': 'Nordstrom', 'urbanoutfitters.com': 'Urban Outfitters',
  'anthropologie.com': 'Anthropologie', 'bathandbodyworks.com': 'Bath & Body Works', 'glossier.com': 'Glossier', 'tarte.com': 'Tarte',
  'rhodeskin.com': 'Rhode', 'ouai.com': 'OUAI', 'amika.com': 'amika', 'tillys.com': "Tillys", 'garageclothing.com': 'Garage',
  'johngalt.com': 'John Galt', 'johngaltstore.com': 'John Galt', 'ugg.com': 'UGG', 'uniqlo.com': 'Uniqlo', 'zara.com': 'Zara',
};
function retailerOf(href) {
  let host = '';
  try { host = new URL(href).hostname.toLowerCase(); } catch (e) { return null; }
  const parts = host.split('.');
  const key = parts.slice(-2).join('.');
  const label = parts.length >= 2 ? parts[parts.length - 2] : host;
  return { key, name: RETAILERS[key] || label.replace(/^\w/, (c) => c.toUpperCase()) };
}
// The retailers an item can be bought from (an item with links to two stores is under both).
const retailersOf = (it) => [...new Map(linksOf(it).map((l) => retailerOf(l.href)).filter(Boolean).map((r) => [r.key, r])).values()];

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

// Whole words only (plural allowed): a web address like kingarthurbaking.com must not count as "art".
const word = (list) => new RegExp(`\\b(?:${list})(?:e?s)?\\b`, 'i');
const EMOJI = [
  ['tumbler|cup|mug|bottle|stanley|owala', '🥤'], ['shoe|sneaker|boot|nike|adidas|ugg|crocs', '👟'],
  ['makeup|lip|lipstick|lipgloss|gloss|sephora|ulta|blush|mascara|skincare|serum|perfume', '💄'], ['book|novel', '📚'],
  ['headphone|airpod|earbud|speaker|beats', '🎧'], ['hoodie|sweater|sweatshirt|shirt|pant|sweatpant|legging|lululemon|jacket|dress|top|tee|cami|tank|pajama', '👕'],
  ['journal|notebook|planner', '📓'], ['handmade|homemade', '💌'], ['hairspray|curl|curly|refresh', '💇‍♀️'],
  ['bag|handbag|purse|backpack|tote', '👜'], ['gift ?card', '💳'], ['game|switch|playstation|xbox|lego|puzzle', '🎮'],
  ['necklace|ring|bracelet|earring|jewelry|jewellery|jewel', '💍'], ['candle', '🕯️'], ['phone|iphone|ipad|tablet|laptop|watch', '📱'],
  ['camera', '📷'], ['blanket|pillow|plush|plushie|squish|squishmallow|stuffed', '🧸'], ['art|paint|painting|marker|sketch|sketchbook', '🎨'],
  ['volleyball|basketball|football|softball|ball|sport', '🏐'], ['hair|brush|hairbrush|dyson|straightener', '💇‍♀️'],
].map(([list, emoji]) => [word(list), emoji]);
const emojiFor = (t) => (EMOJI.find(([re]) => re.test(t)) || [, '🎁'])[1];

// ---------- filters ----------
// One Filter button opens a small panel. To add another filter later, add one entry here:
//   key, label, allLabel, options(all) -> [[value, label], ...], test(item, value), available(all), byCount (sort by count).
// Counts beside each choice follow the category chips and every other filter that is switched on.
const noLink = (it) => !linksOf(it).length;
const FILTERS = [
  { key: 'level', id: 'levelFilter', label: 'Priority', allLabel: 'Any priority',
    options: () => [['must', '★ Must have'], ['love', '♥ Would love'], ['nice', 'Nice to have'], ['top3', 'Top 3 picks'], ['none', 'Not ranked']],
    test: (it, v) => v === 'top3' ? !!it.pin : v === 'none' ? !rankOf(it) && !it.pin : rankOf(it) === v,
    available: (all) => all.some((it) => rankOf(it) || it.pin) },
  { key: 'store', id: 'storeFilter', label: 'Store', allLabel: 'All stores', byCount: true,
    // "No link" finds wishes with no web address at all (things to buy in a shop, or still to look up).
    options: (all) => [...new Map(all.flatMap(retailersOf).map((r) => [r.key, r.name])), ...(all.some(noLink) ? [['_nolink', 'No link']] : [])],
    test: (it, v) => v === '_nolink' ? noLink(it) : retailersOf(it).some((r) => r.key === v),
    available: (all) => new Set(all.flatMap(retailersOf).map((r) => r.key)).size + (all.some(noLink) ? 1 : 0) >= 2 },
];
for (const f of FILTERS) {
  f.sel = el('select', { id: f.id });
  f.sel.setAttribute('aria-label', `Filter by ${f.label.toLowerCase()}`);
  f.row = el('label', { id: `row-${f.key}`, textContent: f.label }, f.sel);
  f.row.hidden = true;
  f.sel.addEventListener('change', () => { filterVals[f.key] = f.sel.value; store(`wishlist.${f.key}`, f.sel.value); render(); });
  $('filterBody').append(f.row);
}
const filtersOn = () => FILTERS.filter((f) => filterVals[f.key] !== 'all');
function renderFilters(all) {
  const inCat = all.filter((it) => filter === 'all' || catOf(it) === filter);
  let anyAvailable = false;
  for (const f of FILTERS) {
    const avail = f.available(all), v = filterVals[f.key];
    if (v !== 'all' && !(avail && f.options(all).some(([val]) => val === v))) { filterVals[f.key] = 'all'; store(`wishlist.${f.key}`, 'all'); }
    f.row.hidden = !avail;
    if (!avail) continue;
    anyAvailable = true;
    const base = inCat.filter((it) => FILTERS.every((g) => g === f || filterVals[g.key] === 'all' || g.test(it, filterVals[g.key])));
    let opts = f.options(all).map(([val, label]) => ({ val, label, n: base.filter((it) => f.test(it, val)).length }))
      .filter((o) => o.n > 0 || o.val === filterVals[f.key]);
    if (f.byCount) opts = opts.sort((a, b) => (a.val === '_nolink') - (b.val === '_nolink') || b.n - a.n || a.label.localeCompare(b.label));   // "No link" always last
    f.sel.replaceChildren(new Option(`${f.allLabel} (${base.length})`, 'all'), ...opts.map((o) => new Option(`${o.label} (${o.n})`, o.val)));
    f.sel.value = filterVals[f.key];
  }
  const n = filtersOn().length;
  $('filterBtn').hidden = !anyAvailable;
  $('filterBtn').textContent = n ? `Filter · ${n} ▾` : 'Filter ▾';
  $('filterBtn').classList.toggle('on', n > 0);
}
$('filterBtn').addEventListener('click', () => $('filterDlg').showModal());
$('filterDone').addEventListener('click', () => $('filterDlg').close());
$('filterDlg').addEventListener('click', (e) => { if (e.target === $('filterDlg')) $('filterDlg').close(); });
$('filterClear').addEventListener('click', () => { for (const f of FILTERS) { filterVals[f.key] = 'all'; store(`wishlist.${f.key}`, 'all'); } render(); });

function render() {
  if (!me) return;
  refreshCats();
  const showClaims = !me.surprise;
  const hideTaken = showClaims && $('hideTaken').checked;
  const onlyMine = showClaims && $('onlyMine').checked;
  const every = Object.entries(items).map(([id, it]) => ({ id, ...it })).filter((it) => it.title && !it.received);   // received gifts live on only in Your gifts
  const all = every.filter((it) => !it.removed);
  const isMine = (it) => (it.claim && it.claim.uid === me.uid) || !!myPick(it);
  const held = (it) => !!it.claim || picksOf(it).length > 0;
  const attention = (it) => showClaims && isMine(it) && (it.removed || needsRecheck(it)) ? 1 : 0;
  const fresh = all.filter((it) => isNewItem(it) || isUpdatedItem(it));
  if (!fresh.length) showNewOnly = false;

  renderFilters(all);
  const list = every
    .filter((it) => !it.removed || (showClaims && held(it) && (isMine(it) || me.owner)))
    .filter((it) => !showNewOnly || isNewItem(it) || isUpdatedItem(it))
    .filter((it) => showNewOnly || filter === 'all' || catOf(it) === filter || attention(it))
    .filter((it) => showNewOnly || FILTERS.every((f) => filterVals[f.key] === 'all' || f.test(it, filterVals[f.key])) || attention(it))
    // Hide taken hides what others claimed, and what I've already bought (nothing left to do). "Only mine" shows just my picks.
    .filter((it) => !onlyMine || isMine(it))
    .filter((it) => !(hideTaken && !onlyMine && !it.idea && it.claim && (it.claim.uid !== me.uid || it.claim.status === 'bought')))
    .sort((a, b) => {
      if (attention(a) !== attention(b)) return attention(b) - attention(a);
      if (isNewItem(a) !== isNewItem(b)) return isNewItem(a) ? -1 : 1;
      if (showClaims) {
        const ta = !a.idea && a.claim && a.claim.uid !== me.uid ? 1 : 0;
        const tb = !b.idea && b.claim && b.claim.uid !== me.uid ? 1 : 0;
        if (ta !== tb) return ta - tb;
      }
      if ((a.pin || 9) !== (b.pin || 9)) return (a.pin || 9) - (b.pin || 9);
      if (rankNum(a) !== rankNum(b)) return rankNum(a) - rankNum(b);
      return (b.created || 0) - (a.created || 0);
    });

  const open = all.filter((it) => it.idea || !it.claim).length;
  $('count').textContent = showClaims
    ? `${all.length} wish${all.length === 1 ? '' : 'es'} · ${open} open`
    : `${all.length} wish${all.length === 1 ? '' : 'es'}`;
  const pill = $('newPill');
  pill.hidden = !fresh.length;
  if (fresh.length) {
    const n = fresh.filter(isNewItem).length, u = fresh.length - n;
    const what = [n ? `${n} new` : '', u ? `${u} updated` : ''].filter(Boolean).join(', ');
    pill.textContent = showNewOnly ? `Showing ${what} · Show all` : `✨ ${what} since your last visit`;
    pill.setAttribute('aria-pressed', String(showNewOnly));
  }

  renderTrackerButton();
  renderGiftsBtn();
  renderReceived();
  renderRevealNudge();
  renderChips();
  renderTidy();

  const y = scrollY;
  const firstPaint = !$('items').childElementCount;
  $('items').replaceChildren(...list.map((it, i) => {
    const c = card(it, showClaims);
    if (firstPaint) c.style.animationDelay = `${Math.min(i, 12) * 30}ms`;
    else c.style.animation = 'none';
    return c;
  }));
  if (Math.abs(scrollY - y) > 1) { snaplog(`render moved scroll ${Math.round(y)} → ${Math.round(scrollY)}, put back`); scrollTo(0, y); }

  const total = all.length;
  $('empty').hidden = list.length > 0;
  $('empty').replaceChildren(
    el('span', { className: 'big', textContent: total === 0 ? '🎁' : '🔍' }),
    total === 0
      ? (me.owner ? 'Nothing here yet. Tap “Add a wish” to start the list.' : `${LIST.name} hasn't added anything yet. Check back soon!`)
      : 'Nothing to show for this filter.');
}

// ---------- favorites: two quick questions a day for Lilia ----------
// Answers live at profile/favorites/<key> = { a: 'answer', at: time }. Owners can write profile/ and
// everyone on the list can read it, so no database rule changes are needed. To add or reorder
// questions, edit this list (they're asked in this order; her three picks first, then the ones that
// help most with gift ideas).
const FAV_PER_DAY = 2;   // answers needed each day; skipping doesn't count
const FAV_Q = [
  { key: 'restaurant', label: 'Restaurant', q: "What's your favorite restaurant?" },
  { key: 'salty', label: 'Salty snack', q: "What's your favorite salty snack?" },
  { key: 'hairties', label: 'Hair ties', q: 'What kind of hair ties do you like best?' },
  { key: 'giftcard', label: 'Gift card spot', q: 'If someone gave you a gift card, where would you spend it first?' },
  { key: 'sweats', label: 'Hoodie or sweats brand', q: 'What brand of hoodies or sweats do you like most?' },
  { key: 'under10', label: 'Under $10', q: "What's a gift under $10 you'd love?" },
  { key: 'wanted', label: 'Wanted for ages', q: "What's something you've wanted for ages?" },
  { key: 'jewelry', label: 'Jewelry style', q: 'What jewelry style do you like (gold, silver, colorful, dainty)?' },
  { key: 'socks', label: 'Socks', q: "What's your favorite kind of socks?" },
  { key: 'pen', label: 'Pen or marker', q: "What's your favorite pen or marker?" },
  { key: 'skincare', label: 'Skincare or body product', q: "What's a skincare or body product you'd happily get again?" },
  { key: 'bag', label: 'Bag brand', q: 'What bag or backpack brand do you like?' },
  { key: 'lovedgift', label: 'A favorite past gift', q: "What's a gift you got once and still love?" },
  { key: 'notgift', label: 'Rather not get', q: "Is there something you'd rather NOT get as a gift?" },
  { key: 'candy', label: 'Candy', q: "What's your favorite candy?" },
  { key: 'drink', label: 'Drink order', q: "What's your go-to drink order (boba, coffee, anything)?" },
  { key: 'icecream', label: 'Ice cream', q: "What's your favorite ice cream flavor?" },
  { key: 'breakfast', label: 'Breakfast', q: "What's your favorite breakfast?" },
  { key: 'scent', label: 'Scent', q: "What's a scent you love?" },
  { key: 'nails', label: 'Nail polish', q: "What's your favorite nail polish color?" },
  { key: 'lips', label: 'Lip balm or gloss', q: "What's your favorite lip balm or gloss?" },
  { key: 'store', label: 'Store', q: "What's your favorite store to shop at?" },
  { key: 'dayMaker', label: 'Day-maker', q: "What's a small thing that would make your day?" },
  { key: 'fastfood', label: 'Fast food', q: "What's your go-to fast-food order?" },
  { key: 'pizza', label: 'Pizza topping', q: "What's your favorite pizza topping?" },
  { key: 'dessert', label: 'Sweet treat', q: "What's your favorite dessert or sweet treat?" },
  { key: 'comfort', label: 'Comfort food', q: "What's your comfort food on a bad day?" },
  { key: 'song', label: 'Song right now', q: "What's your favorite song right now?" },
  { key: 'show', label: 'Show or movie', q: "What's your favorite show or movie?" },
  { key: 'movie', label: 'Movie to rewatch', q: "What's a movie you'd happily watch again?" },
  { key: 'book', label: 'Book', q: "What's your favorite book?" },
  { key: 'band', label: 'Band or artist', q: "Who's your favorite band or artist?" },
  { key: 'game', label: 'Game or app', q: "What's your favorite game or app right now?" },
  { key: 'emoji', label: 'Emoji', q: "What's your favorite emoji?" },
  { key: 'season', label: 'Season', q: "What's your favorite season?" },
  { key: 'dayoff', label: 'Day off', q: "What's your favorite thing to do on a day off?" },
  { key: 'hangout', label: 'Hangout spot', q: 'Where do you like to hang out with friends?' },
];
const favAnswers = () => (profile && profile.favorites) || {};
const favText = (key) => String((favAnswers()[key] || {}).a || '').trim();
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Skipping means "not today": skipped questions go to the back of the line, and tomorrow they get another chance.
const skippedFavs = () => { try { const d = JSON.parse(store('wishlist.favSkipped') || 'null'); return d && d.day === todayStr() ? d.keys : []; } catch (e) { return []; } };
const setSkippedFavs = (keys) => store('wishlist.favSkipped', JSON.stringify({ day: todayStr(), keys }));
// How many she has answered today on this device (answering in the Favorite things popup doesn't count).
const favToday = () => { try { const d = JSON.parse(store('wishlist.favDay') || 'null'); return d && d.day === todayStr() ? d.n : 0; } catch (e) { return 0; } };
const setFavToday = (n) => store('wishlist.favDay', JSON.stringify({ day: todayStr(), n }));

// The next question to ask: the first unanswered one she hasn't skipped (skipped ones come back last).
function nextFavQuestion() {
  const open = FAV_Q.filter((q) => !favText(q.key));
  if (!open.length) return null;
  const skipped = skippedFavs();
  return open.find((q) => !skipped.includes(q.key)) || open[0];
}
// Collapsed to one small row until she taps it; once open it stays open for the second question.
let askOpen = false;
function renderAsk() {
  const panel = $('askPanel'), row = $('askRow');
  const n = favToday();
  const q = me && me.surprise && profile && !profileDenied && n < FAV_PER_DAY ? nextFavQuestion() : null;
  row.hidden = !q || askOpen;
  panel.hidden = !q || !askOpen;
  if (!q) { askOpen = false; return; }
  const title = `Today's questions · ${n + 1} of ${FAV_PER_DAY}`;
  $('askKicker').textContent = `✨ ${title}`;
  $('askRowTitle').textContent = title; $('askRowQ').textContent = q.q;
  if (panel.dataset.key !== q.key) { panel.dataset.key = q.key; $('askQ').textContent = q.q; $('askA').value = ''; }
}
$('askRow').addEventListener('click', () => { askOpen = true; renderAsk(); if (!touch) $('askA').focus(); });
$('askForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = $('askPanel').dataset.key, a = $('askA').value.trim().slice(0, 80);
  if (!key || !a) return;
  const n = favToday();
  setFavToday(n + 1);   // counted first so the next question shows straight away
  try {
    await set(dbRef(`profile/favorites/${key}`), { a, at: Date.now() });
    toast(n + 1 >= FAV_PER_DAY ? "That's all for today. Thanks! ✨" : 'Saved. One more! ✨');
    renderAsk();
  } catch (err) { setFavToday(n); alert(`That didn't save (${err.code || err.message}).`); }
});
// Skipping is free: it doesn't count, and brings up a different question.
$('askSkip').addEventListener('click', () => {
  const key = $('askPanel').dataset.key;
  if (!key) return;
  let skipped = [...new Set([...skippedFavs(), key])];
  if (FAV_Q.filter((q) => !favText(q.key)).every((q) => skipped.includes(q.key))) skipped = [key];   // everything skipped: start over
  setSkippedFavs(skipped);
  renderAsk();
});

// Favorites tab: everyone on the list can read it; owners can edit.
let favEditing = null;
function favRow(q, open) {
  const key = q.key, row = el('div', { className: 'favrow' + (open ? ' open' : '') }, el('div', { className: 'fq', textContent: q.label }));
  if (favEditing === key) {
    const input = el('input', { value: favText(key), maxLength: 80, placeholder: q.q });
    input.setAttribute('aria-label', q.q);
    const save = async () => {
      try { await (input.value.trim() ? set(dbRef(`profile/favorites/${key}`), { a: input.value.trim().slice(0, 80), at: Date.now() }) : remove(dbRef(`profile/favorites/${key}`))); favEditing = null; renderFavList(); }
      catch (err) { alert(`That didn't save (${err.code || err.message}).`); }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    row.append(input, btn('Save', 'small primary', save), btn('Cancel', 'small ghost', () => { favEditing = null; renderFavList(); }));
    setTimeout(() => { if (!touch) input.focus(); }, 0);
  } else {
    row.append(el('div', { className: 'fa', textContent: open ? q.q : favText(key) }));
    if (me.owner) row.append(btn(open ? 'Answer' : 'Edit', 'small ghost', () => { favEditing = key; renderFavList(); }));
  }
  return row;
}
function renderFavList() {
  const answered = FAV_Q.filter((q) => favText(q.key)), open = FAV_Q.filter((q) => !favText(q.key));
  $('favSub').textContent = me.owner ? 'Answers show up here as they come in. You can edit any of them.' : "Handy when you're shopping.";
  $('favList').replaceChildren(
    ...answered.map((q) => favRow(q, false)),
    ...(me.owner && open.length ? [el('div', { className: 'favhead', textContent: 'Not answered yet' }), ...open.map((q) => favRow(q, true))] : []));
}

// ---------- the big reveal ----------
// The surprise ends when the organizer presses Reveal (profile/reveal). Then Lilia gets a "Your gifts"
// popup: who gave what, and a thank-you checklist (profile/thanks/<giver's uid>). Owners already write
// profile/ and everyone on the list can read it, so there are no database rule changes.
const REVEAL_WINDOW_DAYS = 10;   // how long after each date the reminders show (until the reveal)
const revealNudges = () => [
  { month: 11, day: 26, gifts: 'Christmas', over: 'Christmas is over' },
  { month: LIST.birthday.month, day: LIST.birthday.day + 1, gifts: 'birthday', over: `${cap(LIST.poss)} birthday is over` },
];
const revealed = () => !!(profile && profile.reveal && profile.reveal.on);
const thanked = (uid) => !!(profile && profile.thanks && profile.thanks[uid]);

// Within a few days after Dec 26 and Oct 19: a reminder for Lilia to ask the organizer, and for the
// organizer to reveal. Only while nothing has been revealed.
function revealNudge() {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const n of revealNudges()) for (const y of [now.getFullYear(), now.getFullYear() - 1]) {
    const days = Math.round((today - new Date(y, n.month, n.day)) / 864e5);
    if (days >= 0 && days < REVEAL_WINDOW_DAYS) return { key: `${y}-${n.gifts}`, ...n };
  }
  return null;
}
function renderRevealNudge() {
  const row = $('revealNudge');
  const who = !me ? null : me.surprise ? 'lilia' : canTrack() ? 'organizer' : null;
  const n = who && profile && !revealed() ? revealNudge() : null;
  const key = n ? `${n.key}:${who}` : '';
  row.hidden = !n || store('wishlist.nudgeOff') === key;
  if (row.hidden) return;
  row.dataset.key = key;
  $('revealNudgeText').textContent = who === 'lilia'
    ? `🎁 The ${n.gifts} gifts are in! Ask ${LIST.organizerLabel} to reveal who gave what.`
    : `🎁 ${n.over}. Ready to show ${LIST.name} who gave what?`;
  $('revealNudgeGo').hidden = who !== 'organizer';
}
$('revealNudgeX').addEventListener('click', () => { store('wishlist.nudgeOff', $('revealNudge').dataset.key); $('revealNudge').hidden = true; });
$('revealNudgeGo').addEventListener('click', () => { $('revealNudge').hidden = true; $('trackerBtn').click(); });

function giftData() {
  const rows = trackerRows();
  const bought = rows.filter((r) => r.status === 'bought');
  const planned = rows.filter((r) => r.status !== 'bought');
  const byPerson = new Map();
  for (const r of bought) { if (!byPerson.has(r.uid)) byPerson.set(r.uid, { uid: r.uid, who: r.who, rows: [] }); byPerson.get(r.uid).rows.push(r); }
  return { bought, planned, people: [...byPerson.values()].sort((a, b) => a.who.localeCompare(b.who)) };
}
const RANKS = { must: '★ Must have', love: '♥ Would love', nice: 'Nice to have' };
const rankOf = (it) => it.rank || (it.top ? 'must' : '');   // older wishes only have the ★ flag
const rankNum = (it) => ({ must: 1, love: 2, nice: 3 })[rankOf(it)] || 4;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function renderGiftsBtn() {
  const btnEl = $('giftsBtn');
  btnEl.hidden = !(me && me.surprise && revealed());
  if (btnEl.hidden) return;
  const g = giftData();
  $('giftsPreview').textContent = g.bought.length ? `${plural(g.bought.length, 'gift', 'gifts')} from ${plural(g.people.length, 'person', 'people')}` : 'Nothing marked as bought yet';
  if ($('giftsDlg').open) renderGifts();
}
// ---------- clear received gifts ----------
// After the reveal, owners can take bought gifts off the list in one tap. The claim is kept, so they stay in
// Your gifts and the Gift tracker, and nobody gets a "took this off the list" notice. Open ideas stay.
const receivable = () => Object.entries(items).filter(([, it]) => it && it.title && !it.received && !it.removed && !it.idea && it.claim && it.claim.status === 'bought');
const received = () => Object.entries(items).filter(([, it]) => it && it.received);
function renderReceived() {
  const show = !!(me && me.owner && revealed()), n = show ? receivable().length : 0, done = show ? received().length : 0;
  $('receivedPanel').hidden = !n && !done;
  $('receivedClear').hidden = !n;
  $('receivedClear').textContent = `Clear ${plural(n, 'received gift', 'received gifts')}`;
  $('receivedUndo').hidden = !done;
  $('receivedUndo').textContent = `Put back ${done} cleared`;
}
async function setReceived(rows, value) {
  try { await Promise.all(rows.map(([id]) => update(dbRef(`items/${id}`), { received: value }))); }
  catch (e) { alert(`That didn't save (${e.code || e.message}).`); }
}
$('receivedClear').addEventListener('click', () => {
  const rows = receivable();
  if (rows.length && confirm(`Take ${plural(rows.length, 'bought gift', 'bought gifts')} off the list? Nobody is notified, and they stay in Your gifts.`)) setReceived(rows, Date.now());
});
$('receivedUndo').addEventListener('click', () => setReceived(received(), null));

// Everything the reveal needs to refresh when the profile data or the dialogs change.
function renderRevealUi() {
  renderGiftsBtn(); renderRevealNudge(); renderReceived();
  if ($('trackerDlg').open) renderTracker();
  if ($('giftsDlg').open) renderGifts();
}

function giftRow(r, faded) {
  return el('div', { className: 'trow' + (faded ? ' faded' : '') },
    el('div', { className: 'th' }, r.image ? el('img', { src: r.image, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : document.createTextNode(emojiFor(r.title))),
    el('div', { className: 'tx' },
      el('div', { className: 'tt', textContent: r.title + (r.price ? ` · ${r.price}` : '') }),
      el('div', { className: 'tn', textContent: `from ${r.who}${r.note ? ` · ${r.note}` : ''}` }),
      r.removed ? el('span', { className: 'badge gone', textContent: 'You took this off your list' }) : null));
}
let giftsTab = 'gifts';
function renderGifts() {
  const g = giftData(), canTick = !!(me && me.surprise);
  const done = g.people.filter((p) => thanked(p.uid)).length;
  $('giftsSummary').textContent = g.bought.length ? `${plural(g.bought.length, 'gift', 'gifts')} from ${plural(g.people.length, 'person', 'people')}` : 'Nothing has been marked as bought yet.';
  $('tabThanks').textContent = g.people.length ? `Thank-yous (${done} of ${g.people.length})` : 'Thank-yous';
  const by = (a, b) => a.who.localeCompare(b.who) || a.title.localeCompare(b.title);
  $('paneGifts').replaceChildren(
    ...(g.bought.length ? [...g.bought].sort(by).map((r) => giftRow(r, false)) : [el('p', { className: 'muted', textContent: 'Nothing has been marked as bought yet.' })]),
    ...(g.planned.length ? [el('div', { className: 'giftshead', textContent: 'Picked, but not marked as bought yet' }), ...[...g.planned].sort(by).map((r) => giftRow(r, true))] : []));
  $('paneThanks').replaceChildren(...(g.people.length ? g.people.map((p) => {
    const box = el('input', { type: 'checkbox', checked: thanked(p.uid), disabled: !canTick });
    box.setAttribute('aria-label', `Thanked ${p.who}`);
    box.addEventListener('change', async () => {
      try { await (box.checked ? set(dbRef(`profile/thanks/${p.uid}`), { at: Date.now() }) : remove(dbRef(`profile/thanks/${p.uid}`))); }
      catch (err) { box.checked = !box.checked; alert(`That didn't save (${err.code || err.message}).`); }
    });
    return el('label', { className: 'trow thankrow' + (thanked(p.uid) ? ' done' : '') }, box,
      el('div', { className: 'tx' }, el('div', { className: 'tt', textContent: p.who }),
        el('div', { className: 'tn', textContent: p.rows.map((r) => r.title).sort().join(', ') })));
  }) : [el('p', { className: 'muted', textContent: 'Nobody to thank yet.' })]));
  setGiftsTab(giftsTab);
}
function setGiftsTab(t) {
  giftsTab = t;
  $('paneGifts').hidden = t !== 'gifts'; $('paneThanks').hidden = t !== 'thanks';
  $('tabGifts').setAttribute('aria-pressed', String(t === 'gifts')); $('tabThanks').setAttribute('aria-pressed', String(t === 'thanks'));
}
function openGifts() { giftsTab = 'gifts'; renderGifts(); $('giftsDlg').showModal(); }
$('giftsBtn').addEventListener('click', () => { if (me && me.surprise && revealed()) openGifts(); });
$('giftsTabs').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) setGiftsTab(t.dataset.tab); });
$('giftsClose').addEventListener('click', () => $('giftsDlg').close());
$('giftsDlg').addEventListener('click', (e) => { if (e.target === $('giftsDlg')) $('giftsDlg').close(); });

// The Reveal controls inside the organizer's Gift tracker.
function renderRevealBox() {
  const on = revealed();
  $('revealText').textContent = on
    ? `${LIST.name} can see who gave what, since ${new Date(profile.reveal.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}.`
    : `${LIST.name} can't see who gave what yet. Reveal when you're ready, like Dec 26 or the day after ${LIST.poss} birthday.`;
  $('revealToggle').textContent = on ? 'Hide again' : `Reveal to ${LIST.name}`;
  $('revealToggle').className = 'btn small' + (on ? '' : ' primary');
}
$('revealPreview').addEventListener('click', () => { if (canTrack()) openGifts(); });
$('revealToggle').addEventListener('click', async () => {
  if (!canTrack()) return;
  const on = revealed();
  if (!confirm(on ? `Hide the gifts from ${LIST.name} again?` : `Show ${LIST.name} who gave ${LIST.obj} what? You can hide it again later.`)) return;
  try {
    await (on ? remove(dbRef('profile/reveal')) : set(dbRef('profile/reveal'), { on: true, at: Date.now(), by: me.uid }));
    toast(on ? 'Hidden again' : 'Revealed ✓');
  } catch (err) { alert(`That didn't save (${err.code || err.message}).`); }
});

// ---------- Gift tracker (organizer only) ----------
const canTrack = () => !!me && ORGANIZER_EMAILS.includes(me.email);
let trackerFilter = 'all';

// One row per person per item: single-item claims and open-idea picks.
function trackerRows() {
  const rows = [];
  for (const [id, it] of Object.entries(items)) {
    if (!it || !it.title) continue;
    const base = { id, title: it.title, price: it.price || '', image: safeUrl(it.image), removed: !!it.removed, idea: !!it.idea };
    if (it.claim) rows.push({ ...base, uid: it.claim.uid, who: it.claim.name || 'Someone', status: it.claim.status === 'bought' ? 'bought' : 'planning', note: '' });
    for (const p of picksOf(it)) rows.push({ ...base, uid: p.uid, who: p.name || 'Someone', status: p.status === 'bought' ? 'bought' : 'planning', note: p.note || '' });
  }
  return rows;
}
const trackerCounts = (rows) => ({ bought: rows.filter((r) => r.status === 'bought').length, planning: rows.filter((r) => r.status !== 'bought').length });

function renderTrackerButton() {
  const btnEl = $('trackerBtn');
  btnEl.hidden = !canTrack();
  if (!canTrack()) return;
  const c = trackerCounts(trackerRows());
  $('trackerPreview').textContent = c.bought + c.planning ? `${c.bought} bought · ${c.planning} planning` : 'Nothing picked yet';
  if ($('trackerDlg').open) renderTracker();
}

function renderTracker() {
  if (!canTrack()) return;
  const all = trackerRows();
  const c = trackerCounts(all);
  $('trackerSummary').textContent = `${c.bought} bought · ${c.planning} planning · ${new Set(all.map((r) => r.uid)).size} people`;
  for (const b of $('trackerFilter').children) b.setAttribute('aria-pressed', String(b.dataset.f === trackerFilter));

  const rows = all.filter((r) => trackerFilter === 'all' || r.status === trackerFilter);
  const byPerson = new Map();
  for (const r of rows) { if (!byPerson.has(r.uid)) byPerson.set(r.uid, { who: r.who, rows: [] }); byPerson.get(r.uid).rows.push(r); }
  const groups = [...byPerson.values()].sort((a, b) => a.who.localeCompare(b.who));
  $('trackerList').replaceChildren(...(groups.length ? groups.map((g) => {
    g.rows.sort((a, b) => (a.status === 'bought' ? 0 : 1) - (b.status === 'bought' ? 0 : 1) || a.title.localeCompare(b.title));
    const gc = trackerCounts(g.rows);
    return el('section', { className: 'tgroup' },
      el('h3', {}, g.who, el('small', { textContent: [gc.bought ? `${gc.bought} bought` : '', gc.planning ? `${gc.planning} planning` : ''].filter(Boolean).join(' · ') })),
      ...g.rows.map((r) => el('div', { className: 'trow' },
        el('div', { className: 'th' }, r.image ? el('img', { src: r.image, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : document.createTextNode(emojiFor(r.title))),
        el('div', { className: 'tx' },
          el('div', { className: 'tt', textContent: r.title + (r.price ? ` · ${r.price}` : '') }),
          r.note ? el('div', { className: 'tn', textContent: r.note }) : null,
          r.removed ? el('span', { className: 'badge gone', textContent: `Removed from ${LIST.poss} list` }) : null),
        el('span', { className: 'badge ' + r.status, textContent: r.status === 'bought' ? '✓ Bought' : 'Planning' }))));
  }) : [el('p', { className: 'muted', textContent: trackerFilter === 'all' ? 'Nobody has picked anything yet.' : `Nothing marked "${trackerFilter}" yet.` })]));

  // Top wishes nobody has picked yet: where the gaps are.
  const open = Object.values(items).filter((it) => it && it.title && (rankOf(it) === 'must' || it.pin) && !it.removed && !it.claim && !picksOf(it).length);
  $('trackerOpen').hidden = !open.length;
  $('trackerOpenSummary').textContent = `${open.length} top wish${open.length === 1 ? '' : 'es'} nobody has picked yet`;
  $('trackerOpenList').replaceChildren(...open.map((it) => el('li', { textContent: it.title })));
  renderRevealBox();
}

$('trackerBtn').addEventListener('click', () => { if (!canTrack()) return; renderTracker(); $('trackerDlg').showModal(); });
$('trackerClose').addEventListener('click', () => $('trackerDlg').close());
$('trackerDlg').addEventListener('click', (e) => { if (e.target === $('trackerDlg')) $('trackerDlg').close(); });
$('trackerFilter').addEventListener('click', (e) => { const f = e.target.dataset && e.target.dataset.f; if (f) { trackerFilter = f; renderTracker(); } });
// The list to email Lilia (organizer only): what was gifted and who from, as plain text.
// Items she removed are left out. "Bought" means the giver tapped Mark bought.
function giftListText({ boughtOnly, byPerson }) {
  const rows = trackerRows().filter((r) => !r.removed && (!boughtOnly || r.status === 'bought'));
  const what = (r) => r.title + (r.note ? ` (${r.note})` : '');
  const plan = (r) => (r.status === 'bought' ? '' : ' (planning)');
  let body;
  if (!rows.length) body = boughtOnly ? '(Nothing has been marked as bought yet.)' : '(Nothing has been picked yet.)';
  else if (byPerson) {
    const groups = {};
    for (const r of rows) (groups[r.who] = groups[r.who] || []).push(r);
    body = Object.entries(groups).sort(([x], [y]) => x.localeCompare(y)).map(([who, rs]) =>
      `${who}\n` + rs.sort((x, y) => x.title.localeCompare(y.title)).map((r) => `  • ${what(r)}${plan(r)}`).join('\n')).join('\n\n');
  } else {
    body = rows.sort((x, y) => x.title.localeCompare(y.title) || x.who.localeCompare(y.who)).map((r) => `• ${what(r)} — from ${r.who}${plan(r)}`).join('\n');
  }
  return `Gifts for ${LIST.name}\n\n${body}\n`;
}
const shareDlg = $('shareDlg');
function refreshShare() {
  $('shareText').value = giftListText({ boughtOnly: $('shareBoughtOnly').checked, byPerson: $('shareByPerson').checked });
  const c = trackerCounts(trackerRows().filter((r) => !r.removed));
  $('shareCount').textContent = `(${c.bought} bought, ${c.planning} planning)`;
}
$('trackerShare').addEventListener('click', () => {
  if (!canTrack()) return;
  $('shareBoughtOnly').checked = true; $('shareByPerson').checked = false;
  refreshShare(); shareDlg.showModal();
});
$('shareBoughtOnly').addEventListener('change', refreshShare);
$('shareByPerson').addEventListener('change', refreshShare);
$('shareClose').addEventListener('click', () => shareDlg.close());
shareDlg.addEventListener('click', (e) => { if (e.target === shareDlg) shareDlg.close(); });
$('shareCopy').addEventListener('click', async () => {
  if (!canTrack()) return;
  const b = $('shareCopy');
  try { await navigator.clipboard.writeText($('shareText').value); b.textContent = 'Copied ✓'; }
  catch (e) { $('shareText').select(); b.textContent = "Couldn't copy"; }
  setTimeout(() => { b.textContent = 'Copy'; }, 1800);
});
function openMail(url) { const a = el('a', { href: url }); document.body.append(a); a.click(); a.remove(); }
$('shareEmail').addEventListener('click', async () => {
  if (!canTrack()) return;
  const text = $('shareText').value;
  let body = text, note = '';
  // Mail apps cut off very long links, so a long list is copied instead and pasted into the email.
  if (encodeURIComponent(text).length > 1500) {
    try { await navigator.clipboard.writeText(text); body = '(Paste the list here.)'; note = 'List copied. Paste it into the email.'; }
    catch (e) { body = text.slice(0, 700) + '\n…'; note = 'That list is long, so the email has only the start. Use Copy for the whole thing.'; }
  }
  openMail(`mailto:${LIST.surpriseFor}?subject=${encodeURIComponent('Gifts and who they’re from')}&body=${encodeURIComponent(body)}`);
  if (note) toast(note, 4500);
});

// Someone's own additions and edits are never "new" to them.
const isNewItem = (it) => !it.removed && (it.created || 0) > since && it.by !== me.uid;
const isUpdatedItem = (it) => !it.removed && !isNewItem(it) && (it.updated || 0) > since && it.updatedBy !== me.uid;

const picksOf = (it) => Object.entries(it.picks || {}).map(([uid, p]) => ({ uid, ...p }));
const myPick = (it) => (it.picks || {})[me.uid] || null;
const changedSince = (it, at) => !!(it.updated && it.updated > (at || 0));
const changedSinceClaim = (it) => !!it.claim && changedSince(it, it.claim.at);
const needsRecheck = (it) => it.idea ? !!myPick(it) && changedSince(it, myPick(it).at) : changedSinceClaim(it) && it.claim.uid === me.uid;
const canSeeWho = () => me.owner && !me.surprise;

function linkControl(it) {
  const ls = linksOf(it);
  if (ls.length === 0) return null;
  if (ls.length === 1) {
    return el('a', { className: 'view', href: ls[0].href, target: '_blank', rel: 'noopener noreferrer',
      textContent: themed() ? storeName(ls[0].href) : `View on ${ls[0].host} ↗` });
  }
  const b = el('button', { className: 'optionsbtn', type: 'button', textContent: `🔗 ${ls.length} options ›` });
  b.addEventListener('click', () => openLinks(it));
  return b;
}

const linksDlg = $('linksDlg');
function openLinks(it) {
  const ls = linksOf(it);
  const thumb = $('linksThumb');
  const img = safeUrl(it.image);
  thumb.replaceChildren();
  if (img) {
    const i = el('img', { src: img, alt: '', referrerPolicy: 'no-referrer' });
    i.addEventListener('error', () => { thumb.replaceChildren(document.createTextNode(emojiFor(it.title + ' ' + (it.url || '')))); });
    thumb.append(i);
  } else thumb.append(document.createTextNode(emojiFor(it.title + ' ' + (it.url || ''))));
  $('linksTitle').textContent = it.title;
  $('linksMeta').textContent = it.price || '';
  $('linksMeta').hidden = !it.price;
  $('linksNotes').textContent = it.notes || '';
  $('linksNotes').hidden = !it.notes;
  $('linksList').replaceChildren(...ls.map((l) => el('a', { className: 'linkrow', href: l.href, target: '_blank', rel: 'noopener noreferrer' },
    el('span', { className: 'lbl' }, l.label || l.host, l.label ? el('span', { className: 'host', textContent: `  ·  ${l.host}` }) : null),
    el('span', { className: 'go', textContent: '↗' }))));
  linksDlg.showModal();
}
$('linksClose').addEventListener('click', () => linksDlg.close());
linksDlg.addEventListener('click', (e) => { if (e.target === linksDlg) linksDlg.close(); });

function card(it, showClaims) {
  const mine = showClaims && !it.idea && it.claim && it.claim.uid === me.uid;
  const taken = showClaims && !it.idea && it.claim && !mine;
  const url = safeUrl(it.url);
  const img = safeUrl(it.image);

  const pic = el('div', { className: 'pic' });
  const placeholder = () => {
    pic.classList.add('none', 'g' + (hash(it.title) % 5));
    pic.querySelector('img')?.remove();
    pic.prepend(el('div', {},
      el('span', { className: 'emoji', textContent: emojiFor(it.title + ' ' + (it.url || '')) }),
      url ? el('span', { className: 'store', textContent: storeName(url) }) : null));
  };
  if (img) {
    const i = el('img', { src: img, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
    i.addEventListener('error', placeholder);
    pic.append(i);
  } else placeholder();
  // Badges and price sit on the picture originally, and in the text column on themed lists.
  const t = themed(), badges = [];
  const badge = (cls, themedCls, text) => (t ? badges.push(el('span', { className: 'badge badge-rank ' + themedCls, textContent: text })) : pic.append(el('span', { className: cls, textContent: text })));
  if (it.pin) badge('ribbon pin', 'pin', `#${it.pin} favorite`);
  else if (rankOf(it) === 'must') badge('ribbon ' + rankOf(it), rankOf(it), t ? 'Must have' : RANKS[rankOf(it)]);
  if (isNewItem(it)) badge('newtag', 'new', 'New');
  else if (isUpdatedItem(it)) badge('newtag upd', 'upd', 'Updated');
  if (it.price && !t) pic.append(el('span', { className: 'pricetag', textContent: it.price }));
  if (taken) pic.append(el('div', { className: 'stamp' }, el('span', { textContent: it.removed ? 'Removed' : 'Taken' })));

  const about = [t ? null : CAT_LABEL[catOf(it)] || titleize(catOf(it)), OCCASIONS[it.occasion], it.idea ? 'Open idea' : null].filter(Boolean).join(' · ');
  const body = el('div', { className: 'body' },
    badges.length ? el('div', {}, ...badges) : null,
    about ? el('span', { className: 'occasion', textContent: about }) : null,
    el('h3', { textContent: it.title }),
    it.notes ? el('div', { className: 'notes', textContent: it.notes }) : null,
    linkControl(it),
    t && it.price ? el('p', { className: 'price', textContent: it.price }) : null);

  const pickedByMe = showClaims && it.idea && !!myPick(it);
  const node = el('article', { className: 'card' + (mine || pickedByMe ? ' mine' : '') + (taken ? ' taken' : '') + (it.removed ? ' removed' : '') }, pic, body);
  if (showClaims) node.append(it.idea ? ideaFoot(it) : claimFoot(it, mine, taken));
  if (me.owner) node.append(ownerFoot(it));
  return node;
}

function claimFoot(it, mine, taken) {
  const foot = el('div', { className: 'foot' });
  const claimRef = dbRef(`items/${it.id}/claim`);
  if (mine && it.removed) {
    foot.append(el('div', { className: 'notice warn' },
      el('p', {}, el('b', { textContent: `${LIST.name} took this off ${LIST.poss} list.` }), "If you haven't bought it yet, you can skip it."),
      btn('Got it', 'small', () => remove(claimRef))));
    return foot;
  }
  if (mine && changedSinceClaim(it)) {
    foot.append(el('div', { className: 'notice' },
      el('p', {}, el('b', { textContent: 'Updated since you picked this.' }), 'Double-check the details before you buy.'),
      btn('OK', 'small', () => update(claimRef, { at: Date.now() }))));
  }
  if (mine) {
    const bought = it.claim.status === 'bought';
    if (bought) foot.classList.add('bought');
    foot.append(el('span', { className: 'status mine', textContent: bought ? '✓ You bought this' : "🎁 You're getting this" }));
    const bar = el('div', { className: 'mine-bar' });
    if (!bought) bar.append(btn('Mark bought', 'small green', () => update(claimRef, { status: 'bought' })));
    bar.append(btn('Undo', 'small', () => remove(claimRef)));
    foot.append(bar);
  } else if (taken) {
    const who = it.claim.name || 'Someone';
    const bought = it.claim.status === 'bought';
    foot.append(el('span', { className: 'status taken', textContent:
      !canSeeWho() ? 'Someone has this one covered.'
      : it.removed ? `${LIST.name} removed this. ${who} ${bought ? 'already bought it' : 'was getting it'}, and will see a heads-up.`
      : `${who} ${bought ? 'bought this' : 'is getting this'}.` }));
    if (me.owner && !it.removed) foot.append(btn('Clear', 'small ghost', () => {
      if (confirm(`Clear ${who}'s claim on “${it.title}”? They won't be told.`)) return remove(claimRef);
    }));
  } else {
    const b = btn(themed() ? 'I’m buying this' : "I'll get this", 'primary block', () => claim(it, b));
    foot.append(b);
  }
  return foot;
}

function ideaFoot(it) {
  const foot = el('div', { className: 'foot' });
  const picks = picksOf(it).sort((a, b) => (a.at || 0) - (b.at || 0));
  const mineP = myPick(it);
  const pickRef = dbRef(`items/${it.id}/picks/${me.uid}`);

  if (it.removed) {
    if (mineP) {
      foot.append(el('div', { className: 'notice warn' },
        el('p', {}, el('b', { textContent: `${LIST.name} took this off ${LIST.poss} list.` }), "If you haven't bought it yet, you can skip it."),
        btn('Got it', 'small', () => remove(pickRef))));
    } else {
      foot.append(el('span', { className: 'status taken', textContent:
        `${LIST.name} removed this. ${picks.length === 1 ? `${picks[0].name || 'Someone'} had picked it and` : `${picks.length} people had picked it and`} will see a heads-up.` }));
    }
    return foot;
  }
  if (mineP && changedSince(it, mineP.at)) {
    foot.append(el('div', { className: 'notice' },
      el('p', {}, el('b', { textContent: 'Updated since you picked this.' }), 'Double-check the details before you buy.'),
      btn('OK', 'small', () => update(pickRef, { at: Date.now() }))));
  }
  if (picks.length) {
    foot.append(el('ul', { className: 'picks' }, ...picks.map((p) => el('li', { className: p.uid === me.uid ? 'mine' : '' },
      el('b', { textContent: p.uid === me.uid ? 'You:' : `${p.name || 'Someone'}:` }),
      el('span', { textContent: (p.note || 'picked one') + (p.uid === me.uid && p.status === 'bought' ? '  ✓ bought' : '') })))));
  }
  if (mineP) {
    const bar = el('div', { className: 'mine-bar' });
    if (mineP.status !== 'bought') bar.append(btn('Mark bought', 'small green', () => update(pickRef, { status: 'bought' })));
    bar.append(btn('Change what I’m getting', 'small', () => openPick(it)));
    foot.append(bar);
  } else {
    foot.append(btn("I'll get one", 'soft block', () => openPick(it)));
  }
  return foot;
}

const pickDlg = $('pickDlg');
const pickForm = $('pickForm');
let pickingId = null;

function openPick(it) {
  pickingId = it.id;
  const mineP = myPick(it);
  $('pickFor').textContent = it.title;
  pickForm.elements.note.value = mineP?.note || '';
  $('pickRemove').hidden = !mineP;
  pickDlg.showModal();
  focusOnDesktop(pickForm.elements.note);
}
$('pickCancel').addEventListener('click', () => pickDlg.close());
pickDlg.addEventListener('click', (e) => { if (e.target === pickDlg) pickDlg.close(); });
$('pickRemove').addEventListener('click', async () => {
  try { await remove(dbRef(`items/${pickingId}/picks/${me.uid}`)); pickDlg.close(); }
  catch (err) { alert(`That didn't save (${err.code || err.message}).`); }
});
pickForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const note = pickForm.elements.note.value.trim();
  if (!note) return;
  const first = !((items[pickingId] || {}).picks || {})[me.uid];
  const save = pickForm.querySelector('[type=submit]');
  save.disabled = true;
  try {
    const prev = ((items[pickingId] || {}).picks || {})[me.uid];   // keep "bought" when only the note changes
    await set(dbRef(`items/${pickingId}/picks/${me.uid}`), { name: me.fullName, note, at: Date.now(), ...(prev && prev.status ? { status: prev.status } : {}) });
    pickDlg.close();
    if (first) confetti(innerWidth / 2, innerHeight / 2);
  } catch (err) {
    alert(`That didn't save (${err.code || err.message}).`);
  } finally {
    save.disabled = false;
  }
});

async function claim(it, button) {
  const rect = button.getBoundingClientRect();
  const res = await runTransaction(dbRef(`items/${it.id}/claim`), (cur) => {
    if (cur && cur.uid !== me.uid) return; // someone else got there first
    return { uid: me.uid, name: me.fullName, status: 'planning', at: Date.now() };
  });
  if (!res.committed) return alert('Someone else just took this one.');
  confetti(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

function confetti(x, y) {
  if (reduceMotion) return;
  const colors = ['#b4232f', '#c9973a', '#1f5c45', '#f2b5bb', '#ffd98a'];
  for (let i = 0; i < 36; i++) {
    const p = el('div', { className: 'confetti' });
    p.style.background = colors[i % colors.length];
    document.body.append(p);
    const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 110;
    const dx = Math.cos(a) * d, dy = Math.sin(a) * d - 60;
    p.animate([
      { transform: `translate(${x}px, ${y}px) rotate(0deg)`, opacity: 1 },
      { transform: `translate(${x + dx}px, ${y + dy + 140}px) rotate(${Math.random() * 720 - 360}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => p.remove();
  }
}

function ownerFoot(it) {
  const itemRef = dbRef(`items/${it.id}`);
  if (it.removed) {
    return el('div', { className: 'owner' },
      btn('Put it back', 'small ghost', () => update(itemRef, { removed: null })),
      btn('Delete for good', 'small ghost', () => {
        if (confirm(`Delete “${it.title}” for good? Whoever picked it won't get a heads-up.`)) return remove(itemRef);
      }));
  }
  return el('div', { className: 'owner' },
    btn('Edit', 'small ghost', () => openEditor(it)),
    btn('Delete', 'small ghost', () => {
      const holders = it.idea ? picksOf(it).map((p) => p.name || 'Someone') : it.claim ? [it.claim.name || 'Someone'] : [];
      const note = holders.length && canSeeWho() ? ` ${holders.join(', ')} picked it, and will see a heads-up that it's off the list.` : '';
      if (!confirm(`Delete “${it.title}” from the list?${note}`)) return;
      // If someone already picked it, keep it out of sight until they've seen the heads-up.
      // Lilia can't tell the difference: either way it disappears from her list.
      return holders.length ? update(itemRef, { removed: true }) : remove(itemRef);
    }));
}

function btn(label, cls, onClick) {
  const b = el('button', { type: 'button', className: 'btn ' + cls, textContent: label });
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await onClick(); } catch (e) { alert(`That didn't save (${e.code || e.message}).`); }
    finally { b.disabled = false; }
  });
  return b;
}

// ---------- add / edit ----------

const dlg = $('editDlg');
const form = $('editForm');
const F = form.elements;
let editingId = null;

function previewImage() {
  const u = safeUrl(F.image.value.trim());
  const box = $('imgPrev'), im = box.querySelector('img');
  if (!u) { box.classList.remove('show'); im.removeAttribute('src'); return; }
  im.onload = () => box.classList.add('show');
  im.onerror = () => box.classList.remove('show');
  im.src = u;
}
F.image.addEventListener('input', previewImage);

function addLinkRow(url = '', label = '') {
  const row = el('div', { className: 'linkrow-edit extra' });
  const u = el('input', { type: 'url', placeholder: 'https://…', autocomplete: 'off', autocapitalize: 'off', value: url });
  u.setAttribute('aria-label', 'Another link');
  const l = el('input', { placeholder: 'Label (optional)', maxLength: 30, autocomplete: 'off', value: label });
  l.setAttribute('aria-label', 'Label for this link');
  const x = el('button', { type: 'button', className: 'x', textContent: '✕' });
  x.setAttribute('aria-label', 'Remove this link');
  x.addEventListener('click', () => { row.remove(); syncAddLink(); });
  row.append(u, l, x);
  $('extraLinks').append(row);
  syncAddLink();
  return u;
}
function syncAddLink() { $('addLink').hidden = $('extraLinks').children.length + 1 >= MAX_LINKS; }
$('addLink').addEventListener('click', () => addLinkRow().focus());

// The links typed into the editor, as { url, urlLabel, links } (bad or duplicate links dropped,
// the first good one becomes the main link).
function readLinks() {
  const rows = [{ url: F.url.value, label: F.urlLabel.value },
    ...[...$('extraLinks').children].map((r) => ({ url: r.children[0].value, label: r.children[1].value }))];
  const seen = new Set(), good = [];
  for (const r of rows) {
    const href = safeUrl(r.url.trim());
    if (!href || seen.has(href)) continue;
    seen.add(href);
    good.push({ url: r.url.trim(), label: r.label.trim() });
  }
  const [first, ...rest] = good.slice(0, MAX_LINKS);
  return {
    url: first ? first.url : '',
    urlLabel: first ? first.label : '',
    links: rest.length ? rest : null,   // null removes the field in Firebase
  };
}

function openEditor(it) {
  editingId = it ? it.id : null;
  $('editHeading').textContent = it ? 'Edit wish' : 'Add a wish';
  form.reset();
  $('extraLinks').replaceChildren();
  F.title.value = it?.title || '';
  F.url.value = it?.url || '';
  F.urlLabel.value = it?.urlLabel || '';
  for (const l of Object.values(it?.links || {})) if (l) addLinkRow(l.url || '', l.label || '');
  syncAddLink();
  F.price.value = it?.price || '';
  setupCategoryField(it);
  F.idea.checked = !!it?.idea;
  F.image.value = it?.image || '';
  F.notes.value = it?.notes || '';
  F.rank.value = rankOf(it || {});
  F.pin.value = it?.pin ? String(it.pin) : '';
  previewImage();
  dlg.showModal();
  focusOnDesktop(F.title);
}

$('addBtn').addEventListener('click', () => openEditor(null));
$('editCancel').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

// The category dropdown: every category, plus "New category…". New wishes get a guess from
// what's typed so far; people can always change it.
let catTouched = false, catDefault = '', guessShown = false, guessTimer = 0;
function fillCatSelect(selected) {
  const sel = F.category;
  sel.replaceChildren();
  const ph = new Option('Choose a category…', '', true, true); ph.disabled = true; sel.append(ph);
  for (const c of CATS) sel.append(new Option(c.label, c.key));
  sel.append(new Option('＋ New category…', '__new'));
  sel.value = selected || '';
}
function showCatHint(text) { const h = $('catHint'); h.textContent = text || ''; h.hidden = !text; }
function setupCategoryField(it) {
  refreshCats();
  catTouched = false; guessShown = false; showCatHint('');
  catDefault = it ? catOf(it) : (filter !== 'all' && CAT_LABEL[filter] ? filter : (CATS.length === 1 ? 'misc' : ''));   // only Misc: don't make them pick
  fillCatSelect(catDefault);
  $('newCatRow').hidden = true; F.newCat.required = false; F.newCat.value = '';
}
function autoGuess() {
  if (catTouched || editingId) return;
  const extra = [...$('extraLinks').children].map((r) => ({ url: r.children[0].value, label: r.children[1].value }));
  const key = guessCategory({ title: F.title.value, notes: F.notes.value, url: F.url.value, urlLabel: F.urlLabel.value, links: extra });
  if (key && CAT_LABEL[key]) {
    F.category.value = key; guessShown = true;
    showCatHint(`Picked ${CAT_LABEL[key]} for you. Change it if that's wrong.`);
  } else if (guessShown) {
    F.category.value = catDefault; guessShown = false; showCatHint('');
  }
}
form.addEventListener('input', (e) => {
  if (['title', 'url', 'urlLabel', 'notes'].includes(e.target.name) || e.target.closest('#extraLinks')) {
    clearTimeout(guessTimer); guessTimer = setTimeout(autoGuess, 200);
  }
});
F.category.addEventListener('change', () => {
  catTouched = true; showCatHint('');
  const isNew = F.category.value === '__new';
  $('newCatRow').hidden = !isNew; F.newCat.required = isNew;
  if (isNew) F.newCat.focus();
});

// Make a new category if asked (reusing one with the same name), and return the key to save.
async function resolveCategory() {
  const v = F.category.value;
  if (v !== '__new') return v;
  const label = F.newCat.value.trim().replace(/\s+/g, ' ');
  const fail = (msg) => Object.assign(new Error(msg), { userMessage: msg });
  if (!label) throw fail('Type a name for the new category.');
  const norm = label.toLowerCase();
  const hit = CATS.find((c) => c.label.toLowerCase() === norm || (c.short || '').toLowerCase() === norm);
  if (hit) return hit.key;
  if (CATS.length - 1 >= MAX_CATS) throw fail(`That's already ${MAX_CATS} categories. Reuse one of them for now.`);
  const taken = new Set(CATS.map((c) => c.key));
  const base = slugify(label) || 'category';
  let key = base, n = 2;
  while (taken.has(key)) key = `${base}-${n++}`;
  await set(dbRef(`profile/categories/${key}`), { label: label.slice(0, 24), at: Date.now() });
  return key;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = F.title.value.trim();
  if (!title) return;
  const save = form.querySelector('[type=submit]');
  save.disabled = true;
  try {
    const category = await resolveCategory();
    const data = {
      title,
      ...readLinks(),
      price: F.price.value.trim(),
      category,
      // She chose Misc herself (a new wish, or she changed the dropdown to it): don't offer to move it.
      // Just editing the notes on something already in Misc doesn't count as a choice.
      ...(category === 'misc' && (!editingId || catTouched) ? { catOk: true } : {}),
      image: F.image.value.trim(),
      notes: F.notes.value.trim(),
      rank: F.pin.value && !F.rank.value ? 'must' : F.rank.value,   // a Top 3 pick is at least a Must have
      top: (F.pin.value && !F.rank.value ? 'must' : F.rank.value) === 'must',   // kept so older pages still read it
      pin: F.pin.value ? Number(F.pin.value) : null,
      idea: F.idea.checked,
    };
    // Each Top 3 spot belongs to one wish: move it off whichever wish had it.
    if (data.pin) {
      for (const [id, o] of Object.entries(items)) if (id !== editingId && o && o.pin === data.pin) await update(dbRef(`items/${id}`), { pin: null });
    }
    if (editingId) {
      const before = items[editingId] || {};
      // Any added, removed or changed link counts; reordering or relabeling does not.
      const changed = ['title', 'price', 'image', 'notes'].some((k) => (before[k] || '') !== data[k])
        || linkSet(before) !== linkSet(data);
      await update(dbRef(`items/${editingId}`), changed ? { ...data, updated: serverTimestamp(), updatedBy: me.uid } : data);
    }
    else await set(push(dbRef('items')), { ...data, created: serverTimestamp(), by: me.uid });
    dlg.close();
  } catch (err) {
    alert(err.userMessage || `That didn't save (${err.code || err.message}).`);
  } finally {
    save.disabled = false;
  }
});

// ---------- tidy up categories (owners): move things out of Misc, with a review first ----------
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}
// Items someone chose to keep in Misc (catOk) are never offered again.
// A guess only counts if this list actually has that category.
const guessFor = (it) => { const k = guessCategory(it); return k && CAT_LABEL[k] ? k : null; };
const tidyItems = () => Object.entries(items).map(([id, it]) => ({ id, ...it })).filter((it) => it.title && !it.removed && !it.received && catOf(it) === 'misc' && !it.catOk);

function renderTidy() {
  const panel = $('tidyPanel');
  if (!me || !me.owner) { panel.hidden = true; return; }
  refreshCats();
  const n = tidyItems().filter((it) => guessFor(it)).length;
  panel.hidden = n === 0;
  if (n) $('tidyText').textContent = `${n} thing${n === 1 ? '' : 's'} in Misc`;
}

let tidyRows = [];
function updateTidyCount() {
  const n = tidyRows.filter((r) => r.check.checked && r.sel.value !== 'misc').length;
  $('tidyApply').textContent = n ? `Move ${n} item${n === 1 ? '' : 's'}` : 'Keep all in Misc';
  $('tidyApply').disabled = false;
}
function tidyRow(it, guess) {
  const img = safeUrl(it.image);
  const check = el('input', { type: 'checkbox', checked: !!guess });
  const sel = el('select');
  for (const c of CATS) sel.append(new Option(c.label, c.key));
  sel.value = guess || 'misc';
  const note = el('div', { className: 'tn' });
  const setNote = () => { note.textContent = sel.value === 'misc' ? 'Stays in Misc' : `Misc → ${CAT_LABEL[sel.value]}`; };
  setNote();
  sel.addEventListener('change', () => { check.checked = sel.value !== 'misc'; setNote(); updateTidyCount(); });
  check.addEventListener('change', updateTidyCount);
  tidyRows.push({ id: it.id, check, sel });
  return el('label', { className: 'trow tidyrow' }, check,
    el('div', { className: 'th' }, img ? el('img', { src: img, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : document.createTextNode(emojiFor(it.title))),
    el('div', { className: 'tx' }, el('div', { className: 'tt', textContent: it.title }), note), sel);
}
$('tidyBtn').addEventListener('click', () => {
  refreshCats();
  const all = tidyItems().map((it) => ({ it, guess: guessFor(it) }));
  const list = $('tidyList');
  list.replaceChildren(); tidyRows = [];
  for (const { it, guess } of all.filter((x) => x.guess)) list.append(tidyRow(it, guess));
  const unsure = all.filter((x) => !x.guess);
  if (unsure.length) list.append(el('div', { className: 'tidyhead', textContent: "Couldn't tell. Pick one if you like." }));
  for (const { it } of unsure) list.append(tidyRow(it, null));
  updateTidyCount();
  $('tidyDlg').showModal();
});
$('tidyCancel').addEventListener('click', () => $('tidyDlg').close());
$('tidyDlg').addEventListener('click', (e) => { if (e.target === $('tidyDlg')) $('tidyDlg').close(); });
$('tidyApply').addEventListener('click', async () => {
  // Only the category (and the "keep it here" flag) change, so nobody gets an "Updated since you picked this" notice.
  const updates = {};
  let moved = 0;
  for (const r of tidyRows) {
    if (r.check.checked && r.sel.value !== 'misc') { updates[`${r.id}/category`] = r.sel.value; moved++; }
    else updates[`${r.id}/catOk`] = true;   // she looked at it and chose to leave it: don't ask again
  }
  if (!Object.keys(updates).length) return;
  const b = $('tidyApply'); b.disabled = true;
  try {
    await update(dbRef('items'), updates); $('tidyDlg').close();
    toast(moved ? `Moved ${moved} item${moved === 1 ? '' : 's'} ✓` : 'Okay, leaving everything in Misc ✓');
  } catch (err) { alert(`That didn't save (${err.code || err.message}).`); b.disabled = false; }
});
// "Keep as is": the offered moves are all declined in one tap.
$('tidyKeep').addEventListener('click', async () => {
  const updates = {};
  for (const it of tidyItems()) updates[`${it.id}/catOk`] = true;
  if (!Object.keys(updates).length) return;
  const b = $('tidyKeep'); b.disabled = true;
  try { await update(dbRef('items'), updates); toast('Okay, leaving them in Misc ✓'); }
  catch (err) { alert(`That didn't save (${err.code || err.message}).`); }
  finally { b.disabled = false; }
});

// ---------- sizes & favorites ----------

let aboutTab = 'sizes';
const aboutHas = () => {
  const text = (profile && profile.text || '').trim();
  const answered = FAV_Q.filter((q) => favText(q.key));
  return { text, answered, sizes: !!text || !!(me && me.owner), fav: answered.length > 0 || !!(me && me.owner) };
};
function setAboutTab(t) {
  const has = aboutHas();
  if (t === 'fav' && !has.fav) t = 'sizes';
  if (t === 'sizes' && !has.sizes) t = 'fav';
  aboutTab = t;
  $('paneSizes').hidden = t !== 'sizes'; $('paneFav').hidden = t !== 'fav';
  $('tabSizes').setAttribute('aria-pressed', String(t === 'sizes')); $('tabFav').setAttribute('aria-pressed', String(t === 'fav'));
  $('profileEdit').hidden = !(me && me.owner && t === 'sizes');
  if (t === 'fav') renderFavList();
}

// One card for both: sizes (a text list the owners edit) and favorites (her daily answers).
function renderProfile() {
  const card = $('profileCard');
  const has = me && profile ? aboutHas() : null;
  if (!has || !(has.sizes || has.fav)) { card.hidden = true; return; }
  card.hidden = false;
  const rows = has.text ? has.text.split('\n').map((l) => l.trim()).filter(Boolean) : [];
  const labels = rows.map((l) => (l.indexOf(':') > 0 ? l.slice(0, l.indexOf(':')) : l).trim());
  const n = has.answered.length;
  $('sizesPreview').textContent = rows.length && n ? `${labels.slice(0, 3).join(', ')} · ${n} favorite${n === 1 ? '' : 's'}`
    : rows.length ? labels.join(', ')
    : n ? has.answered.slice(0, 3).map((q) => `${q.label}: ${favText(q.key)}`).join(' · ')
    : 'Not filled in yet. Tap to add.';
  $('profileRows').replaceChildren(...(rows.length ? rows.flatMap((line) => {
    const i = line.indexOf(':');
    return i > 0
      ? [el('dt', { textContent: line.slice(0, i).trim() }), el('dd', { textContent: line.slice(i + 1).trim() })]
      : [el('dd', { className: 'full', textContent: line })];
  }) : [el('dd', { className: 'full muted', textContent: 'Add sizes, colors and favorites so people can shop with confidence.' })]));
  $('favCount').textContent = n ? `(${n})` : '';
  $('sizesTabs').hidden = !(has.sizes && has.fav);   // family see just the tab that has something
  if (sizesDlg.open) setAboutTab(aboutTab);
}
const sizesDlg = $('sizesDlg');
$('profileCard').addEventListener('click', () => {
  favEditing = null;
  const has = aboutHas();
  setAboutTab(has.text || !has.fav ? 'sizes' : 'fav');
  sizesDlg.showModal();
});
$('sizesTabs').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) { favEditing = null; setAboutTab(t.dataset.tab); } });
$('sizesClose').addEventListener('click', () => sizesDlg.close());
sizesDlg.addEventListener('click', (e) => { if (e.target === sizesDlg) sizesDlg.close(); });

const profileDlg = $('profileDlg');
$('profileEdit').addEventListener('click', () => {
  sizesDlg.close();
  $('profileForm').elements.text.value = profile?.text || '';
  profileDlg.showModal();
});
$('profileCancel').addEventListener('click', () => profileDlg.close());
$('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await set(dbRef('profile/text'), e.target.elements.text.value.trim()); profileDlg.close(); }
  catch (err) { alert(`That didn't save (${err.code || err.message}). Have the new database rules been published?`); }
});

// ---------- one-time batches from Lilia (her deck, then links she sends) ----------
// Each batch file adds items and/or updates existing ones by title. An owner taps once to
// apply it; profile/imported/<id> records that it's done so it never runs twice.
const BATCHES = ['deck-2026.json', 'links-2026-11-13.json', 'photos-2026-11-14.json', 'christmas-2026.json'];   // Lilia's one-time imports
const batchCache = {};
async function loadBatch(file) {
  if (!batchCache[file]) batchCache[file] = fetch(file, { cache: 'no-store' }).then((r) => r.json());
  return batchCache[file];
}
let pendingBatch = null;

async function renderImport() {
  const panel = $('importPanel');
  if (!(me && me.owner) || (!profile && !profileDenied)) { panel.hidden = true; return; }
  if (profileDenied) {
    panel.hidden = false;
    $('importBtn').disabled = true;
    $('importText').textContent = 'One step first: paste the updated rules into Firebase (Realtime Database → Rules → Publish), then reload this page.';
    return;
  }
  const done = (profile && profile.imported) || {};
  pendingBatch = null;
  for (const file of DBP ? [] : BATCHES) {   // DBP is only known after sign-in, so check it here
    try {
      const b = await loadBatch(file);
      if (!done[b.id]) { pendingBatch = b; break; }
    } catch (e) { /* a missing batch file just gets skipped */ }
  }
  panel.hidden = !pendingBatch;
  $('importBtn').disabled = false;
  if (!pendingBatch) return;
  $('importTitle').textContent = pendingBatch.title || `${LIST.name}'s birthday deck is ready`;
  $('importText').textContent = pendingBatch.blurb || (me.surprise
    ? 'Everything from your slides, with your photos, sorted into your sections. Your sizes and favorites go in the card at the top.'
    : 'Everything from her slides, with her photos, sorted into her sections, plus her sizes and favorites.');
}

$('importBtn').addEventListener('click', async () => {
  const b = $('importBtn');
  const batch = pendingBatch;
  if (!batch) return;
  b.disabled = true;
  try {
    // Mark it first so a second tap (or a second device) can't apply it twice.
    await set(dbRef(`profile/imported/${batch.id}`), true);
    if (batch.profile && !(profile && profile.text)) await set(dbRef('profile/text'), batch.profile);
    // Photo names are 'name' (birthday deck folder) or 'folder/name'.
    const img = (name) => (name ? new URL(`/wishlist/img/${name.includes('/') ? name : `deck/${name}`}.jpg`, location.origin).href : '');
    const live = Object.entries(items).filter(([, it]) => it && !it.removed);
    const missed = [];
    for (const u of batch.updates || []) {
      const hit = live.find(([, it]) => (it.title || '').trim().toLowerCase() === u.match.trim().toLowerCase());
      if (!hit) { missed.push(u.match); continue; }
      const patch = { ...u.set };
      if (patch.image) patch.image = img(patch.image);
      // Only flag "updated since you picked this" when something a buyer relies on changed.
      const matters = ['title', 'url', 'links', 'price', 'notes'].some((k) => k in patch);
      await update(dbRef(`items/${hit[0]}`), matters ? { ...patch, updated: serverTimestamp(), updatedBy: me.uid } : patch);
    }
    const list = batch.items || [];
    const base = Date.now();
    await Promise.all(list.map((d, i) => set(push(dbRef('items')), {
      title: d.title,
      url: d.url || '',
      ...(d.urlLabel ? { urlLabel: d.urlLabel } : {}),
      ...(d.links && d.links.length ? { links: d.links } : {}),
      price: d.price || '',
      notes: d.notes || '',
      category: d.category || 'misc',
      idea: !!d.idea,
      rank: d.rank || (d.top ? 'must' : ''),
      top: (d.rank || (d.top ? 'must' : '')) === 'must',
      occasion: d.occasion || 'anytime',
      image: img(d.image),
      created: base + (list.length - i),
      by: me.uid,
    })));
    if (missed.length) alert(`Added everything, but couldn't find ${missed.map((m) => `“${m}”`).join(', ')} on the list to update. It may have been renamed or deleted.`);
  } catch (err) {
    alert(`That didn't work (${err.code || err.message}). Make sure the new database rules are published, then try again.`);
  } finally {
    b.disabled = false;
  }
});

// ---------- who can see the list ----------

// Access is managed on the home page (see /gate.js).
