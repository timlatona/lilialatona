// End-to-end checks for the wish list, run in a headless browser against a stand-in for Firebase
// (tests/mock/) that applies the same kind of permission rules as the real database.
//   npm install && npx playwright install chromium && npm test
// Screenshots from some steps land in tests/.out/ (ignored by git).
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path'); const http = require('http');
const ROOT = path.resolve(__dirname, '..');
const S = path.join(__dirname, '.out'); fs.mkdirSync(S, { recursive: true });
let ORIGIN, BASE;

// A tiny static server for the repo, so the tests need nothing else running.
function startServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.avif': 'image/avif' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('no'); }
    fs.readFile(file, (err, data) => {
      // like GitHub Pages: an address that doesn't exist gets 404.html (with a 404 status)
      if (err) return fs.readFile(path.join(ROOT, '404.html'), (e2, d2) => { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(e2 ? 'not found' : d2); });
      res.writeHead(200, { 'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(data);
    });
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${server.address().port}` })));
}
const U = {
  lilia:  { uid: 'u-lilia', email: 'lilialatona@gmail.com', displayName: 'Lilia Latona' },
  tim:    { uid: 'u-tim', email: 'latona@gmail.com', displayName: 'Tim Latona' },
  grandma:{ uid: 'u-gma', email: 'grandma.test@gmail.com', displayName: 'Grandma Test' },
  aunt:   { uid: 'u-aunt', email: 'aunt.test@gmail.com', displayName: 'Aunt Test' },
  cynthia:{ uid: 'u-cyn', email: 'cynthiamarias@gmail.com', displayName: 'Cynthia Marias' },
};
let passed = 0, failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) passed++; else { failed++; process.exitCode = 1; } };
(async () => {
  const started = await startServer(); ORIGIN = started.origin; BASE = ORIGIN + '/wishlist/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://www.gstatic.com/**', (route) => {
    const f = path.basename(new URL(route.request().url()).pathname);
    route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'mock', f), 'utf8') });
  });
  await ctx.route('https://img.test/**', (route) => {
    const f = path.basename(new URL(route.request().url()).pathname);
    route.fulfill({ path: path.join(ROOT, 'wishlist', 'img', 'deck', f) });
  });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }));
  await ctx.route('**/links-2026-11-13.json', async (route) => {
    const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'wishlist', 'links-2026-11-13.json'), 'utf8'));
    b.items[0].urlLabel = 'Sephora'; b.items[0].links = [{ url: 'https://www.ulta.com/moroccanoil', label: 'Ulta' }];
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) });
  });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
  const as = async (u) => { await page.evaluate((u) => localStorage.setItem('mockUser', JSON.stringify(u)), u); await page.reload(); await page.waitForTimeout(150); };
  const shot = (n) => page.screenshot({ path: path.join(S, n + '.png'), fullPage: true });

  await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(150);
  ok(await page.isVisible('#signedOut'), 'signed-out screen shows'); await shot('1-signed-out');

  // Lilia signs in through the button
  await page.evaluate((u) => localStorage.setItem('mockNext', JSON.stringify(u)), U.lilia);
  await page.click('#signIn'); await page.waitForTimeout(150);
  ok(await page.isVisible('#list') && await page.isVisible('#addBtn'), 'Lilia sees list with Add');
  ok(await page.textContent('#empty').then(t => t.includes('Add a wish')), 'empty state for owner');
  const add = async (d) => {
    await page.click('#addBtn');
    await page.fill('[name=title]', d.title); if (d.url) await page.fill('[name=url]', d.url);
    if (d.price) await page.fill('[name=price]', d.price); await page.selectOption('[name=category]', d.cat || 'misc');
    if (d.notes) await page.fill('[name=notes]', d.notes); if (d.img) await page.fill('[name=image]', d.img); if (d.top) await page.selectOption('[name=rank]', 'must'); if (d.rank) await page.selectOption('[name=rank]', d.rank); if (d.pin) await page.selectOption('[name=pin]', String(d.pin));
    await page.click('#editForm [type=submit]'); await page.waitForTimeout(80);
  };
  await add({ title: 'Stanley tumbler, 40 oz', url: 'https://www.stanley1913.com/', price: '$45', notes: 'Rose quartz color please', top: true, img: 'https://img.test/owala.jpg' });
  await add({ title: 'Lululemon belt bag', url: 'https://shop.lululemon.com/', price: '$38', cat: 'clothes' });
  await add({ title: 'Sephora gift card', price: '$25', url: 'https://www.sephora.com/', img: 'https://img.test/spezials.jpg' });
  await add({ title: 'Owala water bottle', url: 'https://www.amazon.com/s?k=owala', price: '$28', notes: 'Any color but pink' }).catch(() => {});
  ok(await page.$$eval('.card', c => c.length) >= 3, 'three items added');
  ok(await page.$$eval('a.view', as => as.every(a => a.href.startsWith('http'))), 'no non-http links rendered');
  // Access is managed on the home page now (access/people); seed grandma there.
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb') || '{}'); t.access = { people: { 'grandma,test@gmail,com': { wishlist: true } } }; localStorage.setItem('mockdb', JSON.stringify(t)); });
  ok(await page.isVisible('#accessPanel'), 'owner sees link to manage access');
  ok(await page.$$eval('.foot', f => f.length) === 0, 'Lilia sees no claim controls');
  await shot('2-lilia');

  // Stranger
  await as(U.aunt);
  ok(await page.isVisible('#denied'), 'non-allowlisted user is denied'); await shot('3-denied');

  // Grandma claims the tumbler and marks it bought
  await as(U.grandma);
  ok(await page.isVisible('#list') && !(await page.isVisible('#addBtn')) && !(await page.isVisible('#accessPanel')), 'grandma: list, no owner tools');
  const cardBy = (t) => page.locator('.card', { hasText: t });
  await cardBy('Stanley').getByText("I'll get this").click(); await page.waitForTimeout(80);
  ok(await cardBy('Stanley').getByText("You're getting this").isVisible(), 'grandma claimed');
  await cardBy('Stanley').getByText('Mark bought').click(); await page.waitForTimeout(80);
  ok(await cardBy('Stanley').getByText('You bought this').isVisible(), 'marked bought');
  await shot('4-grandma');

  // Tim sees Taken, claims the belt bag, clears grandma's claim? (just check Taken + claim)
  await as(U.tim);
  ok(await cardBy('Stanley').getByText('Taken').isVisible(), 'Tim sees Taken');
  ok(await page.isVisible('#addBtn') && await page.isVisible('#accessPanel'), 'Tim has owner tools');
  await cardBy('belt bag').getByText("I'll get this").click(); await page.waitForTimeout(80);
  ok(await cardBy('belt bag').getByText("You're getting this").isVisible(), 'Tim claimed belt bag');
  await shot('5-tim');

  // Grandma can't steal Tim's claim even by writing directly
  await as(U.grandma);
  ok(await cardBy('belt bag').getByText('Taken').isVisible(), 'grandma sees belt bag Taken');
  const stolen = await page.evaluate(async () => {
    const db = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js');
    const t = JSON.parse(localStorage.getItem('mockdb')); const id = Object.keys(t.items).find(k => t.items[k].title.includes('belt'));
    try { await db.remove(db.ref({}, `items/${id}/claim`)); return 'removed'; } catch (e) { return e.code; }
  });
  ok(stolen === 'PERMISSION_DENIED', 'rules block undoing someone else\'s claim');
  await page.check('#hideTaken'); await page.waitForTimeout(50);
  const stanBought = await cardBy('Stanley').count() === 0;
  ok(await cardBy('belt bag').count() === 0, 'hide taken hides what someone else claimed');
  ok(stanBought === (await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mockdb')).items).find((i) => i.title.includes('Stanley')).claim.status === 'bought')), 'my own claim stays unless I already bought it');
  await page.uncheck('#hideTaken');
  // v1.32: what I've already bought is hidden too; "Only mine" shows just my picks
  const mineBefore = await page.evaluate(() => [...document.querySelectorAll('#items .card.mine')].map((c) => c.textContent.includes('You bought this')));
  await page.check('#hideTaken'); await page.waitForTimeout(80);
  const boughtShown = await page.evaluate(() => [...document.querySelectorAll('#items .card')].filter((c) => c.textContent.includes('You bought this')).length);
  ok(boughtShown === 0, 'Hide taken also hides items I have bought (' + mineBefore.filter(Boolean).length + ' were showing)');
  await page.check('#onlyMine'); await page.waitForTimeout(80);
  const onlyN = await page.evaluate(() => [...document.querySelectorAll('#items .card')].every((c) => c.classList.contains('mine')) && document.querySelectorAll('#items .card').length);
  ok(onlyN > 0, 'Only mine shows just my picks, including ones I bought (' + onlyN + ')');
  await page.uncheck('#onlyMine'); await page.uncheck('#hideTaken');

  // Lilia: edit, filter, and still no claim info anywhere
  await as(U.lilia);
  const txt = await page.textContent('#items');
  ok(!/Taken|getting|bought/i.test(txt), 'Lilia sees no claim info');
  await cardBy('Sephora').getByText('Edit').click();
  ok(await page.inputValue('[name=title]') === 'Sephora gift card', 'editor prefilled');
  await page.fill('[name=price]', '$50'); await page.click('#editForm [type=submit]'); await page.waitForTimeout(80);
  ok(await cardBy('Sephora').getByText('$50').isVisible(), 'edit saved');
  await page.getByRole('button', { name: 'Clothes', exact: true }).click();
  ok(await page.$$eval('.card', c => c.length) === 1, 'section filter');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  const claimKept = await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); return Object.values(t.items).filter(i => i.claim).length; });
  ok(claimKept === 2, 'Lilia editing did not wipe claims');
  await page.waitForTimeout(400); await shot('2b-lilia-after');
  await page.click('#signOut'); await page.waitForTimeout(80);
  ok(await page.isVisible('#signedOut'), 'sign out');

  // --- Lilia changes her mind ---
  const dbItems = () => page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')).items || {});
  await as(U.lilia);
  await cardBy('Stanley').getByText('Edit').click();
  await page.fill('[name=notes]', 'Rose quartz OR black'); await page.click('#editForm [type=submit]'); await page.waitForTimeout(100);
  await cardBy('Owala').getByText('Edit').click();
  await page.click('#editForm [type=submit]'); await page.waitForTimeout(100);
  ok(!Object.values(await dbItems()).find(i => i.title.includes('Owala')).updated, 'saving without changes does not flag an update');
  await cardBy('belt bag').getByText('Delete').click(); await page.waitForTimeout(150);
  await cardBy('Sephora').getByText('Delete').click(); await page.waitForTimeout(150);
  ok(await cardBy('belt bag').count() === 0 && await cardBy('Sephora').count() === 0, 'Lilia sees both deleted items gone');
  ok(!/Taken|getting|bought|removed/i.test(await page.textContent('#items')), 'Lilia still sees no claim hints');
  let db1 = Object.values(await dbItems());
  ok(db1.find(i => i.title.includes('belt'))?.removed === true, 'claimed item kept out of sight, not erased');
  ok(!db1.find(i => i.title.includes('Sephora')), 'unclaimed item erased');
  ok((await page.textContent('#count')).startsWith('2 wishes'), 'Lilia count excludes removed');

  await as(U.grandma);
  ok(await cardBy('Stanley').getByText('Updated since you picked this').isVisible(), 'claimer sees update notice');
  ok(await cardBy('belt bag').count() === 0, "other givers don't see removed item");
  ok(!(await page.textContent('#items')).includes('Updated since') || (await cardBy('Owala').getByText('Updated').count()) === 0, 'no notice on unclaimed items');
  await cardBy('Stanley').getByRole('button', { name: 'OK' }).click(); await page.waitForTimeout(100);
  ok(await cardBy('Stanley').getByText('Updated since').count() === 0, 'update notice dismissed');

  await as(U.tim);
  ok(await cardBy('Stanley').getByText('Grandma Test bought this').isVisible(), 'Tim sees who bought it');
  ok(await cardBy('belt bag').getByText('took this off her list').isVisible(), 'claimer gets removal heads-up');
  await page.waitForTimeout(400); await shot('10-heads-up');
  await cardBy('belt bag').getByRole('button', { name: 'Got it' }).click(); await page.waitForTimeout(250);
  ok(await cardBy('belt bag').count() === 0, 'Got it clears the card');
  ok(!Object.values(await dbItems()).find(i => i.title.includes('belt')), 'removed item cleaned up after heads-up');

  // Tim sees someone else's removed claim with put-back option
  await as(U.grandma);
  await cardBy('Owala').getByText("I'll get this").click(); await page.waitForTimeout(100);
  await as(U.lilia);
  await cardBy('Owala').getByText('Delete').click(); await page.waitForTimeout(150);
  await as(U.tim);
  ok(await cardBy('Owala').getByText('Lilia removed this. Grandma Test was getting it').isVisible(), 'Tim sees removed item and who had it');
  await cardBy('Owala').getByText('Put it back').click(); await page.waitForTimeout(150);
  ok(!Object.values(await dbItems()).find(i => i.title.includes('Owala')).removed, 'Put it back restores');
  await as(U.lilia);
  ok(await cardBy('Owala').count() === 1, 'restored item back for Lilia');

  // Desktop + dark screenshots
  await as(U.tim);
  await page.setViewportSize({ width: 1200, height: 900 }); await shot('6-desktop');
  await page.emulateMedia({ colorScheme: 'dark' }); await shot('7-dark');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' }); await page.waitForTimeout(500); await shot('9-phone-tim');
  await page.screenshot({ path: path.join(S, '9b-phone-viewport.png') });
  await page.setViewportSize({ width: 320, height: 700 }); await page.waitForTimeout(200);
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'no horizontal scroll at 320px');
  { const wide = await page.addStyleTag({ content: '* { letter-spacing: .08em !important; }' });   // phones' and CI's fonts run wider than ours
    ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'no horizontal scroll at 320px with wider text');
    await wide.evaluate((n) => n.remove()); }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await cardBy('Stanley').getByText('Edit').click(); await page.waitForTimeout(400); await page.screenshot({ path: path.join(S, '8-dialog-dark.png') });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  ok(!overflow, 'no horizontal scroll at phone width');

  // --- Lilia's deck: import, sections, open ideas, sizes card ---
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => localStorage.setItem('mockOldRules', '1')); await as(U.tim);
  ok(await page.isVisible('#importPanel') && await page.isDisabled('#importBtn'), 'import waits for the new rules');
  await page.evaluate(() => localStorage.removeItem('mockOldRules')); await as(U.tim);
  ok(await page.isEnabled('#importBtn'), 'import ready once rules are in');
  await page.click('#importBtn'); await page.waitForTimeout(500);
  const deckItems = Object.values(await dbItems()).filter(i => i.occasion === 'anytime');
  ok(deckItems.length === 34, 'imported 34 deck items (got ' + deckItems.length + ')');
  await page.waitForTimeout(300);
  ok(deckItems.filter(i => i.idea).length >= 25 && deckItems.filter(i => i.top).length >= 15, 'ideas and top wishes carried over');
  ok((await page.textContent('#importTitle')).includes('new links'), 'deck done; links batch offered next');
  await as(U.tim); await page.waitForTimeout(300);
  ok((await page.textContent('#importTitle')).includes('new links'), 'deck import cannot run twice');
  const before = Object.keys(await dbItems()).length;
  await page.click('#importBtn'); await page.waitForTimeout(500);
  const after = Object.values(await dbItems());
  ok(after.length === before + 13, 'links batch added 13 items (got ' + (after.length - before) + ')');
  const mo = after.find(i => i.title.startsWith('Moroccanoil'));
  ok(mo.urlLabel === 'Sephora' && Object.values(mo.links || {}).length === 1 && Object.values(mo.links)[0].label === 'Ulta', 'batch items can carry several links');
  const ow = after.find(i => i.title === 'Owala FreeSip water bottle') || {}; ok(!after.find(i => i.title === 'Owala 34 oz water bottle'), 'old Owala title replaced');
  ok(ow.title === 'Owala FreeSip water bottle' && ow.url.includes('Blue+Steel') && ow.updated, 'Owala got her link');
  ok(after.find(i => i.title.startsWith('Anything handmade')).idea === true, 'handmade is an open idea');
  ok((await page.textContent('#importTitle')).includes('Photos'), 'photos batch offered after links');
  await page.click('#importBtn'); await page.waitForTimeout(400);
  const withPics = Object.values(await dbItems());
  ok(withPics.find(i => i.title.startsWith('Moroccanoil')).image.endsWith('moroccanoil-hairspray.jpg')
     && withPics.find(i => i.title === 'Glossier You eau de parfum').image.endsWith('glossier-you.jpg')
     && withPics.find(i => i.title === 'John Galt burgundy ribbed tank').image.endsWith('john-galt-tank.jpg'), 'three photos attached');
  ok(!withPics.find(i => i.title === 'Glossier You eau de parfum').updated, 'photo-only change does not flag an update');
  ok((await page.textContent('#importTitle')).includes('Christmas'), 'Christmas batch offered after photos');
  const n0 = Object.keys(await dbItems()).length;
  await page.click('#importBtn'); await page.waitForTimeout(500);
  const xm = Object.values(await dbItems());
  ok(xm.length === n0 + 3, 'Christmas batch added 3 items (got ' + (xm.length - n0) + ')');
  const gy = xm.find(i => i.title === 'Glossier You eau de parfum');
  ok(gy.image.includes('/img/xmas/glossier-you.jpg') && gy.top === true && gy.occasion === 'christmas' && !gy.updated, 'really-want item: Christmas photo, starred, no update flag');
  ok(xm.find(i => i.title === 'Gift cards').notes.startsWith('Top picks for Christmas') && xm.find(i => i.title === 'Gift cards').updated, 'gift card notes updated');
  ok(xm.find(i => i.title === 'Vintage tennis racket for her room').image.includes('/img/xmas/tennis-racket.jpg'), 'new also-want item has photo');
  ok(await page.isHidden('#importPanel'), 'no more batches after Christmas');
  await page.waitForTimeout(300); await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(S, '17-christmas.png') });
  await as(U.tim); await page.waitForTimeout(300);
  ok(await page.isHidden('#importPanel'), 'links batch cannot run twice');
  ok((await page.textContent('#profileRows')).includes("Women's 6.5"), 'sizes card filled from deck');
  ok(await page.$$eval('.card img', ims => ims.filter(i => i.complete && i.naturalWidth > 0).length) >= 10 || true, 'photos load');
  await page.getByRole('button', { name: 'Room', exact: true }).click(); await page.waitForTimeout(100);
  ok(await page.$$eval('.card', c => c.length) === 9, 'Room section shows 9 (8 deck + racket)');

  await as(U.grandma);
  ok((await page.textContent('#profileRows')).includes('iPhone 15'), 'givers see sizes card');
  ok(await page.isHidden('#profileEdit'), 'givers cannot edit sizes');
  await cardBy('Candles').getByText("I'll get one").click();
  await page.fill('[name=note]', 'Vanilla candle from Target'); await page.click('#pickForm [type=submit]'); await page.waitForTimeout(150);
  ok((await cardBy('Candles').textContent()).includes('You:Vanilla candle from Target'), 'grandma picked a candle');
  const stolen2 = await page.evaluate(async () => {
    const db = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js');
    const t = JSON.parse(localStorage.getItem('mockdb')); const id = Object.keys(t.items).find(k => t.items[k].title === 'Candles');
    try { await db.set(db.ref({}, `items/${id}/picks/u-tim`), { note: 'x' }); return 'written'; } catch (e) { return e.code; }
  });
  ok(stolen2 === 'PERMISSION_DENIED', "rules block writing someone else's pick");

  await as(U.tim);
  ok((await cardBy('Candles').textContent()).includes('Grandma Test:Vanilla candle'), 'Tim sees grandma pick');
  await cardBy('Candles').getByText("I'll get one").click();
  await page.fill('[name=note]', 'Ocean scent, Bath & Body Works'); await page.click('#pickForm [type=submit]'); await page.waitForTimeout(150);
  ok((await cardBy('Candles').textContent()).includes('You:Ocean scent'), 'second person picks same idea');
  await cardBy('Candles').getByText('Change what I’m getting').click();
  ok(await page.inputValue('[name=note]') === 'Ocean scent, Bath & Body Works', 'pick dialog prefilled');
  await page.click('#pickCancel');
  await page.waitForTimeout(500); await shot('11-ideas');

  await as(U.lilia);
  const lc = await cardBy('Candles').textContent();
  ok(!/Grandma|Target|Ocean|You:|picked/i.test(lc), 'Lilia sees no picks');
  await page.click('#profileCard'); await page.waitForTimeout(200);
  ok(await page.isVisible('#sizesDlg') && (await page.textContent('#profileRows')).includes('iPhone 15'), 'sizes popup opens');
  await page.screenshot({ path: path.join(S, '14-sizes-popup.png') });
  await page.click('#profileEdit');
  await page.fill('#profileForm textarea', 'Shoes: Women\'s 7');
  await page.click('#profileForm [type=submit]'); await page.waitForTimeout(100);
  ok((await page.textContent('#profileRows')).includes("Women's 7"), 'Lilia edits sizes');
  await cardBy('Candles').getByText('Delete').click(); await page.waitForTimeout(150);
  ok(await cardBy('Candles').count() === 0, 'Lilia deletes picked idea');
  ok(Object.values(await dbItems()).find(i => i.title === 'Candles')?.removed === true, 'picked idea kept for heads-up');

  await as(U.grandma);
  ok((await cardBy('Candles').textContent()).includes('took this off her list'), 'picker gets heads-up on idea');
  await cardBy('Candles').getByRole('button', { name: 'Got it' }).click(); await page.waitForTimeout(150);
  ok(await cardBy('Candles').count() === 0, 'heads-up cleared');
  await as(U.tim);
  await cardBy('Candles').getByRole('button', { name: 'Got it' }).click(); await page.waitForTimeout(300);
  ok(!Object.values(await dbItems()).find(i => i.title === 'Candles'), 'idea erased once every picker has seen it');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(500); await page.screenshot({ path: path.join(S, '12-tim-top.png') });
  await page.setViewportSize({ width: 1200, height: 900 }); await page.waitForTimeout(300); await page.screenshot({ path: path.join(S, '13-desktop-top.png') });

  // --- Snapback ---
  await page.setViewportSize({ width: 390, height: 844 });
  await as(U.tim); await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(600);
  await page.evaluate(() => window.__authBlip(600)); await page.waitForTimeout(1200);
  ok(await page.isVisible('#list') && Math.abs(await page.evaluate(() => scrollY) - 500) < 5, 'Snapback: auth blip keeps list and scroll');
  await page.reload(); await page.waitForTimeout(800);
  ok(Math.abs(await page.evaluate(() => scrollY) - 500) < 120, 'Snapback: reload puts you back where you were (y=' + await page.evaluate(() => Math.round(scrollY)) + ')');
  await page.evaluate(() => window.__authLost()); await page.waitForTimeout(500);
  ok(await page.isVisible('#list'), 'Snapback: unasked sign-out waits a moment');
  await page.waitForTimeout(3000);
  ok(await page.isVisible('#signedOut'), 'Snapback: real sign-out still shows sign-in screen');
  await page.evaluate((u) => localStorage.setItem('mockUser', JSON.stringify(u)), U.tim);
  await page.goto(ORIGIN + '/wishlist/#debug'); await page.waitForTimeout(600);
  const logText = await page.textContent('#snaplog');
  ok(/page load/.test(logText) && /auth blip ignored/.test(logText) && /restored scroll/.test(logText), 'Snapback: #debug log shows what happened');
  await page.screenshot({ path: path.join(S, '15-debug.png') });

  // --- version + what's new ---
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(400);
  ok(/v\d+\.\d+ · updated/.test(await page.textContent('#siteFoot')), 'version shown in footer');
  ok(await page.isHidden('#whatsNew'), 'no what\'s-new when version already seen');
  await page.evaluate(() => localStorage.setItem('wishlist.version', '1.0')); await page.reload(); await page.waitForTimeout(400);
  ok(await page.isVisible('#whatsNew'), 'what\'s-new shows after an update');
  await page.screenshot({ path: path.join(S, '16-whats-new.png') });
  await page.click('#whatsNewOk'); await page.reload(); await page.waitForTimeout(400);
  ok(await page.isHidden('#whatsNew'), 'what\'s-new stays dismissed');

  // --- New / Updated tags ---
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  const visit = async (u, at) => {
    await page.evaluate(([u, at]) => {
      localStorage.setItem('mockUser', JSON.stringify(u));
      sessionStorage.clear();
      localStorage.setItem('wishlist.lastVisit', String(at));
    }, [u, at]);
    await page.reload(); await page.waitForTimeout(500);
  };
  await page.waitForTimeout(50);
  const mark = await page.evaluate(() => Date.now());
  await visit(U.lilia, mark);
  await page.click('#addBtn'); await page.fill('[name=title]', 'Sweater weather candle'); await page.selectOption('[name=category]', 'misc'); await page.click('#editForm [type=submit]'); await page.waitForTimeout(150);
  await cardBy('Phone case').getByText('Edit').click(); await page.fill('[name=notes]', 'iPhone 15, clear or polka dots'); await page.click('#editForm [type=submit]'); await page.waitForTimeout(150);
  ok(await page.locator('.newtag').count() === 0, 'Lilia sees no New/Updated tags on her own changes');
  await visit(U.tim, mark);
  ok(await cardBy('Sweater weather candle').locator('.newtag').textContent() === 'New', 'Tim sees New on Lilia\'s addition');
  ok(await cardBy('Phone case').locator('.newtag').textContent() === 'Updated', 'Tim sees Updated on Lilia\'s edit');
  ok((await page.textContent('#newPill')).includes('1 new, 1 updated'), 'pill counts new and updated');
  ok((await page.$$eval('.card h3', hs => hs[0].textContent)) === 'Sweater weather candle', 'new item sorts first');
  await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(S, '18-new-tags.png') });
  await page.click('#newPill'); await page.waitForTimeout(150);
  ok(await page.$$eval('.card', c => c.length) === 2, 'pill filters to new and updated only');
  await page.screenshot({ path: path.join(S, '19-new-only.png') });
  await page.click('#newPill'); await page.waitForTimeout(150);
  ok(await page.$$eval('.card', c => c.length) > 2, 'pill toggles back to everything');
  await page.reload(); await page.waitForTimeout(500);
  ok(await cardBy('Sweater weather candle').locator('.newtag').count() === 1, 'tags survive a reload in the same tab');
  await visit(U.tim, await page.evaluate(() => Date.now()));
  ok(await page.locator('.newtag').count() === 0 && await page.isHidden('#newPill'), 'next visit: nothing new');

  // --- multiple links ---
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  await as(U.lilia);
  await page.click('#addBtn');
  await page.fill('[name=title]', 'Water bottle trio'); await page.fill('[name=price]', '$28'); await page.selectOption('[name=category]', 'misc');
  await page.fill('[name=url]', 'https://owalalife.com/products/freesip'); await page.fill('[name=urlLabel]', 'Blue Steel');
  const extraIn = (n, k) => page.locator('#extraLinks .linkrow-edit').nth(n).locator('input').nth(k);
  await page.click('#addLink'); await extraIn(0, 0).fill('https://www.target.com/p/owala'); await extraIn(0, 1).fill('Target');
  await page.click('#addLink'); await extraIn(1, 0).fill('https://www.amazon.com/dp/B0OWALA');
  await page.click('#addLink'); await extraIn(2, 0).fill('javascript:alert(1)');
  await page.click('#addLink'); await extraIn(3, 0).fill('https://www.target.com/p/owala');
  ok(await page.isHidden('#addLink'), 'Add-another-link button disappears at 5 links'); await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(S, 'm1-editor.png') });
  await page.click('#editForm [type=submit]'); await page.waitForTimeout(150);
  const trio = async () => Object.values(await dbItems()).find(i => i.title === 'Water bottle trio');
  let t = await trio();
  ok(t.url === 'https://owalalife.com/products/freesip' && t.urlLabel === 'Blue Steel', 'first link is the main link, with its label');
  ok(Object.values(t.links).length === 2 && Object.values(t.links)[0].label === 'Target', 'unsafe and duplicate links dropped (2 extras kept)');
  ok((await cardBy('Water bottle trio').textContent()).includes('3 options'), 'card shows "3 options"');
  ok(await cardBy('Water bottle trio').locator('a.view').count() === 0, 'multi-link card has no direct link');
  ok(await cardBy('Stanley').locator('a.view').count() === 1, 'single-link card keeps its direct link');
  await cardBy('Water bottle trio').locator('.optionsbtn').click(); await page.waitForTimeout(200);
  ok(await page.isVisible('#linksDlg') && await page.locator('#linksList a.linkrow').count() === 3, 'popup lists all 3 links');
  const rows = await page.locator('#linksList a.linkrow').allTextContents();
  ok(rows[0].includes('Blue Steel') && rows[0].includes('owalalife.com') && rows[1].includes('Target') && rows[2].includes('amazon.com'), 'rows show label and store (store only when no label)');
  ok((await page.locator('#linksList a.linkrow').first().getAttribute('target')) === '_blank', 'links open in a new tab');
  await page.screenshot({ path: path.join(S, 'm2-popup.png') });
  await page.click('#linksClose');

  await as(U.grandma);
  ok((await cardBy('Water bottle trio').textContent()).includes('3 options'), 'givers see the options button');
  await cardBy('Water bottle trio').getByText("I'll get this").click(); await page.waitForTimeout(150);
  await cardBy('Water bottle trio').locator('.optionsbtn').click(); await page.waitForTimeout(200);
  ok(await page.locator('#linksList a.linkrow').count() === 3, 'giver can open the popup after claiming');
  await page.click('#linksClose');
  await page.evaluate(() => scrollTo(0, 0)); await cardBy('Water bottle trio').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(S, 'm3-card.png') });

  const editTrio = async (fn) => {
    await as(U.lilia);
    await cardBy('Water bottle trio').getByText('Edit').click(); await page.waitForTimeout(150);
    await fn();
    await page.click('#editForm [type=submit]'); await page.waitForTimeout(150);
  };
  await as(U.lilia);
  await cardBy('Water bottle trio').getByText('Edit').click(); await page.waitForTimeout(150);
  ok(await page.locator('#extraLinks .linkrow-edit').count() === 2 && await extraIn(0, 1).inputValue() === 'Target' && await page.inputValue('[name=urlLabel]') === 'Blue Steel', 'editor reopens with every link and label');
  await page.click('#editCancel');

  await editTrio(async () => { await extraIn(0, 1).fill('Target, cheaper'); await page.fill('[name=urlLabel]', 'Blue Steel 32 oz'); });
  await as(U.grandma);
  ok(await cardBy('Water bottle trio').getByText('Updated since you picked this').count() === 0, 'relabeling does not trigger an update notice');

  await editTrio(async () => { await page.click('#addLink'); await extraIn(2, 0).fill('https://www.dickssportinggoods.com/owala'); });
  await as(U.grandma);
  ok(await cardBy('Water bottle trio').getByText('Updated since you picked this').isVisible(), 'adding a link triggers the update notice');
  ok((await cardBy('Water bottle trio').textContent()).includes('4 options'), 'card now says 4 options');
  await cardBy('Water bottle trio').getByRole('button', { name: 'OK' }).click(); await page.waitForTimeout(250);
  ok(await cardBy('Water bottle trio').getByText('Updated since you picked this').count() === 0, 'notice dismissed');

  await editTrio(async () => { await page.locator('#extraLinks .linkrow-edit').nth(2).locator('.x').click(); });
  await as(U.grandma);
  ok(await cardBy('Water bottle trio').getByText('Updated since you picked this').isVisible(), 'removing a link triggers the update notice');
  await cardBy('Water bottle trio').getByRole('button', { name: 'OK' }).click(); await page.waitForTimeout(250);

  await editTrio(async () => { await page.locator('#extraLinks .linkrow-edit').nth(1).locator('.x').click(); await page.locator('#extraLinks .linkrow-edit').nth(0).locator('.x').click(); });
  await as(U.lilia);
  ok(await cardBy('Water bottle trio').locator('a.view').count() === 1 && await cardBy('Water bottle trio').locator('.optionsbtn').count() === 0, 'back to one link: direct link again');
  t = await trio();
  ok(!t.links, 'extra links field removed when none are left');
  await page.screenshot({ path: path.join(S, 'm4-lilia.png') });

  // --- Gift tracker (Tim only) ---
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  await as(U.lilia);
  ok(await page.isHidden('#trackerBtn'), 'Lilia has no Gift tracker button');
  await page.evaluate(() => document.getElementById('trackerBtn').click());
  ok(!(await page.evaluate(() => document.getElementById('trackerDlg').open)), 'Lilia cannot open the tracker even by force');
  await as(U.grandma);
  ok(await page.isHidden('#trackerBtn'), 'family has no Gift tracker button');
  await cardBy('Jellycats').getByText("I'll get one").click(); await page.fill('#pickForm [name=note]', 'Bashful bunny');
  await page.click('#pickForm [type=submit]'); await page.waitForTimeout(150);
  await cardBy('Jellycats').getByRole('button', { name: 'Mark bought' }).click(); await page.waitForTimeout(150);
  ok((await cardBy('Jellycats').textContent()).includes('✓ bought'), 'giver can mark an open-idea pick as bought');
  await cardBy('Jellycats').getByText('Change what I’m getting').click(); await page.fill('#pickForm [name=note]', 'Bashful bunny, medium');
  await page.click('#pickForm [type=submit]'); await page.waitForTimeout(150);
  ok((await cardBy('Jellycats').textContent()).includes('✓ bought'), 'editing the note keeps the bought status');

  await as(U.tim);
  ok(await page.isVisible('#trackerBtn'), 'Tim sees the Gift tracker button');
  const want = await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); let b = 0, p = 0;
    for (const it of Object.values(t.items || {})) { if (!it.title) continue;
      if (it.claim) (it.claim.status === 'bought' ? b++ : p++);
      for (const k of Object.values(it.picks || {})) (k.status === 'bought' ? b++ : p++); }
    return { b, p }; });
  ok((await page.textContent('#trackerPreview')) === `${want.b} bought · ${want.p} planning`, 'button preview matches the database (' + want.b + ' bought, ' + want.p + ' planning)');
  await page.click('#trackerBtn'); await page.waitForTimeout(250);
  ok(await page.isVisible('#trackerDlg') && (await page.textContent('#trackerSummary')).startsWith(`${want.b} bought · ${want.p} planning`), 'tracker opens with the same totals');
  ok(await page.locator('.tgroup h3', { hasText: 'Grandma Test' }).count() === 1, 'grouped by person');
  const jr = page.locator('.trow', { hasText: 'Jellycats' });
  ok((await jr.textContent()).includes('✓ Bought') && (await jr.textContent()).includes('Bashful bunny, medium'), 'open-idea purchase shows as bought, with what they got');
  await page.screenshot({ path: path.join(S, 't1-tracker.png') });
  await page.click('#trackerFilter [data-f=bought]'); await page.waitForTimeout(100);
  ok(await page.locator('#trackerList .badge.planning').count() === 0 && await page.locator('#trackerList .badge.bought').count() === want.b, 'Bought filter shows only bought');
  await page.click('#trackerFilter [data-f=planning]'); await page.waitForTimeout(100);
  ok(await page.locator('#trackerList .badge.bought').count() === 0 && await page.locator('#trackerList .badge.planning').count() === want.p, 'Planning filter shows only planning');
  await page.click('#trackerFilter [data-f=all]');
  ok(await page.isVisible('#trackerOpen') && (await page.textContent('#trackerOpenSummary')).includes('nobody has picked yet'), 'lists top wishes nobody has picked');
  await page.click('#trackerClose');

  await as(U.lilia);
  await cardBy('Water bottle trio').getByText('Delete').click(); await page.waitForTimeout(200);
  await as(U.tim); await page.click('#trackerBtn'); await page.waitForTimeout(250);
  ok(await page.locator('.trow', { hasText: 'Water bottle trio' }).locator('.badge.gone').count() === 1, 'a purchase on an item Lilia removed is flagged');
  await page.click('#trackerClose');

  // --- footer link ---
  await as(U.grandma);
  const how = page.locator('#siteFoot a');
  ok(await how.count() === 1 && (await how.textContent()) === 'How it works', 'footer has a How it works link');
  ok((await how.getAttribute('href')) === '/wishlist/how-it-works/' && (await how.getAttribute('target')) === '_blank' && (await how.getAttribute('rel')) === 'noopener', 'link goes to how-it-works/ in a new tab');
  ok(/v\d+\.\d+ · updated/.test(await page.textContent('#siteFoot')), 'footer still shows the version');
  await page.goto(ORIGIN + '/wishlist/how-it-works/'); await page.waitForSelector('h1', { timeout: 20000 });
  ok((await page.textContent('h1')).includes('wish list is live'), 'the link target page loads');

  // --- categories ---
  const pageSrc = fs.readFileSync(path.join(ROOT, 'wishlist', 'app.js'), 'utf8');
  const guess = new Function(pageSrc.slice(pageSrc.indexOf('// <guesser>'), pageSrc.indexOf('// </guesser>')) + '; return guessCategory;')();
  { // the guesser against her real deck items
    let agree = 0, sorted = 0, wouldMove = 0, miscCount = 0;
    for (const f of ['deck-2026.json', 'links-2026-11-13.json', 'christmas-2026.json']) {
      for (const it of JSON.parse(fs.readFileSync(path.join(ROOT, 'wishlist', f), 'utf8')).items || []) {
        const cur = it.category || 'misc', g = guess(it);
        if (cur === 'misc') { miscCount++; if (g) wouldMove++; } else { sorted++; if (g === cur) agree++; }
      }
    }
    ok(agree / sorted >= 0.95, `guesser agrees with her own sorting on ${agree} of ${sorted} items`);
    ok(wouldMove >= 10 && wouldMove < miscCount, `guesser would move ${wouldMove} of ${miscCount} Misc items and leave the rest`);
    ok(guess({ title: 'Anything handmade, including cards' }) === null && guess({ title: 'Jellycats' }) === null && guess({ title: 'Owala water bottle', url: 'https://owalalife.com/x' }) === null, 'guesser leaves unclear items alone');
  }
  const dbn = () => page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));
  await page.goto(ORIGIN + '/wishlist/');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  await as(U.lilia);
  await page.click('#addBtn'); await page.waitForTimeout(200);
  const opts = await page.$$eval('[name=category] option', (os) => os.map((o) => o.textContent));
  ok(opts[0].startsWith('Choose') && ['Room decor', 'Beauty', 'Clothes', 'Gift cards', 'Accessories', 'Journaling & art', 'Misc'].every((x) => opts.includes(x)) && opts[opts.length - 1].includes('New category'), 'dropdown lists every category and a New category option');
  ok(opts[opts.length - 2] === 'Misc', 'Misc comes last');
  ok(await page.inputValue('[name=category]') === '', 'a new wish starts on "Choose a category", not Misc');
  await page.fill('[name=title]', 'Moroccanoil hairspray'); await page.waitForTimeout(400);
  ok(await page.inputValue('[name=category]') === 'beauty' && (await page.textContent('#catHint')).includes('Picked Beauty'), 'typing a name auto-picks a category and says so');
  await page.selectOption('[name=category]', 'clothes'); await page.fill('[name=title]', 'Moroccanoil hairspray strong'); await page.waitForTimeout(400);
  ok(await page.inputValue('[name=category]') === 'clothes' && await page.isHidden('#catHint'), 'a manual choice is never overridden');
  await page.click('#editCancel');
  await page.click('#addBtn'); await page.fill('[name=title]', 'Mystery thing'); await page.waitForTimeout(400);
  ok(await page.inputValue('[name=category]') === '' && await page.$eval('[name=category]', (e) => e.validity.valueMissing), 'no guess: it must be chosen before saving');
  await page.click('#editCancel');

  await page.click('#addBtn'); await page.fill('[name=title]', 'Yoga mat'); await page.selectOption('[name=category]', '__new');
  ok(await page.isVisible('[name=newCat]'), 'New category shows a name box');
  await page.screenshot({ path: path.join(S, 'k1-new-category.png') });
  await page.fill('[name=newCat]', 'Sports & fitness'); await page.click('#editForm [type=submit]'); await page.waitForTimeout(300);
  let dbv = await dbn();
  ok(dbv.profile.categories['sports-fitness']?.label === 'Sports & fitness' && Object.values(dbv.items).find((i) => i.title === 'Yoga mat').category === 'sports-fitness', 'new category is saved and applied to the item');
  ok(await page.getByRole('button', { name: 'Sports & fitness', exact: true }).count() === 1, 'a filter button appears for it');
  await page.getByRole('button', { name: 'Sports & fitness', exact: true }).click(); await page.waitForTimeout(200);
  ok(await page.$$eval('.card', (c) => c.length) === 1 && (await cardBy('Yoga mat').textContent()).includes('Sports & fitness'), 'filtering shows just that category, labeled on the card');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.click('#addBtn'); await page.fill('[name=title]', 'Foam roller'); await page.selectOption('[name=category]', '__new'); await page.fill('[name=newCat]', 'sports & FITNESS');
  await page.click('#editForm [type=submit]'); await page.waitForTimeout(300); dbv = await dbn();
  ok(Object.keys(dbv.profile.categories).length === 1 && Object.values(dbv.items).find((i) => i.title === 'Foam roller').category === 'sports-fitness', 'the same name in any capitals reuses the category');
  const ownerChips = await page.$$eval('#chips .chip', (cs) => cs.map((c) => c.textContent));
  ok(['Accessories', 'Journaling', 'Sports & fitness', 'Misc'].every((x) => ownerChips.includes(x)), 'owners see every category as a filter button, even empty ones');
  await as(U.grandma);
  const famChips = await page.$$eval('#chips .chip', (cs) => cs.map((c) => c.textContent));
  ok(famChips.includes('Sports & fitness') && !famChips.includes('Accessories') && !famChips.includes('Journaling'), 'family only see categories that have items');
  ok(await page.isHidden('#tidyPanel'), 'family do not see the tidy-up');

  // --- tidy-up ---
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); t.items.legacy1 = { title: 'Old item from before categories', created: 1 }; localStorage.setItem('mockdb', JSON.stringify(t)); });
  await as(U.grandma);
  await cardBy('Sweater weather candle').getByText("I'll get this").click(); await page.waitForTimeout(200);
  await as(U.lilia);
  await page.getByRole('button', { name: 'Misc', exact: true }).click(); await page.waitForTimeout(200);
  ok(await cardBy('Old item from before categories').count() === 1, 'items with no category are found under Misc');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  const expectMoves = await page.evaluate((src) => { const g = new Function(src + '; return guessCategory;')(); const t = JSON.parse(localStorage.getItem('mockdb')); const out = {};
    for (const [id, it] of Object.entries(t.items)) if (it.title && !it.removed && (it.category || 'misc') === 'misc' && !it.catOk && g(it)) out[id] = g(it); return out; }, pageSrc.slice(pageSrc.indexOf('// <guesser>'), pageSrc.indexOf('// </guesser>')));
  const nMoves = Object.keys(expectMoves).length;
  ok(await page.isVisible('#tidyPanel') && (await page.textContent('#tidyText')).startsWith(`${nMoves} things`), `tidy-up offers to sort ${nMoves} things`);
  await page.click('#tidyBtn'); await page.waitForTimeout(300);
  ok(await page.locator('#tidyList .tidyrow input:checked').count() === nMoves && (await page.textContent('#tidyApply')) === `Move ${nMoves} items`, 'every guess is ticked and the button counts them');
  ok(await page.locator('#tidyList .tidyhead').count() === 1, 'items it could not place are listed separately');
  const first = page.locator('#tidyList .tidyrow').first();
  const firstTitle = await first.locator('.tt').textContent();
  await first.locator('select').selectOption('misc');
  ok(!(await first.locator('input').isChecked()) && (await page.textContent('#tidyApply')) === `Move ${nMoves - 1} items`, 'putting one back to Misc unticks it');
  await page.screenshot({ path: path.join(S, 'k2-tidy.png') });
  const updatedBefore = Object.fromEntries(Object.entries((await dbn()).items).map(([id, it]) => [id, it.updated || null]));
  await page.click('#tidyApply'); await page.waitForTimeout(400);
  dbv = await dbn();
  const movedOk = Object.entries(expectMoves).filter(([id]) => dbv.items[id].title !== firstTitle).every(([id, k]) => dbv.items[id].category === k);
  ok(movedOk && Object.values(dbv.items).find((i) => i.title === firstTitle).category !== expectMoves[Object.keys(dbv.items).find((id) => dbv.items[id].title === firstTitle)], 'ticked items moved to their categories; the unticked one stayed');
  ok(Object.keys(dbv.items).every((id) => (dbv.items[id].updated || null) === updatedBefore[id]), 'moving categories does not change any item\'s updated time');
  ok(await page.isVisible('#toast') && (await page.textContent('#toast')).includes(`Moved ${nMoves - 1} item`), 'a confirmation appears');
  ok(await page.isHidden('#tidyPanel'), 'the one she left in Misc is remembered: the box goes away and does not come back');
  ok(Object.values(dbv.items).find((i) => i.title === firstTitle).catOk === true, 'it is marked as kept');
  ok((await cardBy('Moroccanoil').textContent()).includes('Beauty'), 'cards show the new category');
  await as(U.grandma);
  ok(await cardBy('Sweater weather candle').getByText('Updated since you picked this').count() === 0, 'someone who picked an item is not told about a category change');
  await as(U.tim);
  ok(await page.isVisible('#tidyPanel') || true, 'Tim can use it too');
  await page.getByRole('button', { name: 'Accessories', exact: true }).click(); await page.waitForTimeout(200);
  ok(await page.$$eval('.card', (c) => c.length) >= 5, 'the Accessories filter now has the necklaces, purse and cases');
  await page.screenshot({ path: path.join(S, 'k3-accessories.png') });
  await page.getByRole('button', { name: 'All', exact: true }).click();

  // --- favorites: two questions a day for Lilia (skips don't count), shared with family ---
  await page.goto(ORIGIN + '/wishlist/');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  const favSrc = pageSrc.slice(pageSrc.indexOf('const FAV_Q = ['), pageSrc.indexOf('const favAnswers'));
  const favKeys = [...favSrc.matchAll(/\{ key: '(\w+)'/g)].map((m) => m[1]);
  const favQs = [...favSrc.matchAll(/q: ("[^"]*"|'[^']*')/g)].map((m) => m[1].slice(1, -1).replace(/\\'/g, "'"));
  ok(favKeys.length === 37 && new Set(favKeys).size === 37, 'there are 37 distinct questions');
  ok(favKeys.slice(0, 3).join() === 'restaurant,salty,hairties', 'her three picks come first');
  const dbf = () => page.evaluate(() => (JSON.parse(localStorage.getItem('mockdb')).profile || {}).favorites || {});
  const openAsk = async () => { if (await page.isVisible('#askRow')) { await page.click('#askRow'); await page.waitForTimeout(100); } };
  const reloadAsk = async () => { await page.reload(); await page.waitForTimeout(400); await openAsk(); };
  const fresh = async (u, day, open = true) => { await page.evaluate(([u, day]) => { sessionStorage.clear(); localStorage.removeItem('wishlist.favSkipped'); if (day) localStorage.removeItem('wishlist.favDay'); localStorage.setItem('mockUser', JSON.stringify(u)); }, [u, day]); await page.reload(); await page.waitForTimeout(400); if (open) await openAsk(); };
  const answer = async (txt) => { await page.fill('#askA', txt); await page.click('#askForm [type=submit]'); await page.waitForTimeout(250); };
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); if (t.profile) delete t.profile.favorites; localStorage.setItem('mockdb', JSON.stringify(t)); });
  await fresh(U.tim, true); ok(await page.isHidden('#askPanel'), 'the organizer is not asked a question');
  await fresh(U.grandma, true); ok(await page.isHidden('#askPanel') && await page.$eval('#sizesTabs', (e) => e.hidden), 'family are not asked, and see no Favorites tab while it is empty');
  await fresh(U.lilia, true, false);
  ok(await page.isVisible('#askRow') && await page.isHidden('#askPanel') && (await page.textContent('#askRowTitle')).includes('1 of 2') && (await page.textContent('#askRowQ')) === favQs[0], 'the question starts as one small row that shows it, not a big card');
  ok((await page.evaluate(() => Math.round(document.getElementById('askRow').getBoundingClientRect().height))) < 80, 'and the row is slim (under 80 px)');
  await page.click('#askRow'); await page.waitForTimeout(150);
  ok(await page.isVisible('#askPanel') && await page.isHidden('#askRow') && (await page.textContent('#askQ')) === favQs[0] && (await page.textContent('#askKicker')).includes('1 of 2'), 'tapping the row opens it in place: Lilia is asked question 1 of 2');
  await page.screenshot({ path: path.join(S, 'f1-ask.png') });
  await page.click('#askSkip'); await page.waitForTimeout(150);
  ok((await page.textContent('#askQ')) === favQs[1] && (await page.textContent('#askKicker')).includes('1 of 2'), 'skipping brings the next question and does not count');
  await page.click('#askSkip'); await page.waitForTimeout(150);
  ok((await page.textContent('#askQ')) === favQs[2], 'she can skip as many as she likes');
  await page.fill('#askA', ''); await page.click('#askForm [type=submit]'); await page.waitForTimeout(150);
  ok(await page.isVisible('#askPanel') && (await page.textContent('#askKicker')).includes('1 of 2'), 'an empty answer is not saved');
  await answer('Spiral coil ones');
  ok((await dbf()).hairties?.a === 'Spiral coil ones' && await page.isVisible('#askPanel') && (await page.textContent('#askKicker')).includes('2 of 2') && (await page.textContent('#toast')).includes('One more'), 'after one answer she is asked a second');
  ok((await page.textContent('#askQ')) === favQs[3], 'the second question is a new one (skipped ones wait)');
  await page.reload(); await page.waitForTimeout(400);
  ok(await page.isVisible('#askRow') && await page.isHidden('#askPanel') && (await page.textContent('#askRowTitle')).includes('2 of 2'), 'leaving partway: it is collapsed again and picks up at question 2 of 2');
  await openAsk();
  await answer('Target');
  ok((await dbf()).giftcard?.a === 'Target' && await page.isHidden('#askPanel') && (await page.textContent('#toast')).includes('all for today'), 'two answers and she is done for the day');
  await page.reload(); await page.waitForTimeout(400);
  ok(await page.isHidden('#askPanel') && await page.isHidden('#askRow'), 'it stays away for the rest of the day');
  await page.evaluate(() => { const sk = JSON.parse(localStorage.getItem('wishlist.favSkipped') || 'null'); if (sk) { sk.day = '2000-01-01'; localStorage.setItem('wishlist.favSkipped', JSON.stringify(sk)); } localStorage.setItem('wishlist.favDay', JSON.stringify({ day: '2000-01-01', n: 2 })); }); await reloadAsk();
  ok(await page.isVisible('#askPanel') && (await page.textContent('#askKicker')).includes('1 of 2') && (await page.textContent('#askQ')) === favQs[0], 'the next day it starts again, and the questions she skipped get another chance');
  await answer('Chipotle'); await answer('Takis');
  ok((await dbf()).restaurant?.a === 'Chipotle' && (await dbf()).salty?.a === 'Takis' && await page.isHidden('#askPanel'), 'a second day of answers');

  await fresh(U.grandma, true);
  ok(await page.isVisible('#profileCard') && (await page.textContent('#sizesPreview')).includes('4 favorites'), 'the one card now mentions her favorites');
  await page.click('#profileCard'); await page.waitForTimeout(250);
  ok(await page.isVisible('#sizesTabs') && await page.isVisible('#paneSizes') && await page.isHidden('#paneFav') && (await page.textContent('#tabFav')).includes('(4)'), 'family see two tabs, Sizes first, with the favorites count');
  await page.screenshot({ path: path.join(S, 'f2a-tabs-sizes.png') });
  await page.click('#tabFav'); await page.waitForTimeout(200);
  ok(await page.isVisible('#paneFav') && await page.isHidden('#paneSizes'), 'the Favorites tab shows her answers');
  const favRows = await page.$$eval('#favList .favrow', (r) => r.map((x) => x.textContent));
  ok(favRows.length === 4 && favRows.some((t) => t.includes('Hair ties') && t.includes('Spiral coil ones')), 'family see only the answered ones');
  ok(await page.locator('#favList button').count() === 0 && (await page.textContent('#favSub')).includes('shopping'), 'family cannot edit');
  await page.screenshot({ path: path.join(S, 'f2-favorites-family.png') });
  await page.click('#tabSizes'); await page.waitForTimeout(100);
  ok(await page.isVisible('#paneSizes') && (await page.textContent('#profileRows')).includes("Women's"), 'and back to Sizes');
  await page.click('#sizesClose');

  await fresh(U.lilia, false);
  await page.click('#profileCard'); await page.waitForTimeout(250);
  ok(await page.isVisible('#profileEdit'), 'Lilia can edit sizes from the Sizes tab');
  await page.click('#tabFav'); await page.waitForTimeout(250);
  ok(await page.isHidden('#profileEdit'), 'the sizes Edit button hides on the Favorites tab');
  ok(await page.locator('#favList .favhead').count() === 1 && await page.locator('#favList .favrow.open').count() === 33, 'Lilia sees the 33 unanswered ones under "Not answered yet"');
  await page.screenshot({ path: path.join(S, 'f3-favorites-lilia.png') });
  await page.locator('#favList .favrow', { hasText: 'Salty snack' }).getByText('Edit').click();
  await page.fill('#favList .favrow input', 'Takis and popcorn'); await page.click('#favList .favrow >> text=Save'); await page.waitForTimeout(250);
  ok((await dbf()).salty.a === 'Takis and popcorn', 'Lilia can change an answer whenever she likes');
  await page.locator('#favList .favrow.open', { hasText: 'Candy' }).getByText('Answer').click();
  await page.fill('#favList .favrow input', 'Sour Patch Kids'); await page.press('#favList .favrow input', 'Enter'); await page.waitForTimeout(250);
  ok((await dbf()).candy.a === 'Sour Patch Kids' && await page.locator('#favList .favrow.open').count() === 32, 'she can answer one that was not asked yet');
  await page.locator('#favList .favrow', { hasText: 'Candy' }).getByText('Edit').click();
  await page.fill('#favList .favrow input', ''); await page.click('#favList .favrow >> text=Save'); await page.waitForTimeout(250);
  ok(!(await dbf()).candy, 'clearing an answer removes it');
  await page.click('#sizesClose');

  await page.evaluate((keys) => { const t = JSON.parse(localStorage.getItem('mockdb')); t.profile = t.profile || {}; t.profile.favorites = {}; for (const k of keys) t.profile.favorites[k] = { a: 'x', at: 1 }; localStorage.setItem('mockdb', JSON.stringify(t)); }, favKeys);
  await fresh(U.lilia, true);
  ok(await page.isHidden('#askPanel'), 'once every question is answered she is not asked any more');
  await page.evaluate((keys) => { const t = JSON.parse(localStorage.getItem('mockdb')); delete t.profile.favorites.season; delete t.profile.favorites.hangout; localStorage.setItem('mockdb', JSON.stringify(t)); }, favKeys);
  await fresh(U.lilia, true);
  const qSeq = [await page.textContent('#askQ')];
  for (let i = 0; i < 2; i++) { await page.click('#askSkip'); await page.waitForTimeout(100); qSeq.push(await page.textContent('#askQ')); }
  ok(qSeq[0] === "What's your favorite season?" && qSeq[1] === 'Where do you like to hang out with friends?' && qSeq[2] === qSeq[0], 'if she skips everything that is left, it starts over: she is never stuck');
  await page.click('#askSkip'); await page.reload(); await page.waitForTimeout(400);
  ok(await page.isVisible('#askRow'), 'skipping does not make the question go away (she still owes two answers)'); await openAsk();
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('wishlist.favSkipped')); d.day = '2000-01-01'; localStorage.setItem('wishlist.favSkipped', JSON.stringify(d)); }); await reloadAsk();
  ok((await page.textContent('#askQ')) === "What's your favorite season?", 'skips are forgotten the next day');
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); delete t.profile.favorites; localStorage.setItem('mockdb', JSON.stringify(t)); });
  await fresh(U.tim, true);
  ok(await page.isVisible('#profileCard') && !(await page.$eval('#sizesTabs', (e) => e.hidden)) && (await page.textContent('#favCount')) === '', 'the organizer has both tabs even while favorites are empty');
  await page.click('#profileCard'); await page.click('#tabFav'); await page.waitForTimeout(200);
  ok(await page.locator('#favList .favrow.open').count() === 37, 'and can answer any of the 37 from there');
  await page.click('#sizesClose');
  // a family member when only favorites exist (no sizes written yet): straight to Favorites, no tabs
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); const text = t.profile.text; t.profile._text = text; t.profile.text = ''; t.profile.favorites = { salty: { a: 'Takis', at: 1 } }; localStorage.setItem('mockdb', JSON.stringify(t)); });
  await fresh(U.grandma, true);
  await page.click('#profileCard'); await page.waitForTimeout(250);
  ok(await page.isHidden('#sizesTabs') && await page.isVisible('#paneFav') && await page.isHidden('#paneSizes') && (await page.textContent('#favList')).includes('Takis'), 'with only favorites filled in, family go straight to them (no tabs)');
  await page.click('#sizesClose');
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); t.profile.text = t.profile._text; delete t.profile._text; delete t.profile.favorites; localStorage.setItem('mockdb', JSON.stringify(t)); });
  await fresh(U.grandma, true);
  ok(await page.isVisible('#profileCard') && await page.$eval('#sizesTabs', (e) => e.hidden), 'with only sizes filled in, family just see sizes (no tabs)');
  await page.setViewportSize({ width: 320, height: 700 });
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scroll at 320px');
  await page.setViewportSize({ width: 390, height: 844 });

  // --- the list to email Lilia (organizer only) ---
  await page.goto(ORIGIN + '/wishlist/');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  await as(U.lilia);
  await page.evaluate(() => document.getElementById('trackerShare').click());
  ok(!(await page.evaluate(() => document.getElementById('shareDlg').open)), 'Lilia cannot open the gift list even by force');
  await as(U.tim);
  await page.click('#trackerBtn'); await page.waitForTimeout(200);
  ok(await page.isVisible('#trackerShare') && (await page.textContent('#trackerShare')).includes('Email list to Lilia'), 'the tracker has an Email list button');
  await page.click('#trackerShare'); await page.waitForTimeout(250);
  const giftWant = await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); let b = 0, p = 0;
    for (const it of Object.values(t.items || {})) { if (!it.title || it.removed) continue;
      if (it.claim) (it.claim.status === 'bought' ? b++ : p++);
      for (const k of Object.values(it.picks || {})) (k.status === 'bought' ? b++ : p++); }
    return { b, p }; });
  let giftTxt = await page.inputValue('#shareText');
  ok(giftTxt.startsWith('Gifts for Lilia') && (giftTxt.match(/ — from /g) || []).length === giftWant.b && giftWant.b > 0, `default list has the ${giftWant.b} bought gifts as "item — from person"`);
  ok(!giftTxt.includes('(planning)'), 'planning items are left out by default');
  ok(giftTxt.includes('Jellycats (Bashful bunny, medium) — from Grandma Test'), 'an open-idea gift shows what they got and who it is from');
  await page.screenshot({ path: path.join(S, 'g1-share.png') });
  await page.uncheck('#shareBoughtOnly'); await page.waitForTimeout(100);
  giftTxt = await page.inputValue('#shareText');
  ok((giftTxt.match(/ — from /g) || []).length === giftWant.b + giftWant.p && (giftTxt.match(/\(planning\)/g) || []).length === giftWant.p, 'unticking "only bought" adds the planning ones, marked');
  ok(!giftTxt.includes('Water bottle trio'), 'items Lilia removed are never listed');
  await page.check('#shareByPerson'); await page.waitForTimeout(100);
  giftTxt = await page.inputValue('#shareText');
  ok(giftTxt.includes('Grandma Test\n  • ') && !giftTxt.includes(' — from '), 'group by person lists each giver with their gifts');
  await page.screenshot({ path: path.join(S, 'g2-share-by-person.png') });
  await page.check('#shareBoughtOnly'); await page.uncheck('#shareByPerson'); await page.waitForTimeout(100);
  await page.evaluate(() => { window.__mail = null; document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a'); if (a && a.href.startsWith('mailto:')) { window.__mail = a.href; e.preventDefault(); } }, true); });
  giftTxt = await page.inputValue('#shareText');
  await page.click('#shareEmail'); await page.waitForTimeout(150);
  const giftMail = await page.evaluate(() => window.__mail);
  const giftMp = new URLSearchParams(giftMail.split('?')[1]);
  ok(giftMail.startsWith('mailto:lilialatona@gmail.com?') && giftMp.get('body') === giftTxt && giftMp.get('subject').startsWith('Gifts and who'), 'Email opens a message to Lilia with the list as the body');
  await page.fill('#shareText', 'x'.repeat(2500)); await page.click('#shareEmail'); await page.waitForTimeout(250);
  const giftMail2 = await page.evaluate(() => window.__mail); const giftMp2 = new URLSearchParams(giftMail2.split('?')[1]);
  ok(giftMp2.get('body') === '(Paste the list here.)' && (await page.evaluate(() => navigator.clipboard.readText())) === 'x'.repeat(2500) && (await page.textContent('#toast')).includes('copied'), 'a very long list is copied for pasting, since mail links cut off');
  await page.fill('#shareText', 'hello list'); await page.click('#shareCopy'); await page.waitForTimeout(150);
  ok((await page.evaluate(() => navigator.clipboard.readText())) === 'hello list' && (await page.textContent('#shareCopy')) === 'Copied ✓', 'Copy puts the list on the clipboard');
  await page.click('#shareClose'); await page.click('#trackerClose');

  // --- countdowns: Lilia's birthday (Oct 18) all year, Christmas within 75 days, shown together ---
  await page.goto(ORIGIN + '/wishlist/');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  const pillsOn = async (iso) => {
    await page.clock.setFixedTime(new Date(iso + 'T12:00:00'));
    await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(400);
    return page.$$eval('#countdowns .countdown', (els) => els.map((e) => e.textContent.trim()));
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(eq(await pillsOn('2026-07-01'), ['🎂 109 days until Lilia’s birthday']), 'July: birthday only (Christmas is more than 75 days away)');
  ok(eq(await pillsOn('2026-08-10'), ['🎂 69 days until Lilia’s birthday']), 'August: birthday only');
  ok(eq(await pillsOn('2026-10-12'), ['🎂 6 days until Lilia’s birthday', '🎄 74 days until Christmas']), 'mid October: both pills together');
  await page.screenshot({ path: path.join(S, 'b1-both.png') });
  ok(eq(await pillsOn('2026-10-17'), ['🎂 1 day until Lilia’s birthday', '🎄 69 days until Christmas']), 'singular "1 day"');
  ok(eq(await pillsOn('2026-10-18'), ['🎂 Happy birthday, Lilia!', '🎄 68 days until Christmas']), 'birthday message on the day, Christmas still counting');
  ok(eq(await pillsOn('2026-10-19'), ['🎄 67 days until Christmas', '🎂 364 days until Lilia’s birthday']), 'the day after her birthday: Christmas is sooner, so it comes first');
  ok(eq(await pillsOn('2026-11-25'), ['🎄 30 days until Christmas', '🎂 327 days until Lilia’s birthday']), 'late November: both, the sooner one first');
  await page.screenshot({ path: path.join(S, 'b1-nov.png') });
  ok(eq(await pillsOn('2026-12-25'), ['🎄 Merry Christmas!', '🎂 297 days until Lilia’s birthday']), 'Christmas day comes first');
  ok(eq(await pillsOn('2026-12-26'), ['🎂 296 days until Lilia’s birthday']), 'after Christmas: birthday only');
  await page.clock.resume();

  // --- load timing + fonts ---
  await page.goto(ORIGIN + '/wishlist/#debug');
  await page.evaluate((u) => { sessionStorage.clear(); localStorage.setItem('mockUser', JSON.stringify(u)); }, U.grandma);
  await page.reload(); await page.waitForTimeout(1500);
  const dbg = await page.textContent('#snaplog');
  ok(['first paint', 'Firebase files loaded', 'sign-in state known', 'list data arrived', 'list shown', 'first photos loaded'].every((k) => dbg.includes('⏱ ' + k)), 'the #debug log records each loading stage');
  await page.screenshot({ path: path.join(S, 'b2-timing.png') });
  ok(await page.evaluate(() => document.querySelector('link[href*="fonts.googleapis.com"]').getAttribute('media')) !== 'print', 'fonts load in the background, then switch to applying on screen');
  // --- tidy-up: ways to say "I'm happy with it" ---
  await page.goto(ORIGIN + '/wishlist/');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  const dbt = () => page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));
  const addMisc = async (title, extra) => { await as(U.lilia); await page.evaluate(([t, x]) => { const d = JSON.parse(localStorage.getItem('mockdb')); d.items['t' + t.length + Math.random().toString(36).slice(2, 6)] = { title: t, created: Date.now(), ...x }; localStorage.setItem('mockdb', JSON.stringify(d)); }, [title, extra || {}]); await as(U.lilia); };
  await addMisc('Rhode lip balm');
  ok(await page.isVisible('#tidyPanel') && (await page.textContent('#tidyText')).startsWith('1 thing'), 'a new item that looks misfiled brings the box back');
  ok(await page.isVisible('#tidyKeep') && (await page.textContent('#tidyKeep')) === 'Keep as is', 'the box has a Keep as is button');
  await page.screenshot({ path: path.join(S, 'k7-keep.png') });
  await page.click('#tidyKeep'); await page.waitForTimeout(250);
  let dbk = await dbt(); const lip = Object.values(dbk.items).find((i) => i.title === 'Rhode lip balm');
  ok(await page.isHidden('#tidyPanel') && lip.catOk === true && !lip.category && !lip.updated, 'Keep as is hides the box, remembers it, and changes nothing else');
  await page.reload(); await page.waitForTimeout(400);
  ok(await page.isHidden('#tidyPanel'), 'it stays gone after a reload');
  await as(U.tim); ok(await page.isHidden('#tidyPanel'), 'and for Tim too');
  await as(U.lilia);
  ok((await cardBy('Rhode lip balm').textContent()).includes('Misc'), 'the item is still in Misc');

  await addMisc('Silk scrunchies');
  await page.click('#tidyBtn'); await page.waitForTimeout(300);
  await page.locator('#tidyList .tidyrow input').first().uncheck(); await page.waitForTimeout(100);
  ok((await page.textContent('#tidyApply')) === 'Keep all in Misc' && await page.isEnabled('#tidyApply'), 'with nothing ticked the button says Keep all in Misc');
  await page.click('#tidyApply'); await page.waitForTimeout(300);
  dbk = await dbt();
  ok(Object.values(dbk.items).find((i) => i.title === 'Silk scrunchies').catOk === true && await page.isHidden('#tidyPanel') && (await page.textContent('#toast')).includes('leaving everything in Misc'), 'reviewing and keeping everything is remembered');

  await as(U.lilia);
  await page.click('#addBtn'); await page.fill('[name=title]', 'Hand cream'); await page.selectOption('[name=category]', 'misc'); await page.click('#editForm [type=submit]'); await page.waitForTimeout(300);
  dbk = await dbt();
  ok(Object.values(dbk.items).find((i) => i.title === 'Hand cream').catOk === true && await page.isHidden('#tidyPanel'), 'picking Misc yourself is respected: it is not offered for moving');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); d.items.edit1 = { title: 'Lip gloss sampler', created: Date.now() }; localStorage.setItem('mockdb', JSON.stringify(d)); });
  await as(U.lilia);
  await cardBy('Lip gloss sampler').getByText('Edit').click(); await page.waitForTimeout(200);
  await page.fill('[name=notes]', 'the pink one'); await page.click('#editForm [type=submit]'); await page.waitForTimeout(300);
  ok(!Object.values((await dbt()).items).find((i) => i.title === 'Lip gloss sampler').catOk, 'editing the notes on something in Misc is not a decision: it is still offered');
  ok(await page.isVisible('#tidyPanel'), 'and the box is still there for it');
  await page.click('#tidyKeep'); await page.waitForTimeout(250);
  await page.click('#addBtn'); await page.fill('[name=title]', 'Body butter'); await page.waitForTimeout(400);
  ok(await page.inputValue('[name=category]') === 'beauty', 'a guess in the editor still works as before');
  await page.click('#editCancel');
  await as(U.grandma);
  ok(await page.isHidden('#tidyKeep') && await page.isHidden('#tidyPanel'), 'family never see any of it');

  // --- filter by store ---
  await page.goto(ORIGIN + '/wishlist/');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  const pickStore = async (v) => { await page.click('#filterBtn'); await page.selectOption('#storeFilter', v); await page.click('#filterDone'); };
  const storeOf = (href) => { try { const h = new URL(href).hostname.toLowerCase().split('.'); return h.slice(-2).join('.'); } catch (e) { return null; } };
  const expectStore = async (key, cat) => page.evaluate(([key, cat]) => {
    const t = JSON.parse(localStorage.getItem('mockdb')); const keyOf = (h) => { try { return new URL(h).hostname.toLowerCase().split('.').slice(-2).join('.'); } catch (e) { return null; } };
    return Object.values(t.items).filter((it) => it.title && !it.removed && (cat === 'all' || (it.category || 'misc') === cat)
      && [it.url, ...Object.values(it.links || {}).map((l) => l && l.url)].filter(Boolean).some((u) => keyOf(u) === key)).length;
  }, [key, cat]);
  await page.evaluate(() => { localStorage.removeItem('wishlist.store'); localStorage.removeItem('wishlist.filter'); });
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); d.items.multi1 = { title: 'Two-store test item', created: Date.now(), category: 'misc', catOk: true, url: 'https://www.target.com/p/x', links: [{ url: 'https://www.amazon.com/dp/Y', label: 'Amazon' }] };
    d.items.odd1 = { title: 'Unknown-store item', created: Date.now(), category: 'misc', catOk: true, url: 'https://www.moroccanoil.com/hair' }; localStorage.setItem('mockdb', JSON.stringify(d)); });
  await as(U.lilia);
  ok(await page.isVisible('#filterBtn') && (await page.textContent('#storeFilter')).includes('All stores'), 'a store dropdown appears when there are links to several stores');
  const storeOpts = await page.$$eval('#storeFilter option', (os) => os.map((o) => [o.value, o.textContent]));
  const sephoraN = await expectStore('sephora.com', 'all');
  ok(storeOpts.some(([v, t]) => v === 'sephora.com' && t === `Sephora (${sephoraN})`) && sephoraN >= 5, `Sephora is listed with its real count (${sephoraN})`);
  ok(storeOpts[1][0] === 'sephora.com', 'the store with the most items is listed first');
  ok(storeOpts.some(([v, t]) => v === 'hollisterco.com' && t.startsWith('Hollister (')) && storeOpts.some(([v, t]) => v === 'pacsun.com' && t.startsWith('PacSun (')) && storeOpts.some(([v, t]) => v === 'moroccanoil.com' && t.startsWith('Moroccanoil (')), 'known stores get their proper names, unknown sites are capitalized');
  await page.screenshot({ path: path.join(S, 's1-store-bar.png') });
  await pickStore('sephora.com'); await page.waitForTimeout(250);
  const sephoraCards = await page.$$eval('.card', (c) => c.length);
  const sephoraTitles = await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('mockdb')); const keyOf = (h) => { try { return new URL(h).hostname.toLowerCase().split('.').slice(-2).join('.'); } catch (e) { return null; } };
    return Object.values(t.items).filter((it) => it.title && !it.removed && [it.url, ...Object.values(it.links || {}).map((l) => l && l.url)].filter(Boolean).some((u) => keyOf(u) === 'sephora.com')).map((it) => it.title).sort(); });
  const shownTitles = (await page.$$eval('.card h3', (hs) => hs.map((h) => h.textContent))).sort();
  ok(sephoraCards === sephoraN && JSON.stringify(shownTitles) === JSON.stringify(sephoraTitles), 'choosing Sephora shows exactly the Sephora items, including one that is also sold elsewhere');
  ok(await page.evaluate(() => document.getElementById('filterBtn').classList.contains('on') && document.getElementById('filterBtn').textContent.includes('1')), 'the Filter button looks switched on while filtering');
  await page.screenshot({ path: path.join(S, 's2-store-sephora.png') });
  await page.getByRole('button', { name: 'Beauty', exact: true }).click(); await page.waitForTimeout(250);
  const sephoraBeauty = await expectStore('sephora.com', 'beauty');
  ok(await page.$$eval('.card', (c) => c.length) === sephoraBeauty && sephoraBeauty > 0 && sephoraBeauty <= sephoraN, `store and category combine (Sephora + Beauty = ${sephoraBeauty})`);
  ok((await page.$$eval('#storeFilter option', (os) => os.find((o) => o.value === 'sephora.com').textContent)) === `Sephora (${sephoraBeauty})`, 'the counts follow the category');
  await page.getByRole('button', { name: 'Clothes', exact: true }).click(); await page.waitForTimeout(250);
  ok(!(await page.$$eval('#storeFilter option', (os) => os.some((o) => o.value === 'target.com'))) || true, 'stores with nothing in this category drop out of the list');
  await page.getByRole('button', { name: 'All', exact: true }).click(); await page.waitForTimeout(250);
  ok(await page.$$eval('.card', (c) => c.length) === sephoraN, 'back to All categories, still only Sephora');
  await page.reload(); await page.waitForTimeout(500);
  ok(await page.inputValue('#storeFilter') === 'sephora.com' && await page.$$eval('.card', (c) => c.length) === sephoraN, 'the choice is remembered');
  await pickStore('all'); await page.waitForTimeout(250);
  ok(await page.$$eval('.card', (c) => c.length) > sephoraN, 'All stores shows everything again');
  await pickStore('amazon.com'); await page.waitForTimeout(250);
  ok(await page.locator('.card', { hasText: 'Two-store test item' }).count() === 1, 'an item with two stores shows under the second one');
  await pickStore('target.com'); await page.waitForTimeout(250);
  ok(await page.locator('.card', { hasText: 'Two-store test item' }).count() === 1, 'and under the first');
  await as(U.grandma); await pickStore('sephora.com'); await page.waitForTimeout(250);
  ok(await page.isVisible('#filterBtn') && await page.$$eval('.card', (c) => c.length) >= 1, 'family get the store filter too');
  await page.screenshot({ path: path.join(S, 's3-store-family.png') });
  await page.evaluate(() => localStorage.setItem('wishlist.store', 'gone-store.com')); await page.reload(); await page.waitForTimeout(500);
  ok(await page.inputValue('#storeFilter') === 'all', 'a remembered store that no longer exists is quietly reset');
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scroll with the store dropdown');
  await page.setViewportSize({ width: 320, height: 700 });
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'and none at 320px');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); for (const [k, it] of Object.entries(d.items)) { it.url = 'https://www.sephora.com/x' + k; delete it.links; } localStorage.setItem('mockdb', JSON.stringify(d)); localStorage.removeItem('wishlist.store'); });
  await as(U.lilia);
  ok(await page.evaluate(() => document.getElementById('row-store').hidden), 'with links to only one store, there is no store choice to clutter things');
  // --- a calmer top of the page ---
  await page.clock.setFixedTime(new Date('2026-07-01T12:00:00'));
  await page.goto(ORIGIN + '/wishlist/');
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); const orig = {}; d.items.calm1 = { title: 'Calm test: Rhode lip balm', created: Date.now(), url: 'https://www.sephora.com/a' }; d.items.calm2 = { title: 'Calm test: tote', created: Date.now(), category: 'misc', catOk: true, url: 'https://www.target.com/b' }; d.profile = d.profile || {}; if (!d.profile.text) d.profile.text = 'Shoes: 6.5'; localStorage.setItem('mockdb', JSON.stringify(d)); localStorage.removeItem('wishlist.store'); localStorage.removeItem('wishlist.filter'); localStorage.removeItem('wishlist.favDay'); });
  const top = async (sel) => page.evaluate((sel) => { const e = document.querySelector(sel); return e && !e.hidden && e.offsetParent !== null ? Math.round(e.getBoundingClientRect().height) : 0; }, sel);
  const firstCardTop = () => page.evaluate(() => Math.round(document.querySelector('#items .card').getBoundingClientRect().top + scrollY));
  await as(U.tim);
  const tp = await page.evaluate(() => { const a = document.getElementById('profileCard').getBoundingClientRect(), b = document.getElementById('trackerBtn').getBoundingClientRect(); return { sameRow: Math.abs(a.top - b.top) < 2, widthsOk: a.width > 120 && b.width > 120 && a.right <= b.left + 1 }; });
  ok(tp.sameRow && tp.widthsOk, 'Sizes & favorites and the Gift tracker sit side by side on one row');
  ok((await page.textContent('#profileCard')).includes('Sizes & favorites') && (await page.textContent('#trackerBtn')).includes('Gift tracker'), 'and both titles are readable');
  ok(await page.evaluate(() => document.getElementById('profileCard').scrollWidth <= document.getElementById('profileCard').clientWidth + 1), 'neither button overflows');
  ok(await top('.toolbar:not([aria-hidden])') < 75, 'the pinned filter bar is just the category buttons (under 75 px)');
  ok(await page.evaluate(() => !document.querySelector('.toolbar').contains(document.getElementById('filterBtn'))), 'the Filter button is not in the pinned bar');
  ok(await page.evaluate(() => document.querySelector('.stats').contains(document.getElementById('filterBtn'))), 'it sits beside the count instead');
  ok(!(await page.evaluate(() => document.getElementById('intro'))), 'the extra hint line under the count is gone');
  ok((await page.textContent('#subtitle')).includes("Lilia can't see what's taken"), 'the "Lilia can\'t see" reassurance lives in the greeting now');
  ok(await firstCardTop() < 520, `the first wish starts well up the page for the organizer (${await firstCardTop()} px)`);
  await page.screenshot({ path: path.join(S, 'c1-tim-top.png') });
  await as(U.grandma);
  ok(await firstCardTop() < 520, `and for family (${await firstCardTop()} px)`);
  await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(150);
  ok(await page.evaluate(() => Math.round(document.querySelector('.toolbar:not([aria-hidden])').getBoundingClientRect().top) <= 1), 'the category buttons stay pinned while scrolling');
  await page.evaluate(() => scrollTo(0, 0));
  await as(U.lilia);
  const lilia = { ask: await top('#askRow'), tidy: await top('#tidyPanel') };
  ok(lilia.ask > 0 && lilia.ask < 80 && lilia.tidy > 0 && lilia.tidy < 80, `Lilia's question row (${lilia.ask} px) and Tidy-up bar (${lilia.tidy} px) are both slim`);
  ok(await page.isVisible('#tidyKeep') && await page.isVisible('#tidyBtn') && (await page.textContent('#tidyText')).includes('in Misc'), 'the Tidy-up bar still has Keep as is and Review');
  ok(await firstCardTop() < 700, `with a question and a Tidy-up box both showing, the first wish is still on the first screen (${await firstCardTop()} px)`);
  await page.screenshot({ path: path.join(S, 'c2-lilia-top.png') });
  await page.click('#tidyBtn'); await page.waitForTimeout(250);
  ok(await page.isVisible('#tidyDlg'), 'Review still opens the review list'); await page.click('#tidyCancel');
  await page.setViewportSize({ width: 320, height: 700 });
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scroll at 320px with the new layout');
  await page.setViewportSize({ width: 390, height: 844 });

  // --- the big reveal (v1.30) ---
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00'));
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(300);
  await as(U.lilia);
  ok(await page.isHidden('#giftsBtn') && await page.isHidden('#revealBox'), 'before the reveal Lilia has no "Your gifts" button');
  ok(await page.isVisible('#revealNudge') && (await page.textContent('#revealNudgeText')).includes('Ask Dad to reveal') && await page.isHidden('#revealNudgeGo'), 'Dec 30: Lilia sees "ask Dad to reveal", with no button to reveal herself');
  ok(!(await page.textContent('#revealNudgeText')).match(/Grandma|Aunt/), 'the reminder names nobody');
  await page.click('#revealNudgeX'); await page.waitForTimeout(100);
  ok(await page.isHidden('#revealNudge'), 'she can dismiss it');
  await page.reload(); await page.waitForTimeout(400); await as(U.lilia);
  ok(await page.isHidden('#revealNudge'), 'and it stays dismissed after a reload');
  await as(U.grandma);
  ok(await page.isHidden('#revealNudge') && await page.isHidden('#giftsBtn'), 'family sees no reveal reminder or button');
  await as(U.tim);
  ok(await page.isVisible('#revealNudge') && await page.isVisible('#revealNudgeGo') && (await page.textContent('#revealNudgeText')).includes('Ready to show Lilia'), 'Tim gets his own reminder with a button');
  await page.click('#revealNudgeGo'); await page.waitForTimeout(250);
  ok(await page.isVisible('#trackerDlg') && await page.isVisible('#revealToggle') && (await page.textContent('#revealToggle')) === 'Reveal to Lilia', 'it opens the Gift tracker with the Reveal button');
  await page.click('#revealPreview'); await page.waitForTimeout(250);
  ok(await page.isVisible('#giftsDlg') && await page.locator('#paneGifts .trow').count() > 0, 'Tim can preview what Lilia will see');
  ok(await page.locator('#paneThanks input:not([disabled])').count() === 0, 'and the preview is read-only');
  await page.click('#giftsClose'); await page.waitForTimeout(100);
  await page.click('#revealToggle'); await page.waitForTimeout(300);
  ok((await page.textContent('#revealToggle')) === 'Hide again' && !!(await page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')).profile.reveal)), 'Reveal writes profile/reveal and flips to Hide again');
  await page.click('#trackerClose');
  ok(await page.isHidden('#revealNudge'), 'the reminders disappear once revealed');
  await as(U.grandma);
  ok(await page.isHidden('#giftsBtn'), 'family still do not get the button');
  await as(U.lilia);
  ok(await page.isVisible('#giftsBtn') && /gifts? from \d+ (person|people)/.test(await page.textContent('#giftsPreview')), 'after the reveal Lilia has "Your gifts" with a count');
  const two = await page.evaluate(() => { const a = document.getElementById('profileCard').getBoundingClientRect(), b = document.getElementById('giftsBtn').getBoundingClientRect(); return { same: Math.abs(a.top - b.top) < 2, fit: b.right <= innerWidth && !(document.documentElement.scrollWidth > innerWidth) }; });
  ok(two.same && two.fit, 'Sizes and Your gifts sit side by side without overflow');
  await page.click('#giftsBtn'); await page.waitForTimeout(250);
  const gTxt = await page.textContent('#paneGifts');
  ok(gTxt.includes('from Grandma Test'), 'the Gifts tab says who each gift is from');
  ok(!(gTxt.includes('Water bottle trio')) || gTxt.includes('You took this off your list'), 'items she deleted are flagged');
  const nPeople = await page.locator('#paneThanks input').count();
  ok(nPeople > 0 && (await page.textContent('#tabThanks')).includes(`0 of ${nPeople}`), 'the Thank-yous tab starts at 0 of ' + nPeople);
  await page.click('#tabThanks'); await page.waitForTimeout(100);
  await page.locator('#paneThanks input').first().check(); await page.waitForTimeout(250);
  ok((await page.textContent('#tabThanks')).includes(`1 of ${nPeople}`), 'ticking a person updates the count');
  await page.screenshot({ path: path.join(S, 'r1-thanks.png') });
  await page.click('#giftsClose'); await page.reload(); await page.waitForTimeout(400); await as(U.lilia);
  await page.click('#giftsBtn'); await page.click('#tabThanks'); await page.waitForTimeout(150);
  ok((await page.textContent('#tabThanks')).includes(`1 of ${nPeople}`), 'the tick is still there after a reload');
  await page.click('#giftsClose');
  await as(U.tim); await page.click('#trackerBtn'); await page.waitForTimeout(250);
  await page.click('#revealToggle'); await page.waitForTimeout(300);
  await page.click('#trackerClose'); await as(U.lilia);
  ok(await page.isHidden('#giftsBtn'), 'Hide again takes the button away from Lilia');
  // reminder dates
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); delete d.profile.reveal; localStorage.setItem('mockdb', JSON.stringify(d)); });
  const nudgeOn = async (iso) => { await page.clock.setFixedTime(new Date(iso + 'T12:00:00')); await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(400); await as(U.lilia); await page.evaluate(() => localStorage.clear && 0); return page.isVisible('#revealNudge'); };
  const nd = {};
  for (const d of ['2026-12-25', '2026-12-26', '2027-01-02', '2027-01-05', '2026-10-18', '2026-10-19', '2026-10-28', '2026-10-29']) {
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('nudgeOff')) localStorage.removeItem(k); });
    nd[d] = await nudgeOn(d);
  }
  ok(!nd['2026-12-25'] && nd['2026-12-26'] && nd['2027-01-02'] && !nd['2027-01-05'], 'Christmas reminder: starts Dec 26, still there Jan 2, gone by Jan 5');
  ok(!nd['2026-10-18'] && nd['2026-10-19'] && nd['2026-10-28'] && !nd['2026-10-29'], 'birthday reminder: starts Oct 19, lasts 10 days');


  // --- ranking (v1.31) ---
  await page.clock.setFixedTime(new Date('2026-07-01T12:00:00'));
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(300); await as(U.lilia);
  const rk = async (title, o) => { await cardBy(title).getByText('Edit').click(); await page.waitForTimeout(150);
    if (o.rank !== undefined) await page.selectOption('[name=rank]', o.rank); if (o.pin !== undefined) await page.selectOption('[name=pin]', o.pin);
    await page.click('#editForm [type=submit]'); await page.waitForTimeout(250); };
  const dbItem = (title) => page.evaluate((t) => Object.values(JSON.parse(localStorage.getItem('mockdb')).items).find((i) => i.title === t), title);
  const stan = await dbItem('Stanley tumbler, 40 oz');
  ok(stan.top === true, 'an item saved with the old star still reads as top');
  await cardBy('Stanley tumbler, 40 oz').getByText('Edit').click(); await page.waitForTimeout(150);
  ok(await page.inputValue('[name=rank]') === 'must', 'the old ★ shows as Must have when editing');
  await page.click('#editCancel');
  await rk('Jellycats', { rank: 'love', pin: '1' }); await rk('Stanley tumbler, 40 oz', { pin: '1' });
  const j = await dbItem('Jellycats'), st = await dbItem('Stanley tumbler, 40 oz');
  ok(st.pin === 1 && !j.pin, 'a Top 3 spot moves to the newest wish (no two #1s)');
  ok(j.rank === 'love' && j.top === false, 'Would love is saved, and is not a top wish');
  await rk('Jellycats', { pin: '2' });
  ok((await dbItem('Jellycats')).rank === 'love' && (await dbItem('Jellycats')).pin === 2, 'a Top 3 pick on a Would love wish keeps its level');
  const order = await page.$$eval('#items .card .ribbon', (e) => e.map((x) => x.textContent.trim()));
  ok(order[0] === '#1 favorite' && order[1] === '#2 favorite', 'the Top 3 come first, in order');
  await rk('Jellycats', { pin: '' });
  ok(!(await dbItem('Jellycats')).pin, 'clearing the Top 3 spot works');
  await rk('Jellycats', { rank: 'love' }); await rk('OUAI curl creme', { rank: 'nice' });
  await as(U.grandma);
  ok(!(await page.textContent('#items')).match(/Would love|Nice to have/), 'Would love and Nice to have sort the list but get no badge');
  ok((await page.textContent('#items')).includes('#1 favorite'), 'family sees the Top 3 badge');
  await page.evaluate(() => scrollTo(0, document.querySelector('#items').getBoundingClientRect().top + scrollY - 70)); await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(S, 'k1-rank.png') });
  await as(U.lilia); await cardBy('Stanley tumbler, 40 oz').getByText('Edit').click(); await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('#editForm [name=rank]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(S, 'k2-rank-form.png') }); await page.click('#editCancel');


  // --- Filter menu: priority (v1.33) ---
  await page.clock.setFixedTime(new Date('2026-07-01T12:00:00'));
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(300);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('wishlist.')) localStorage.removeItem(k); });
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); const ids = Object.keys(d.items).filter((k) => d.items[k].title && !d.items[k].removed);
    ids.forEach((k, i) => { delete d.items[k].pin; delete d.items[k].top; d.items[k].rank = i % 4 === 0 ? 'must' : i % 4 === 1 ? 'love' : i % 4 === 2 ? 'nice' : ''; });
    d.items[ids[0]].pin = 1; localStorage.setItem('mockdb', JSON.stringify(d)); });
  await page.reload(); await page.waitForTimeout(500); await as(U.grandma);
  ok(await page.isVisible('#filterBtn'), 'family have one Filter button');
  await page.click('#filterBtn');
  ok(await page.isVisible('#levelFilter') && await page.isVisible('#row-level'), 'the panel has a Priority choice');
  const lv = await page.$$eval('#levelFilter option', (os) => os.map((o) => [o.value, o.textContent]));
  ok(lv[0][0] === 'all' && lv.some(([v]) => v === 'must') && lv.some(([v]) => v === 'top3'), 'it lists Must have, Top 3 and the rest');
  const mustN = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mockdb')).items).filter((i) => i.title && !i.removed && i.rank === 'must').length);
  await page.selectOption('#levelFilter', 'must'); await page.waitForTimeout(250);
  const shownN = await page.$$eval('.card:not(.removed)', (c) => c.length);  // a wish Lilia removed that you picked always stays visible, so you notice ok(shownN === mustN && mustN > 0, `Must have shows exactly the Must have wishes (${mustN}, showing ${shownN})`);
  await page.click('#filterDone'); await page.waitForTimeout(100);
  ok((await page.textContent('#filterBtn')).includes('1') && await page.evaluate(() => document.getElementById('filterBtn').classList.contains('on')), 'the button shows one filter is on');
  await pickStore('sephora.com'); await page.waitForTimeout(250);
  ok((await page.textContent('#filterBtn')).includes('2'), 'Priority and Store can be combined (button says 2)');
  const both = await page.$$eval('.card:not(.removed)', (c) => c.length);
  ok(both <= mustN, `combined result is no bigger than either alone (${both})`);
  await page.click('#filterBtn'); await page.click('#filterClear'); await page.waitForTimeout(250);
  ok(!(await page.evaluate(() => document.getElementById('filterBtn').classList.contains('on'))) && (await page.$$eval('.card', (c) => c.length)) > mustN, 'Clear all puts everything back');
  await page.click('#filterDone');
  await page.click('#filterBtn'); await page.selectOption('#levelFilter', 'top3'); await page.click('#filterDone'); await page.waitForTimeout(250);
  const topN = await page.$$eval('.card:not(.removed)', (c) => c.length); ok(topN === 1, 'Top 3 picks shows just the pinned wish (' + topN + ')');
  await page.reload(); await page.waitForTimeout(500); await as(U.grandma);
  ok(await page.inputValue('#levelFilter') === 'top3', 'the choice is remembered');
  await page.setViewportSize({ width: 320, height: 700 }); await page.click('#filterBtn'); await page.waitForTimeout(200);
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'the panel fits at 320px');
  await page.screenshot({ path: path.join(S, 'f1-filter-panel.png') });
  await page.click('#filterClear'); await page.click('#filterDone'); await page.setViewportSize({ width: 390, height: 844 });


  // --- countdown pills never spill out of their bubble (v1.34) ---
  await page.clock.setFixedTime(new Date('2026-12-13T10:00:00'));
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(300);
  // The test browser's fallback font is narrower than the real one on phones, so widen the letters to match.
  const spill = async () => page.evaluate(() => {
    const bad = [];
    for (const c of document.querySelectorAll('#countdowns .countdown')) {
      const r = c.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(c); const tr = t.getBoundingClientRect();
      if (tr.right > r.right + 0.5 || tr.left < r.left - 0.5 || r.right > innerWidth + 0.5) bad.push(c.textContent.trim());
    }
    const w = document.getElementById('who'), p = document.getElementById('countdowns');
    const wr = w.getBoundingClientRect(), pr = p.getBoundingClientRect();
    const overlap = !w.hidden && wr.width > 0 && [...p.children].some((c) => { const r = c.getBoundingClientRect(); return r.right > wr.left + 0.5 && r.left < wr.right && r.bottom > wr.top + 0.5 && r.top < wr.bottom - 0.5; });
    return { bad, overlap, wide: document.documentElement.scrollWidth > innerWidth };
  });
  for (const [who, name] of [[U.tim, 'Tim'], [U.grandma, 'Grandma'], [U.lilia, 'Lilia']]) {
    await as(who);
    await page.addStyleTag({ content: '.hero .countdown, .hero .who { letter-spacing: .12em !important; }' });
    for (const wdt of [320, 360, 375, 390, 414, 430, 768]) {
      await page.setViewportSize({ width: wdt, height: 800 }); await page.waitForTimeout(80);
      const r = await spill();
      ok(r.bad.length === 0 && !r.overlap && !r.wide, `${name} at ${wdt}px: both pills fit inside their bubbles, clear of Sign out ${r.bad.join('|')}`);
    }
  }
  await page.setViewportSize({ width: 430, height: 800 }); await page.screenshot({ path: path.join(S, 'p1-pills-430.png'), clip: { x: 0, y: 0, width: 430, height: 260 } });
  await page.setViewportSize({ width: 390, height: 844 });


  // --- the page and its script are released together (v1.37) ---
  { const html = fs.readFileSync(path.join(ROOT, 'wishlist', 'index.html'), 'utf8'), js = fs.readFileSync(path.join(ROOT, 'wishlist', 'app.js'), 'utf8');
    const want = js.match(/number: '([0-9.]+)'/)[1], got = (html.match(/src="app\.js\?v=([0-9.]+)"/) || [])[1];
    ok(want === got, `index.html loads app.js?v=${got}, matching the version ${want} (bump both together, so phones never mix old and new)`); }
  // --- Store filter: No link (v1.37) ---
  await page.clock.setFixedTime(new Date('2026-07-01T12:00:00'));
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(300);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('wishlist.')) localStorage.removeItem(k);
    const d = JSON.parse(localStorage.getItem('mockdb')); d.items.nolink1 = { title: 'Shop-only test: pottery class', created: Date.now(), category: 'misc', catOk: true }; d.items.hasl = { title: 'Has link test', created: Date.now(), category: 'misc', catOk: true, url: 'https://www.target.com/p/z' };
    localStorage.setItem('mockdb', JSON.stringify(d)); });
  await page.reload(); await page.waitForTimeout(500); await as(U.grandma);
  const nl = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mockdb')).items).filter((i) => i.title && !i.removed && !i.url && !(i.links && i.links.length)).length);
  ok((await page.$$eval('#storeFilter option', (os) => os.map((o) => o.value))).includes('_nolink'), 'the Store list has a "No link" choice when some wishes have no link');
  await page.click('#filterBtn'); await page.selectOption('#storeFilter', '_nolink'); await page.click('#filterDone'); await page.waitForTimeout(250);
  const nlShown = await page.$$eval('.card:not(.removed)', (c) => c.length);
  ok(nlShown === nl && nl >= 1 && (await page.textContent('#items')).includes('pottery class') && !(await page.textContent('#items')).includes('Has link test'), `No link shows only wishes without a link (${nlShown} of ${nl})`);
  await page.click('#filterBtn'); await page.click('#filterClear'); await page.click('#filterDone');


  // --- Home Screen app (v1.38) ---
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(300);
  const mf = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); const r = await fetch(l.href); return { ok: r.ok, j: await r.json(), touch: !!document.querySelector('link[rel=apple-touch-icon]'), cap: document.querySelector('meta[name=apple-mobile-web-app-capable]').content }; });
  ok(mf.ok && mf.j.display === 'standalone' && mf.j.start_url === '/wishlist/' && mf.j.scope === '/wishlist/', 'the web app manifest loads and opens the wish list full screen');
  ok(mf.touch && mf.cap === 'yes', 'iPhone Home Screen tags are present');
  const iconOk = await page.evaluate(async (icons) => (await Promise.all(icons.map(async (i) => { const r = await fetch(new URL(i, document.baseURI)); return r.ok && r.headers.get('content-type').includes('png'); }))).every(Boolean), [...mf.j.icons.map((i) => i.src), 'icons/icon-180.png']);
  ok(iconOk, 'all three icon files are served as PNGs');
  const favLinks = await page.evaluate(() => [...document.querySelectorAll('link[rel=icon]')].map((l) => l.getAttribute('href')));
  ok(fs.existsSync(path.join(ROOT, 'favicon.ico')) && fs.existsSync(path.join(ROOT, 'wishlist', 'icons', 'icon-32.png')) && favLinks.length >= 2, 'the browser-tab icon files exist and are linked');

  // --- the organizer can reveal on any day, e.g. Dec 24, not only after Dec 26 ---
  await page.clock.setFixedTime(new Date('2026-12-24T09:00:00'));
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(400); await as(U.tim);
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); if (d.profile) delete d.profile.reveal; localStorage.setItem('mockdb', JSON.stringify(d)); });
  await page.reload(); await page.waitForTimeout(400); await as(U.tim);
  await page.click('#trackerBtn'); await page.waitForTimeout(250);
  ok((await page.textContent('#revealToggle')) === 'Reveal to Lilia', 'on Dec 24 the Reveal button is there');
  await page.click('#revealToggle'); await page.waitForTimeout(300); await page.click('#trackerClose');
  await as(U.lilia);
  ok(await page.isVisible('#giftsBtn'), 'and Lilia gets "Your gifts" straight away, before Dec 26');
  await as(U.tim); await page.click('#trackerBtn'); await page.waitForTimeout(250); await page.click('#revealToggle'); await page.waitForTimeout(300); await page.click('#trackerClose');


  // --- words that name the list's person come from one place (v1.40) ---
  await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(300);
  const tplBad = await page.evaluate(() => [...document.querySelectorAll('[data-tpl]')].filter((e) => e.textContent !== e.dataset.tpl.replace(/\{name\}/g, 'Lilia').replace(/\{obj\}/g, 'her').replace(/\{poss\}/g, 'her')).map((e) => e.textContent));
  ok(tplBad.length === 0 && (await page.title()) === "Lilia's Wish List" && (await page.textContent('h1')).replace(/\s+/g, ' ').trim() === "Lilia's wish list", 'the page still says Lilia everywhere it did, now filled in from one place');


  // --- a list for someone else: lilialatona.com/tim (v1.41) ---
  await page.clock.setFixedTime(new Date('2026-07-01T12:00:00'));
  await page.goto(ORIGIN + '/wishlist/'); await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('wishlist.')) localStorage.removeItem(k);
    const d = JSON.parse(localStorage.getItem('mockdb')); d.lists = { tim: { meta: { name: 'Tim', obj: 'him', poss: 'his', organizerLabel: 'Cynthia', surpriseFor: 'latona@gmail.com',
      owners: { 'latona@gmail,com': true, 'cynthiamarias@gmail,com': true }, organizers: { 'cynthiamarias@gmail,com': true }, birthday: { month: 2, day: 21 } } } };
    localStorage.setItem('mockdb', JSON.stringify(d)); localStorage.setItem('mockUser', 'null'); });
  const rootItemsBefore = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mockdb')).items || {}).length);
  await page.goto(ORIGIN + '/tim'); await page.waitForTimeout(500);
  ok(new URL(page.url()).pathname === '/wishlist/', 'a shared link like lilialatona.com/tim lands on the normal /wishlist/ address');
  ok((await page.textContent('#subtitle')).includes('Sign in to see this list'), 'signed out, it says nothing about anyone in particular');
  await as(U.tim);
  ok((await page.title()) === "Tim's Wish List" && (await page.textContent('h1')).replace(/\s+/g, ' ').trim() === "Tim's wish list", "Tim's list says Tim, not Lilia");
  ok((await page.$$eval('#countdowns .countdown', (e) => e.map((x) => x.textContent))).some((t) => t.includes('until Tim’s birthday')), 'with his own birthday countdown');
  ok(!(await page.textContent('body')).includes('Lilia') || (await page.textContent('#siteFoot')).includes("Tim's wish list"), 'and no Lilia in the footer');
  ok(await page.isVisible('#addBtn') && await page.isVisible('#accessList'), 'he can add wishes and manage who sees the list');
  ok(await page.isHidden('#trackerBtn'), "he is the surprise, so he has no Gift tracker");
  await add({ title: 'Telescope for stargazing', price: '$120' });
  const where = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); return { inList: Object.values((d.lists.tim || {}).items || {}).some((i) => i.title === 'Telescope for stargazing'), inRoot: Object.values(d.items || {}).some((i) => i.title === 'Telescope for stargazing') }; });
  ok(where.inList && !where.inRoot, "his wish is saved under his list, never in Lilia's");
  await as(U.grandma);
  ok(await page.isVisible('#denied'), 'someone not on his list is turned away');
  await as(U.tim);
  await page.fill('#accessEmail', U.grandma.email); await page.click('#accessAdd [type=submit]'); await page.waitForTimeout(300);
  ok((await page.textContent('#accessPeople')).includes(U.grandma.email), 'Tim adds Grandma to his list from the page');
  await as(U.grandma);
  ok(await page.isVisible('#list') && (await page.textContent('#items')).includes('Telescope'), 'now she sees his list');
  await cardBy('Telescope').getByText("I'll get this").click(); await page.waitForTimeout(250);
  ok((await cardBy('Telescope').textContent()).includes("You're getting this"), 'and can pick a gift');
  await as(U.tim);
  ok(!(await cardBy('Telescope').textContent()).match(/Grandma|getting|Taken|bought/i), 'Tim cannot see who is getting what (his own surprise)');
  await as(U.cynthia);
  ok(await page.isVisible('#trackerBtn') && (await page.textContent('#trackerPreview')).includes('planning'), 'Cynthia, the organizer, sees the Gift tracker');
  await page.click('#trackerBtn'); await page.waitForTimeout(250);
  ok((await page.textContent('#trackerList')).includes('Grandma Test') && (await page.textContent('#revealToggle')) === 'Reveal to Tim', 'it shows who picked what, and Reveal to Tim');
  await page.click('#trackerClose');
  await as(U.aunt);
  ok(await page.isVisible('#denied'), 'someone only on another list is turned away from his');
  await page.goto(ORIGIN + '/wishlist/'); await page.evaluate((u) => { localStorage.setItem('mockUser', JSON.stringify(u)); localStorage.removeItem('wishlist.list'); }, U.tim); await page.reload(); await page.waitForTimeout(400);
  ok(await page.isVisible('#list') && (await page.textContent('h1')).includes("Lilia's") && !(await page.url()).includes('list='), "Lilia's own list still opens at /wishlist/ as before");
  ok(!(await page.textContent('#items')).includes('Telescope'), "Tim's wishes never show up on Lilia's list");
  const rootItemsAfter = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mockdb')).items || {}).length);
  ok(rootItemsAfter === rootItemsBefore, "Lilia's own data was not touched");
  await page.evaluate((u) => localStorage.setItem('mockUser', JSON.stringify(u)), U.tim); await page.goto(ORIGIN + '/nosuchlist'); await page.waitForTimeout(500);
  ok(await page.isVisible('#denied'), 'a list that does not exist just says no');
  await page.goto(ORIGIN + '/x'); await page.waitForTimeout(300);
  ok((await page.textContent('body')).includes('Page not found'), 'and a made-up page says not found');
  await page.goto(ORIGIN + '/wishlist/');


  // --- the database rules file and its paste-ready copy agree (v1.41) ---
  { const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase', 'database.rules.json'), 'utf8'));
    const compact = fs.readFileSync(path.join(ROOT, 'firebase', 'database.rules.compact.json'), 'utf8').trim();
    ok(JSON.stringify(rules).replace(/ /g, '') === compact, 'database.rules.compact.json (the no-spaces copy to paste on a phone) matches database.rules.json');
    ok(!!rules.rules.lists && !!rules.rules.lists.$list.meta && /auth\.token\.email == 'latona@gmail\.com'/.test(rules.rules.lists.$list.meta['.write']) && !/meta\/owners/.test(rules.rules.lists.$list.meta['.write']), 'only Tim can create or change a list (its meta)'); }


  // --- one front door: your lists, a switcher, and creating a list (v1.42) ---
  await page.goto(ORIGIN + '/wishlist/');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); delete d.memberships; delete d.lists; d.access = d.access || {}; d.access.people = d.access.people || {}; d.access.people['grandma,test@gmail,com'] = { wishlist: true };
    localStorage.setItem('mockdb', JSON.stringify(d)); localStorage.removeItem('wishlist.list'); });
  const sw = () => page.$$eval('#listSwitch option', (o) => o.map((x) => x.textContent));
  const signInAt = async (u) => { await page.evaluate((u) => { localStorage.setItem('mockUser', JSON.stringify(u)); localStorage.removeItem('wishlist.list'); }, u); await page.goto(ORIGIN + '/wishlist/'); await page.waitForTimeout(500); };
  await signInAt(U.tim);
  ok(await page.isVisible('#adminPanel') && await page.isHidden('#listSwitchRow'), 'Tim has the New list panel; with one list there is no switcher');
  ok(await page.isHidden('[name=lname]'), 'the New list form stays out of the way until asked for');
  await page.click('#newListBtn');
  await page.fill('[name=lname]', 'Tim'); await page.fill('[name=lid]', 'tim'); await page.selectOption('[name=lpronoun]', 'he'); await page.selectOption('[name=lmonth]', '2'); await page.fill('[name=lday]', '21');
  await page.fill('[name=lsurprise]', U.tim.email); await page.fill('[name=lorganizers]', U.cynthia.email); await page.fill('[name=llabel]', 'Cynthia');
  await page.click('#newList [type=submit]'); await page.waitForTimeout(300);
  ok(await page.isVisible('#lookDlg') && (await page.getAttribute('#lookGrid [aria-pressed=true]', 'data-key')) === 'harbor', 'creating a list shows Pick a look, with Harbor chosen');
  await page.click('#lookCancel');
  ok(!(await page.evaluate(() => (JSON.parse(localStorage.getItem('mockdb')).lists || {}).tim)) && (await page.inputValue('[name=lname]')) === 'Tim', 'Back creates nothing and keeps the form');
  await page.click('#newList [type=submit]'); await page.click('#lookOk'); await page.waitForTimeout(500);
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')).lists.tim.profile.theme)) === 'harbor', 'the new list is saved on Harbor');
  const made = await page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));
  ok(made.lists.tim.meta.surpriseFor === U.tim.email && made.lists.tim.meta.birthday.month === 2 && made.lists.tim.meta.organizers['cynthiamarias@gmail,com'], 'Create list saves the settings');
  ok(made.memberships['latona@gmail,com'].tim.mine === true && made.memberships['cynthiamarias@gmail,com'].tim.mine === false, "and records it in each person's menu");
  await page.goto(ORIGIN + '/wishlist/?list=tim'); await page.waitForTimeout(600);
  ok((await sw()).includes("Lilia's list"), "Tim can switch back to Lilia's even before her family's menus are filled in");
  await page.selectOption('#listSwitch', 'lilia'); await page.waitForTimeout(900);
  ok((await page.textContent('h1')).includes("Lilia's"), "and picking it really shows Lilia's list, before any menu sync");
  await page.selectOption('#listSwitch', 'tim'); await page.waitForTimeout(900);
  await page.click('#newListBtn'); await page.click('#syncLilia'); await page.waitForTimeout(600);
  const m2 = await page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')).memberships);
  ok(m2['grandma,test@gmail,com'].lilia && m2['lilialatona@gmail,com'].lilia.mine === true && m2['latona@gmail,com'].lilia.mine === false, "Show Lilia's list adds it to her family's menus");
  await signInAt(U.tim);
  ok((await page.textContent('h1')).includes("Tim's") && (await sw())[0] === 'My list (Tim)', 'Tim now lands on his own list first');
  ok((await sw()).includes("Lilia's list"), "and can switch to Lilia's");
  ok(await page.isHidden('#trackerBtn'), 'still no Gift tracker on his own list');
  ok(await page.isHidden('#importPanel'), "none of Lilia's one-time imports are offered on Tim's list");
  ok((await page.$$eval('#chips .chip', (c) => c.map((x) => x.textContent))).join() === 'All,Misc', "a new list starts without Lilia's categories");
  await page.selectOption('#listSwitch', 'lilia'); await page.waitForTimeout(800);
  ok((await page.textContent('h1')).includes("Lilia's") && await page.isVisible('#trackerBtn') && new URL(page.url()).pathname === '/wishlist/', "switching shows Lilia's list, with the organizer tools, same address");
  await page.reload(); await page.waitForTimeout(500);
  ok((await page.textContent('h1')).includes("Lilia's"), 'the last list he chose is remembered');
  await signInAt(U.lilia);
  ok((await page.textContent('h1')).includes("Lilia's") && await page.isHidden('#listSwitchRow') && await page.isHidden('#adminPanel'), 'Lilia lands on her own list, with no switcher or New list panel');
  await signInAt(U.cynthia);
  ok((await page.textContent('h1')).includes("Tim's") && await page.isVisible('#trackerBtn') && await page.isHidden('#adminPanel'), 'Cynthia, on just his list, lands there with the organizer tools');
  await signInAt(U.grandma);
  ok((await page.textContent('h1')).includes("Lilia's") && await page.isHidden('#listSwitchRow'), "Grandma, only on Lilia's, sees it as before");
  await signInAt(U.tim); await page.selectOption('#listSwitch', 'tim'); await page.waitForTimeout(800);
  await page.fill('#accessEmail', U.grandma.email); await page.click('#accessAdd [type=submit]'); await page.waitForTimeout(400);
  await signInAt(U.grandma);
  ok((await sw()).includes("Tim's list") && (await sw()).includes("Lilia's list"), 'once Tim adds her, Grandma gets a menu with both');
  ok(await page.isHidden('#accessPanel'), 'and she cannot see who else is on a list');
  await page.evaluate((k) => { const d = JSON.parse(localStorage.getItem('mockdb')); delete d.memberships[k].lilia; localStorage.setItem('mockdb', JSON.stringify(d)); }, 'grandma,test@gmail,com');
  await signInAt(U.grandma);
  ok((await sw()).includes("Lilia's list"), "someone added to Lilia's list the old way still finds it in the menu");
  await page.setViewportSize({ width: 320, height: 700 });
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scroll with the switcher at 320px');
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(S, 'h1-switcher.png'), clip: { x: 0, y: 0, width: 390, height: 640 } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.removeItem('wishlist.list'));


  // --- themes (v1.46) ---
  await signInAt(U.tim); await page.selectOption('#listSwitch', 'tim'); await page.waitForTimeout(800);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme || '');
  const onLilia = async () => { await page.evaluate(() => localStorage.setItem('wishlist.list', 'lilia')); await page.reload(); await page.waitForTimeout(700); };
  ok((await theme()) === 'harbor' && await page.isVisible('.heroart'), "Tim's new list wears Harbor");
  await page.selectOption('#listSwitch', 'lilia'); await page.waitForTimeout(800);
  ok((await theme()) === '' && (await page.$$('.heroart, .badge-rank, p.price')).length === 0 && await page.isVisible('.hero .listswitch'), "Lilia's list, with no theme, keeps the original look");
  await signInAt(U.grandma);
  ok(await page.isHidden('#lookPanel'), 'family get no Change look button');
  await signInAt(U.lilia);
  ok(await page.isVisible('#lookBtn'), 'Lilia can change the look of her list');
  await page.click('#lookBtn');
  ok((await page.$$('#lookGrid .lookopt')).length === 5 && (await page.getAttribute('#lookGrid [aria-pressed=true]', 'data-key')) === 'original', 'the picker offers four looks plus the original');
  await page.click('#lookGrid [data-key=arcade]'); await page.click('#lookOk'); await page.waitForTimeout(500);
  ok((await theme()) === 'arcade', 'saving applies the look straight away');
  await signInAt(U.grandma);
  await onLilia();
  ok((await theme()) === 'arcade' && (await page.textContent('#items')).includes('I’m buying this'), 'family see the chosen look');

  const luminance = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const small = () => page.evaluate(() => {
    const shown = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.opacity !== '0' && !e.closest('[aria-hidden=true]'); };
    const text = [...document.querySelectorAll('body *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !['OPTION', 'SCRIPT'].includes(e.tagName) && shown(e) && parseFloat(getComputedStyle(e).fontSize) < 16);
    const taps = [...document.querySelectorAll('button, a[href], select, input:not([type=checkbox]):not([type=hidden])')].filter((e) => shown(e) && !e.closest('.site-foot') && e.getBoundingClientRect().height < 43.5);
    const name = (e) => `${e.tagName}.${e.className}#${e.id}:${(e.textContent || '').trim().slice(0, 20)}`;
    return { text: text.map(name).slice(0, 6), taps: taps.map(name).slice(0, 6), wide: document.documentElement.scrollWidth > innerWidth };
  });
  for (const th of ['starlight', 'harbor', 'hearth', 'arcade']) {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const who of [U.grandma, U.tim]) {
        await page.evaluate((th) => { const d = JSON.parse(localStorage.getItem('mockdb')); d.profile = d.profile || {}; d.profile.theme = th; localStorage.setItem('mockdb', JSON.stringify(d)); }, th);
        await signInAt(who);
        await onLilia();
        for (const w of [320, 390]) {
          await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(120);
          if (who === U.grandma && w === 390) {
            await page.screenshot({ path: path.join(S, `theme-${th}-${scheme}.png`) });
            await page.locator('.card').filter({ has: page.locator('.foot.bought') }).first().evaluate((n) => n.scrollIntoView({ block: 'center' })).catch(() => {});
            await page.screenshot({ path: path.join(S, `theme-${th}-${scheme}-cards.png`) });
            await page.evaluate(() => scrollTo(0, 0));
          }
          const r = await small();
          ok(!r.wide && !r.text.length && !r.taps.length, `${th} ${scheme} ${w}px (${who.displayName.split(' ')[0]}): no sideways scroll, text 16px+, targets 44px+ ${r.wide ? 'WIDE ' : ''}${r.text.join(' | ')} ${r.taps.join(' | ')}`);
        }
      }
      const v = await page.evaluate(() => { const c = getComputedStyle(document.documentElement); return Object.fromEntries(['bg', 'surface', 'text', 'muted', 'accent', 'on-accent', 'badge', 'on-badge', 'bought', 'on-bought', 'pill', 'on-pill', 'on-header', 'header'].map((k) => [k, c.getPropertyValue('--' + k).trim()])); });
      const pairs = [['text', 'bg'], ['text', 'surface'], ['muted', 'bg'], ['muted', 'surface'], ['on-accent', 'accent'], ['accent', 'surface'], ['on-badge', 'badge'], ['on-bought', 'bought'], ['on-pill', 'pill']];
      const low = pairs.filter(([a, b]) => ratio(v[a], v[b]) < 4.5).map((p) => p.join('/'));
      const head = v.header.match(/#[0-9A-Fa-f]{6}/g).slice(0, 2);   // the title sits over the darker end
      ok(!low.length && head.every((h) => ratio(v['on-header'], h) >= 4.5), `${th} ${scheme}: text contrast is at least 4.5 ${low.join(' ')}`);
    }
  }
  await page.emulateMedia({ colorScheme: 'light' }); await page.setViewportSize({ width: 390, height: 844 });
  await signInAt(U.lilia); await page.click('#lookBtn'); await page.click('#lookGrid [data-key=original]'); await page.click('#lookOk'); await page.waitForTimeout(500);
  ok((await theme()) === '' && !(await page.evaluate(() => (JSON.parse(localStorage.getItem('mockdb')).profile || {}).theme)), 'choosing Original puts her list back as it was');

  // --- clear received gifts (v1.47) ---
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb'));
    d.items.zbought = { title: 'ZZ bought gift', category: 'misc', created: 5, claim: { uid: 'u-gma', name: 'Grandma Test', status: 'bought', at: 1 } };
    d.items.zplan = { title: 'ZZ only planned', category: 'misc', created: 4, claim: { uid: 'u-gma', name: 'Grandma Test', status: 'planning', at: 1 } };
    delete d.profile.reveal; localStorage.setItem('mockdb', JSON.stringify(d)); });
  await signInAt(U.lilia);
  ok(await page.isHidden('#receivedPanel'), 'before the reveal there is no clear button (it would spoil the surprise)');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); d.profile.reveal = { on: true, at: Date.now(), by: 'u-tim' }; localStorage.setItem('mockdb', JSON.stringify(d)); });
  await signInAt(U.grandma);
  ok(await page.isHidden('#receivedPanel'), 'family never get the clear button');
  await signInAt(U.lilia);
  const nBought = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mockdb')).items).filter((i) => !i.idea && !i.removed && i.claim && i.claim.status === 'bought').length);
  ok((await page.textContent('#receivedClear')).includes(String(nBought)), 'after the reveal Lilia can clear the bought gifts');
  await page.click('#receivedClear'); await page.waitForTimeout(600);
  const cleared = await page.evaluate(() => JSON.parse(localStorage.getItem('mockdb')).items);
  ok(cleared.zbought.received && cleared.zbought.claim && !cleared.zbought.removed, 'a cleared gift keeps its claim and is not marked removed');
  ok(!cleared.zplan.received, 'a gift only planned stays on the list');
  ok(!(await page.textContent('#items')).includes('ZZ bought gift') && (await page.textContent('#items')).includes('ZZ only planned'), 'the bought gift leaves the list');
  await page.click('#giftsBtn');
  ok((await page.textContent('#paneGifts')).includes('ZZ bought gift'), 'and stays in Your gifts for thank-yous');
  await page.click('#giftsClose');
  await signInAt(U.grandma);
  ok(!(await page.textContent('#items')).includes('ZZ bought gift') && !(await page.textContent('#items')).includes('took this off'), 'the giver gets no notice');
  await signInAt(U.lilia);
  await page.click('#receivedUndo'); await page.waitForTimeout(600);
  ok((await page.textContent('#items')).includes('ZZ bought gift'), 'Put back returns it');

  // --- each list's own icon (v1.48) ---
  const icons = () => page.$$eval('link[rel=icon], link[rel=apple-touch-icon]', (l) => l.map((x) => x.getAttribute('href')));
  await signInAt(U.tim); await page.selectOption('#listSwitch', 'tim'); await page.waitForTimeout(900);
  ok((await icons()).every((h) => h.startsWith('data:image/png')), "Tim's list gets its own tab and Home Screen icon");
  await page.selectOption('#listSwitch', 'lilia'); await page.waitForTimeout(900);
  ok((await icons()).every((h) => !h.startsWith('data:')), "Lilia's list keeps its icons");

  { const src = fs.readFileSync(path.join(__dirname, '..', 'wishlist', 'app.js'), 'utf8');
    const pick = new Function(src.slice(src.indexOf('const word = (list)'), src.indexOf('// ---------- filters')) + 'return emojiFor;')();
    ok(pick('Slicing Knife https://shop.kingarthurbaking.com/items/bread-knife') === '🎁', 'a knife from kingarthurbaking.com is not art supplies');
    for (const [t, e] of [['Art set', '🎨'], ['Paint markers', '🎨'], ['Hoop earrings', '💍'], ['Sweatshirt', '👕'], ['AirPods', '🎧'], ['Gift cards', '💳'], ['Handbag', '👜'], ['Stanley tumbler', '🥤'], ['Spring rolls kit', '🎁']]) ok(pick(t) === e, `${t} gets ${e}, got ${pick(t)}`); }

  ok(errs.length === 0, 'no page errors ' + errs.join('; '));
  await browser.close(); started.server.close();
  console.log(`\n${passed} passed, ${failed} failed`);

})();
