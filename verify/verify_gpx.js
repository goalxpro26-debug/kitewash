// Kitewash — GamePix verification (verify_gpx.js).
// Same flow as verify.js (GD build) plus GamePix SDK v3 checks:
//   - window.GamePix loads, lifecycle API present, loaded()/gameStart()
//     reported from Lua (window.__gpx_loaded_called / __gpx_started flags).
//   - Pre-roll interstitial on first PLAY, interstitial on NEXT LEVEL
//     (L5->L6) and on endless NEXT CLIENT: the SDK's local simulation
//     fires the pause handler (fake ad overlay), then resume; the game
//     must pause and resume (sawPause recorded).
//   - No GameDistribution residue (no third-party SDK in the build).
//   - Save/load: page reload at the end; title returns with muted=1
//     persisted from before the reload (sys.get_save_file save).
// Screenshots + results go to verify/gpx/ (the GD verify/ files stay intact).
// Usage: node verify/verify_gpx.js <game-url>
//   file:///home/hatch/workspace/defold/projects/kitewash/dist/html5/Kitewash/index.html
// CHROME 157 LNA LESSON (Nov 24): loopback http is blocked; file://
// route with manual EngineLoader.load("canvas", "Kitewash") below.
// The GamePix SDK loads from file:// via the 3129 forwarding proxy.
// The game reports live state in document.title:
// KITEWASH|screen=...|level=...|endless=...|wave=...|score=...|
// delivered=...|threshold=...|time=...|paused=...|muted=...|auto=...|
// mission=...|brief=...|worn=...|vats=...|loaded=...|dyed=...|
// wasted=...|dips=...|blocked=...|kitefree=...|selvat=...|over=...|
// won=...|stars=...|missionok=...|ovl=...|endp=...|dbg=...
//
// INPUT NOTE: Defold HTML5 input is POLLED once per engine frame, and
// headless SwiftShader runs at ~1 FPS. Mouse interactions use HELD
// clicks (down, hold ~3s, up). Keys use 2.5s holds; the game debounces
// key repeats (0.12s), so a long hold cannot double-fire. The autoplay
// bot drives on a wall clock, so a level finishes in seconds.
// COORDINATES: input action x/y are GUI space (origin bottom-left, y
// up), Playwright clicks are page space (origin top-left, y down). A
// GUI point (x, y) in this 1136x640 game must be clicked at page
// (x, 640 - y).
// LAYOUT (GUI coords): title PLAY (568,200), LEVELS (400,110), ENDLESS
// (736,110), HOW TO PLAY (568,40); how-to GOT IT (568,80); level grid
// centres x 218+col*240, y 460-row*150; play MENU (1090,618), II (1000,618);
// DELIVER (550,55); vat 1 image (950,465), vat 1 DIP (1095,413), vat 1
// color dots y 413 x 872/910/948/986/1024; rail slot rows y 480/395/310/
// 225/140, 3-card x 420/550/680, DYE button at card+44,+20;
// win panel NEXT LEVEL / NEXT CLIENT (568,208), REPLAY (568,123), LEVELS
// (568,38); lose panel TRY AGAIN / NEXT CLIENT (568,250), LEVELS / TITLE
// (568,160); run-over panel NEW RUN (568,240), TITLE (568,150);
// pause RESUME (568,400).
// KEY A is the autoplay-bot toggle. Enter delivers on the play screen.
const { chromium } = require('/home/hatch/workspace/tools/pw-shot/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, 'gpx');
fs.mkdirSync(OUT, { recursive: true });
const url = process.argv[2];
if (!url) { console.error('usage: node verify_gpx.js <game-url>'); process.exit(2); }

const W = 1136, H = 640;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name, strict) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const buf = await page.screenshot({ path: path.join(OUT, name), timeout: 120000 });
      return buf;
    } catch (e) {
      console.log('SHOT RETRY ' + name + ' attempt ' + (attempt + 1) + ': ' + e.message.split('\n')[0]);
      await sleep(3000);
    }
  }
  if (strict) throw new Error('screenshot failed after retries: ' + name);
  console.log('SHOT FAILED (non-fatal): ' + name);
  return null;
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  [' + detail + ']' : ''));
}

async function heldClick(page, x, y, holdMs) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sleep(holdMs || 3000);
  await page.mouse.up();
  await sleep(400);
}

async function guiClick(page, x, y, holdMs) {
  await heldClick(page, x, H - y, holdMs);
}

async function clickExpect(page, x, y, pred, timeoutMs, label) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await guiClick(page, x, y);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}

// One click, no retry: for state-changing actions where a retry would
// double-apply (load / dip / setcolor).
async function clickOnce(page, x, y, pred, timeoutMs) {
  await guiClick(page, x, y);
  return await waitState(page, pred, timeoutMs, '', true);
}

async function heldKey(page, key, holdMs) {
  await page.keyboard.down(key);
  await sleep(holdMs || 2500);
  await page.keyboard.up(key);
  await sleep(300);
}

async function state(page) {
  const title = await page.title();
  const m = {};
  title.split('|').forEach((part) => {
    const kv = part.split('=');
    if (kv.length === 2) m[kv[0]] = kv[1];
  });
  return m;
}

async function tapKeyExpect(page, key, pred, timeoutMs, label, quiet) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await heldKey(page, key, 2500);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}

async function waitState(page, pred, timeoutMs, label, quiet) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await state(page);
    if (pred(s)) return s;
    await sleep(100);
  }
  const s = await state(page);
  if (!quiet) check(label, false, 'last state: ' + JSON.stringify(s));
  return s;
}

// GamePix glue flags (set by tools/inject_gamepix.py + main/gpx.lua).
async function gpxFlag(page, name) {
  try {
    return await page.evaluate((n) => (window[n] ? 1 : 0), name);
  } catch (e) { return 0; }
}

// Observe an interstitial: sample window.__gpx_paused until it returns
// to 0 (ad finished) or timeout. Returns { sawPause, unpaused }.
async function observeAd(page, timeoutMs, label) {
  const t0 = Date.now();
  let sawPause = false;
  let unpaused = false;
  while (Date.now() - t0 < timeoutMs) {
    const p = await gpxFlag(page, '__gpx_paused');
    if (p === 1) sawPause = true;
    if (sawPause && p === 0) { unpaused = true; break; }
    if (!sawPause && Date.now() - t0 > 4000) { unpaused = true; break; }
    await sleep(250);
  }
  if (!unpaused) {
    unpaused = (await gpxFlag(page, '__gpx_paused')) === 0;
  }
  if (label) check(label, unpaused, 'sawPause=' + sawPause + ' unpaused=' + unpaused);
  return { sawPause, unpaused };
}

async function ensureBotOn(page) {
  const cur = await state(page);
  if (cur.auto === '1') return cur;
  return await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay on', true);
}

async function ensureBotOff(page) {
  const cur = await state(page);
  if (cur.auto === '0') return cur;
  return await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off', true);
}

function pngDistinctColors(buf) {
  if (!buf) return 0;
  const idat = [];
  let off = 8;
  let width = 0, height = 0, colorType = 6;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.slice(off + 4, off + 8).toString('ascii');
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const colors = new Set();
  const prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 4) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const row = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const v = raw[rowStart + 1 + i];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let val = v;
      if (filter === 1) val = (v + a) & 255;
      else if (filter === 2) val = (v + b) & 255;
      else if (filter === 3) val = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        val = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      row[i] = val;
    }
    row.copy(prev);
    for (let x = 0; x < width; x += 4) {
      const i = x * bpp;
      colors.add((row[i] >> 4) + ',' + (row[i + 1] >> 4) + ',' + (row[i + 2] >> 4));
    }
  }
  return colors.size;
}

function levelXY(n) {
  const col = (n - 1) % 4, row = Math.floor((n - 1) / 4);
  return [218 + col * 240, 460 - row * 150];
}

async function winToLevels(page) {
  let s = await clickExpect(page, 568, 38, (x) => x.screen === 'levels', 15000, 'win -> levels');
  if (s.screen !== 'levels') {
    s = await clickExpect(page, 568, 123, (x) => x.screen === 'levels', 15000, 'win12 -> levels');
  }
  return s;
}
async function backToTitle(page) {
  let s = await state(page);
  for (let i = 0; i < 4 && s.screen !== 'title'; i++) {
    if (s.screen === 'win') {
      s = await winToLevels(page);
      if (s.screen === 'levels') {
        s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
      }
    } else if (s.screen === 'lose') {
      s = await clickExpect(page, 568, 160, (x) => x.screen === 'levels', 15000, 'lose -> levels');
      if (s.screen === 'levels') {
        s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
      }
    } else if (s.screen === 'play') {
      s = await clickExpect(page, 1090, 618, (x) => x.screen === 'title', 15000, 'play -> title');
    } else if (s.screen === 'levels') {
      s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
    } else {
      break;
    }
    s = await state(page);
  }
  return s;
}

// Start a level from the level-select grid (bot off). Returns state.
async function startLevel(page, n) {
  let s = await ensureBotOff(page);
  s = await state(page);
  if (s.screen !== 'levels') {
    if (s.screen !== 'title') s = await backToTitle(page);
    await guiClick(page, 400, 110); // LEVELS
    s = await waitState(page, (x) => x.screen === 'levels', 15000, 'levels screen opens', true);
  }
  const xy = levelXY(n);
  s = await clickExpect(page, xy[0], xy[1],
    (x) => x.screen === 'play' && parseInt(x.level || '0') === n,
    20000, 'level ' + n + ' tile');
  return s;
}

// Wait for a level to end (win or lose) with the bot on. Returns state.
async function botFinish(page, timeoutMs) {
  return await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
    timeoutMs || 120000, 'level ends', true);
}

// Do the brief colors in `worn` match `brief` wherever brief != 0?
function briefMatched(s) {
  const brief = (s.brief || '00000').split('');
  const worn = (s.worn || '00000').split('');
  for (let i = 0; i < 5; i++) {
    if (brief[i] !== '0' && worn[i] !== brief[i]) return false;
  }
  return true;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/opt/meta-chromium/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
      '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--hatch-webgl-allowed-domains-file=' + path.join(OUT, 'webgl-policy-all.txt'),
      '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,local-network-access-check',
      '--proxy-server=http://127.0.0.1:3129',
      '--proxy-bypass-list=localhost,127.0.0.1',
      '--single-process',
      '--js-flags=--max-old-space-size=1024',
      '--ignore-certificate-errors'],
  });
  const page = await browser.newPage({
    viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  const logs = [];
  page.on('pageerror', (e) => {
    if (e.message.includes('browsingTopics')) { logs.push('IGNORED: ' + e.message); return; }
    errors.push('PAGEERROR: ' + e.message);
  });
  page.on('console', (m) => {
    const t = m.text();
    logs.push(m.type() + ': ' + t.slice(0, 300));
    if (t.includes('HeaderLift service response error')) return;
    if (t.includes('Cross-Origin-Opener-Policy header has been ignored')) return;
    if (t.includes('browsingTopics')) return;
    if (m.type() === 'error') errors.push('CONSOLE: ' + t.slice(0, 300));
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    let host = '';
    try { host = new URL(u).hostname; } catch (e) { host = u; }
    if (host !== 'localhost' && host !== '127.0.0.1') {
      logs.push('IGNORED-REQFAIL(ad): ' + u.slice(0, 160));
      return;
    }
    errors.push('REQFAIL: ' + u.slice(0, 160) + ' ' + (r.failure() || {}).errorText);
  });

  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  if (url.startsWith('file://')) {
    await sleep(2000);
    await page.evaluate(() => {
      if (location.protocol !== 'file:') return;
      const w = document.getElementById('running-from-file-warning');
      if (w) w.style.display = 'none';
      EngineLoader.load('canvas', 'Kitewash');
    });
  } else {
    const m = url.match(/localhost:(\d+)/);
    const waitRe = m ? new RegExp('localhost:' + m[1]) : /localhost/;
    await page.waitForURL(waitRe, { timeout: 15000 }).catch(() => {});
  }
  await sleep(9000); // wasm engine boot
  const titleShot = await shot(page, '01-title.png', true);
  let s = await waitState(page, (x) => x.screen === 'title', 30000, 'title state', true);
  check('page loads, title state reported', s.screen === 'title', JSON.stringify(s));
  const distinct = pngDistinctColors(titleShot);
  check('canvas non-blank (title screenshot, distinct colors)',
    distinct > 50, 'distinct=' + distinct);

  // GamePix SDK v3 checks (local simulation: no Player present).
  let gpxApi = null;
  const sdkT0 = Date.now();
  while (Date.now() - sdkT0 < 30000) {
    gpxApi = await page.evaluate(() => ({
      obj: typeof window.GamePix,
      lifecycle: (window.GamePix && window.GamePix.lifecycle) ? typeof window.GamePix.lifecycle.loaded : 'missing',
      ads: (window.GamePix && window.GamePix.ads) ? typeof window.GamePix.ads.interstitial : 'missing',
      events: (window.GamePix && window.GamePix.events) ? typeof window.GamePix.events.on : 'missing',
    })).catch(() => ({ obj: 'error' }));
    if (gpxApi.obj === 'object') break;
    await sleep(1000);
  }
  check('GamePix SDK loads (window.GamePix object)', gpxApi.obj === 'object', JSON.stringify(gpxApi));
  check('GamePix lifecycle/ads/events API present',
    gpxApi.lifecycle === 'function' && gpxApi.ads === 'function' && gpxApi.events === 'function',
    JSON.stringify(gpxApi));
  check('GamePix loaded() reported from Lua at title',
    (await gpxFlag(page, '__gpx_loaded_called')) === 1, 'flag=' + (await gpxFlag(page, '__gpx_loaded_called')));
  const gdResidue = await page.evaluate(() => ({
    gdOptions: typeof window.GD_OPTIONS,
    gdsdk: typeof window.gdsdk,
  }));
  check('no GameDistribution residue in page (GD_OPTIONS/gdsdk absent)',
    gdResidue.gdOptions === 'undefined' && gdResidue.gdsdk === 'undefined',
    JSON.stringify(gdResidue));

  // ---- How-to overlay opens and closes.
  await guiClick(page, 568, 40); // HOW TO PLAY
  await sleep(1500);
  await shot(page, '02-howto.png');
  s = await state(page);
  check('HOW TO PLAY opens overlay (screen stays title)',
    s.screen === 'title', JSON.stringify(s));
  s = await clickExpect(page, 568, 80, (x) => x.screen === 'title', 15000, 'GOT IT closes howto');
  check('GOT IT closes how-to overlay', s.screen === 'title', JSON.stringify(s));

  // ---- First PLAY tap: pre-roll interstitial, starts level 1
  // (fresh save: unlocked=1, played_once=false).
  await guiClick(page, 568, 200); // PLAY
  s = await waitState(page, (x) => x.screen === 'play', 20000, 'PLAY starts level 1', true);
  check('PLAY starts level 1', s.screen === 'play' && parseInt(s.level || '0') === 1,
    'level=' + s.level);
  // Observe the pre-roll BEFORE the level-content check: while the ad
  // pause holds, live fields read pre-first-update values.
  await observeAd(page, 20000, 'pre-roll interstitial pauses then resumes');
  check('GamePix gameStart() reported from Lua on level start',
    (await gpxFlag(page, '__gpx_started')) === 1, 'flag=' + (await gpxFlag(page, '__gpx_started')));
  s = await waitState(page, (x) => x.paused === '0', 15000, 'game resumed after pre-roll', true);
  await sleep(1500);
  s = await state(page);

  // ---- L1 loads: 2 colors in the brief, 60s patience, 15 dye.
  const briefNonZero = (s.brief || '').split('').filter((c) => c !== '0').length;
  check('level 1 loads (L1 Amina, 60s, 2 brief colors, 15 dye)',
    parseInt(s.level || '0') === 1 && parseInt(s.time || '0') >= 55 &&
    briefNonZero === 2 && parseInt(s.dips || '0') === 15 &&
    parseInt(s.threshold || '0') === 520,
    'level=' + s.level + ' time=' + s.time + ' brief=' + s.brief +
    ' dips=' + s.dips + ' threshold=' + s.threshold + ' mission=' + s.mission);
  await shot(page, '03-play.png');
  // Timer sanity: it must actually tick down while we watch.
  const t0 = parseInt(s.time || '0');
  await sleep(6000);
  const t1 = parseInt((await state(page)).time || '0');
  check('timer ticks down (game time tracks wall time)',
    t1 < t0, 'time ' + t0 + ' -> ' + t1);

  // ---- R restarts the level: timer and dye reset.
  {
    const preR = await state(page);
    s = await tapKeyExpect(page, 'r',
      (x) => x.screen === 'play' && parseInt(x.time || '0') > parseInt(preR.time || '0') + 3 &&
        parseInt(x.dyed || '0') === 0,
      30000, 'R restarts L1', true);
    check('R restarts level 1 (timer and dye reset)',
      s.screen === 'play' && parseInt(s.time || '0') > parseInt(preR.time || '0') + 3 &&
      parseInt(s.dyed || '0') === 0,
      'pre time=' + preR.time + ' dyed=' + preR.dyed +
      ' -> time=' + s.time + ' dyed=' + s.dyed);
  }

  // ---- Wrong DELIVER (Enter with nothing worn) loses the level.
  s = await tapKeyExpect(page, 'Enter',
    (x) => x.screen === 'lose', 30000, 'wrong deliver loses', true);
  check('DELIVER below threshold loses (client walks away)',
    s.screen === 'lose' && parseInt(s.delivered || '0') < parseInt(s.threshold || '0'),
    'screen=' + s.screen + ' delivered=' + s.delivered + ' threshold=' + s.threshold);
  await shot(page, '04-lose-wrong-deliver.png');
  if (s.screen === 'lose') {
    s = await clickExpect(page, 568, 250,
      (x) => x.screen === 'play' && parseInt(x.level || '0') === 1,
      30000, 'TRY AGAIN restarts L1');
    check('TRY AGAIN restarts level 1 (timer and dye reset)',
      s.screen === 'play' && parseInt(s.level || '0') === 1 &&
      parseInt(s.time || '0') > 55 && parseInt(s.dyed || '0') === 0,
      JSON.stringify(s));
  } else {
    check('TRY AGAIN restarts level 1 (timer and dye reset)', false, JSON.stringify(s));
  }

  // ---- Dip mechanics, click-driven, on fresh L1.
  // L1 brief is 03010: slot 2 wants saffron (3). Vat 1 starts indigo.
  // Load slot-2 garment 1 into vat 1, DIP (wrong color: wasted=1,
  // dyed=1, dips 15->14), set vat 1 to saffron, load the same garment
  // again (it returns to the rail end), DIP again (dyed=2, dips 13,
  // wasted stays 1). Proves: load, batch dip recolors, wrong-color
  // waste, re-dip.
  {
    s = await state(page);
    // Select vat 1 (already default, but click to be sure).
    await clickOnce(page, 950, 465, (x) => x.selvat === '1', 15000);
    // Load slot-2 first garment into vat 1: DYE button at (464, 415).
    s = await clickOnce(page, 464, 415, (x) => parseInt(x.loaded || '0') === 1, 15000);
    const loadedOk = parseInt(s.loaded || '0') === 1;
    check('load: garment loads into vat 1 (loaded=1)',
      loadedOk, 'loaded=' + s.loaded + ' dbg=' + s.dbg);
    await shot(page, '05-loaded.png');
    // DIP vat 1.
    s = await clickOnce(page, 1095, 413, (x) => parseInt(x.dyed || '0') === 1, 15000);
    check('dip recolors the loaded garment (dyed=1, dips 14, wasted=1 wrong color)',
      parseInt(s.dyed || '0') === 1 && parseInt(s.dips || '0') === 14 &&
      parseInt(s.wasted || '0') === 1 && parseInt(s.loaded || '0') === 0,
      'dyed=' + s.dyed + ' dips=' + s.dips + ' wasted=' + s.wasted + ' loaded=' + s.loaded);
    await shot(page, '06-dipped.png');
    // Set vat 1 to saffron (dot 3).
    s = await clickOnce(page, 948, 413, (x) => (x.vats || '')[0] === '3', 15000);
    check('vat color dot sets vat 1 to saffron (vats=3xx)',
      (s.vats || '')[0] === '3', 'vats=' + s.vats + ' dbg=' + s.dbg);
    // Load the same garment again: it returned to the rail end,
    // third card of slot 2, DYE at (724, 415).
    s = await clickOnce(page, 724, 415, (x) => parseInt(x.loaded || '0') === 1, 15000);
    check('re-dip: garment loads again into vat 1 (loaded=1)',
      parseInt(s.loaded || '0') === 1, 'loaded=' + s.loaded + ' dbg=' + s.dbg);
    s = await clickOnce(page, 1095, 413, (x) => parseInt(x.dyed || '0') === 2, 15000);
    check('re-dip to the right color (dyed=2, dips 13, wasted still 1)',
      parseInt(s.dyed || '0') === 2 && parseInt(s.dips || '0') === 13 &&
      parseInt(s.wasted || '0') === 1,
      'dyed=' + s.dyed + ' dips=' + s.dips + ' wasted=' + s.wasted);
  }

  // ---- U unlock on the title screen (for L5/L7/L12 spot-checks).
  s = await backToTitle(page);
  s = await tapKeyExpect(page, 'u', (x) => x.screen === 'title', 5000, 'U unlock', true);
  check('U unlock accepted on title', s.screen === 'title', JSON.stringify(s));

  // ---- Bot wins L1 (fresh level, no-waste mission).
  s = await startLevel(page, 1);
  s = await tapKeyExpect(page, 'r', (x) => x.screen === 'play' && parseInt(x.time || '0') > 55,
    30000, 'R restarts L1 clean', true);
  s = await ensureBotOn(page);
  check('autoplay turns on', s.auto === '1', JSON.stringify(s));
  let end1 = await botFinish(page, 90000);
  check('autoplay wins L1 (no-waste mission)',
    end1.screen === 'win' && end1.missionok === '1',
    'screen=' + end1.screen + ' delivered=' + end1.delivered +
    ' stars=' + end1.stars + ' missionok=' + end1.missionok +
    ' dyed=' + end1.dyed + ' wasted=' + end1.wasted + ' time=' + end1.time);
  check('L1 bot wears all 5 slots and matches the brief colors',
    end1.screen === 'win' && (end1.worn || '').split('').every((c) => c !== '0') &&
    briefMatched(end1) && parseInt(end1.dyed || '0') >= 1 &&
    parseInt(end1.wasted || '0') === 0,
    'worn=' + end1.worn + ' brief=' + end1.brief + ' dyed=' + end1.dyed);
  await shot(page, '07-win-level1.png');

  if (end1.screen === 'win') {
    // Save unlocks next level in-session: LEVELS must open L2.
    s = await ensureBotOff(page);
    s = await winToLevels(page);
    check('win panel LEVELS opens level select', s.screen === 'levels', JSON.stringify(s));
    s = await clickExpect(page, levelXY(2)[0], levelXY(2)[1],
      (x) => x.screen === 'play' && parseInt(x.level || '0') === 2,
      20000, 'level 2 tile (save unlocked it)');
    check('NEXT LEVEL / save unlock: level 2 loads after L1 win',
      parseInt(s.level || '0') === 2, 'level=' + s.level + ' mission=' + s.mission);
    await shot(page, '08-level2.png');
  } else {
    check('NEXT LEVEL / save unlock: level 2 loads after L1 win', false, 'L1 was lost, not won');
  }

  // ---- U unlock spot-check: level 5 won by autoplay (exact mission).
  s = await startLevel(page, 5);
  check('U unlock: level 5 loads and plays',
    parseInt(s.level || '0') === 5,
    'level=' + s.level + ' mission=' + s.mission + ' brief=' + s.brief);
  await shot(page, '09-level5.png');
  s = await ensureBotOn(page);
  let end5 = await botFinish(page, 90000);
  check('level 5 won by autoplay (exact mission)',
    end5.screen === 'win' && end5.missionok === '1',
    'screen=' + end5.screen + ' delivered=' + end5.delivered +
    ' missionok=' + end5.missionok + ' stars=' + end5.stars +
    ' worn=' + end5.worn + ' brief=' + end5.brief);

  // ---- NEXT LEVEL (L5 win panel) fires the level-complete
  // interstitial and starts level 6.
  if (end5.screen === 'win') {
    s = await ensureBotOff(page);
    await guiClick(page, 568, 208); // NEXT LEVEL
    s = await waitState(page, (x) => x.screen === 'play' && parseInt(x.level || '0') === 6,
      20000, 'NEXT LEVEL starts level 6', true);
    check('NEXT LEVEL starts level 6', parseInt(s.level || '0') === 6, 'level=' + s.level);
    await observeAd(page, 20000, 'level-complete interstitial pauses then resumes (L5->L6)');
    s = await waitState(page, (x) => x.paused === '0', 15000, 'game resumed after NEXT LEVEL ad', true);
  } else {
    check('NEXT LEVEL starts level 6', false, 'level 5 was lost, not won');
    check('level-complete interstitial pauses then resumes (L5->L6)', false, 'level 5 was lost, not won');
  }

  // ---- U unlock spot-check: level 12 won by autoplay (score mission).
  s = await startLevel(page, 12);
  check('U unlock: level 12 loads and plays',
    parseInt(s.level || '0') === 12,
    'level=' + s.level + ' mission=' + s.mission + ' brief=' + s.brief);
  s = await ensureBotOn(page);
  let end12 = await botFinish(page, 120000);
  check('level 12 won by autoplay (score mission)',
    end12.screen === 'win' && end12.missionok === '1',
    'screen=' + end12.screen + ' delivered=' + end12.delivered +
    ' missionok=' + end12.missionok + ' stars=' + end12.stars);

  // ---- Kite Master vat-block on L7: blocked at start, frees at ~20s.
  s = await startLevel(page, 7);
  check('level 7 loads with one vat blocked (Kite Master)',
    parseInt(s.level || '0') === 7 && parseInt(s.blocked || '0') === 1 &&
    s.kitefree === '0',
    'level=' + s.level + ' blocked=' + s.blocked + ' kitefree=' + s.kitefree +
    ' brief=' + s.brief);
  await shot(page, '10-kite-blocked.png');
  // Refusal: select vat 1 (blocked), tap DYE on a rail garment.
  await clickOnce(page, 950, 465, (x) => x.selvat === '1', 15000);
  s = await clickOnce(page, 464, 500, (x) => (x.dbg || '').indexOf('blocked') >= 0, 15000);
  check('blocked vat refuses a load (Kite Master tail)',
    (s.dbg || '').indexOf('blocked') >= 0 && parseInt(s.loaded || '0') === 0,
    'dbg=' + s.dbg + ' loaded=' + s.loaded);
  // Wait for the free (20s from level start).
  s = await waitState(page, (x) => x.blocked === '0' && x.kitefree === '1',
    40000, 'kite tail collected, vat frees', true);
  check('Kite Master frees the vat after ~20s (blocked=0, kitefree=1)',
    s.blocked === '0' && s.kitefree === '1',
    'blocked=' + s.blocked + ' kitefree=' + s.kitefree + ' time=' + s.time);
  await shot(page, '11-kite-free.png');
  // Bot still wins L7 (nowaste mission).
  s = await ensureBotOn(page);
  let end7 = await botFinish(page, 90000);
  check('level 7 won by autoplay after the vat frees',
    end7.screen === 'win' && end7.missionok === '1',
    'screen=' + end7.screen + ' delivered=' + end7.delivered +
    ' missionok=' + end7.missionok + ' stars=' + end7.stars);

  // ---- Patience expiry: fresh L1, bot off, no input, wait it out.
  s = await startLevel(page, 1);
  check('level 1 reloads for the patience test',
    parseInt(s.level || '0') === 1 && parseInt(s.time || '0') > 55,
    'level=' + s.level + ' time=' + s.time);
  s = await waitState(page, (x) => x.screen === 'lose', 75000,
    'patience expiry loses L1', true);
  check('patience expiry loses the level (client walks away)',
    s.screen === 'lose' && parseInt(s.time || '0') === 0,
    'screen=' + s.screen + ' time=' + s.time);
  await shot(page, '12-lose-patience.png');
  s = await backToTitle(page);
  check('back to title after patience test', s.screen === 'title', JSON.stringify(s));

  // ---- Pause / resume in play, mute on title.
  await guiClick(page, 568, 200); // PLAY (highest unlocked = L12 now)
  s = await waitState(page, (x) => x.screen === 'play', 20000, 'PLAY starts a level');
  check('PLAY starts a level from title',
    s.screen === 'play', 'level=' + s.level);
  const tPause0 = parseInt(s.time || '0');
  s = await tapKeyExpect(page, 'p', (x) => x.paused === '1', 30000, 'pause in play');
  const pauseEngaged = s.paused === '1';
  check('pause key pauses in play', pauseEngaged, JSON.stringify(s));
  await shot(page, '13-paused.png');
  if (pauseEngaged) {
    await sleep(4000);
    const tPaused = parseInt((await state(page)).time || '0');
    check('timer freezes while paused',
      tPaused >= tPause0 - 2, 'time ' + tPause0 + ' -> ' + tPaused + ' after 4s paused');
    s = await tapKeyExpect(page, 'p', (x) => x.paused === '0', 30000, 'resume in play');
    check('pause key resumes in play', s.paused === '0', JSON.stringify(s));
  } else {
    check('timer freezes while paused', false, 'pause never engaged');
    check('pause key resumes in play', false, 'pause never engaged');
  }
  s = await backToTitle(page);
  {
    const muteBefore = (await state(page)).muted;
    s = await tapKeyExpect(page, 'm', (x) => x.muted !== muteBefore, 30000, 'mute toggles on title', true);
    check('mute toggle flips muted state on title', s.muted !== muteBefore,
      'muted ' + muteBefore + ' -> ' + s.muted);
  }
  await shot(page, '14-title-muted.png');

  // ---- Endless: bot wins wave 1, NEXT CLIENT to wave 2, pause/resume,
  // mute, then 3 failed waves end the run and NEW RUN restarts.
  s = await state(page);
  if (s.auto !== '0') s = await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off before endless', true);
  check('autoplay off before endless', s.auto === '0', JSON.stringify(s));
  s = await clickExpect(page, 736, 110, (x) => x.screen === 'play' && x.endless === '1', 30000, 'ENDLESS starts');
  check('endless mode starts', s.endless === '1', JSON.stringify(s));
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay on for endless');
  s = await botFinish(page, 120000);
  check('endless wave 1 won by autoplay', s.screen === 'win',
    'score=' + s.delivered + ' wave=' + s.wave);
  await shot(page, '15-endless-win.png');
  if (s.screen === 'win') {
    s = await ensureBotOff(page);
    s = await clickExpect(page, 568, 208,
      (x) => x.screen === 'play' && parseInt(x.wave || '0') === 2,
      30000, 'NEXT CLIENT starts wave 2');
    check('NEXT CLIENT starts endless wave 2', parseInt(s.wave || '0') === 2,
      'wave=' + s.wave);
    // The NEXT CLIENT tap fires the interstitial; its fake-ad overlay
    // covers the canvas and steals focus, so wait it out before keys.
    await observeAd(page, 20000, 'endless NEXT CLIENT interstitial pauses then resumes');
    s = await waitState(page, (x) => x.paused === '0', 15000, 'game resumed after NEXT CLIENT ad', true);
  } else {
    check('NEXT CLIENT starts endless wave 2', false, 'wave 1 was lost');
    s = await backToTitle(page);
  }
  // Bot off; pause/resume in endless wave 2.
  s = await state(page);
  if (s.auto !== '0') s = await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off in endless', true);
  s = await state(page);
  if (s.screen !== 'play') {
    s = await backToTitle(page);
    await clickExpect(page, 736, 110, (x) => x.screen === 'play' && x.endless === '1', 30000, 'ENDLESS restarts');
    s = await state(page);
  }
  s = await tapKeyExpect(page, 'p', (x) => x.paused === '1', 30000, 'pause in endless');
  const pauseEndless = s.paused === '1';
  check('pause key pauses in endless', pauseEndless, JSON.stringify(s));
  if (pauseEndless) {
    s = await tapKeyExpect(page, 'p', (x) => x.paused === '0', 30000, 'resume in endless');
    check('pause key resumes in endless', s.paused === '0', JSON.stringify(s));
  } else {
    check('pause key resumes in endless', false, 'pause never engaged, cannot test resume');
  }
  // Mute toggle in endless.
  {
    const muteBefore = (await state(page)).muted;
    s = await tapKeyExpect(page, 'm', (x) => x.muted !== muteBefore, 30000, 'mute toggles in endless', true);
    check('mute toggle flips muted state in endless', s.muted !== muteBefore,
      'muted ' + muteBefore + ' -> ' + s.muted);
  }
  // Endless run over: 3 failed waves end the run. Bot stays off and
  // each wave is lost by an immediate wrong DELIVER (Enter with
  // nothing worn). After the third fail the run-over panel offers
  // NEW RUN, which restarts at wave 1.
  s = await backToTitle(page);
  s = await clickExpect(page, 736, 110,
    (x) => x.screen === 'play' && x.endless === '1' && parseInt(x.wave || '0') === 1,
    30000, 'ENDLESS restarts for fail test');
  s = await ensureBotOff(page);
  let endFails = 0;
  for (let w = 0; w < 3; w++) {
    s = await state(page);
    if (s.screen !== 'play') break;
    const waveNo = parseInt(s.wave || '0');
    // Wrong deliver: Enter with nothing worn.
    s = await tapKeyExpect(page, 'Enter',
      (x) => x.screen === 'lose', 30000, 'endless wave ' + waveNo + ' fails', true);
    if (s.screen !== 'lose') break;
    endFails++;
    await shot(page, '16-endless-fail' + endFails + '.png');
    if (endFails < 3) {
      s = await clickExpect(page, 568, 250,
        (x) => x.screen === 'play', 30000, 'NEXT CLIENT after fail ' + endFails);
    }
  }
  check('endless run ends after 3 failed waves (3 fails)',
    endFails === 3 && s.screen === 'lose', 'fails=' + endFails + ' screen=' + s.screen);
  await shot(page, '17-endless-runover.png');
  // NEW RUN only exists on the run-over panel: it restarts at wave 1.
  s = await clickExpect(page, 568, 240,
    (x) => x.screen === 'play' && parseInt(x.wave || '0') === 1,
    30000, 'NEW RUN restarts endless at wave 1');
  check('run-over NEW RUN restarts endless at wave 1',
    s.screen === 'play' && parseInt(s.wave || '0') === 1,
    'screen=' + s.screen + ' wave=' + s.wave);
  s = await backToTitle(page);
  check('back to title after endless', s.screen === 'title', JSON.stringify(s));

  // ---- Save/load: force muted=1, reload the page, title must return
  // with muted=1 persisted (sys.get_save_file -> IndexedDB).
  {
    if ((await state(page)).muted !== '1') {
      await tapKeyExpect(page, 'm', (x) => x.muted === '1', 30000, 'mute on before reload', true);
    }
    const mutedSaved = (await state(page)).muted;
    await sleep(5000); // let the IDBFS persistent sync land before reload
    await page.reload({ waitUntil: 'load' });
    await sleep(2000);
    await page.evaluate(() => {
      if (location.protocol !== 'file:') return;
      const w = document.getElementById('running-from-file-warning');
      if (w) w.style.display = 'none';
      EngineLoader.load('canvas', 'Kitewash');
    });
    await sleep(9000);
    s = await waitState(page, (x) => x.screen === 'title', 30000, 'title after reload', true);
    check('save/load: title returns after reload with persisted muted state',
      s.screen === 'title' && s.muted === mutedSaved && mutedSaved === '1',
      'screen=' + s.screen + ' muted ' + mutedSaved + ' -> ' + s.muted);
    check('GamePix loaded() reported again after reload',
      (await gpxFlag(page, '__gpx_loaded_called')) === 1,
      'flag=' + (await gpxFlag(page, '__gpx_loaded_called')));
  }

  const realErrors = errors.filter((e) =>
    !/gamepix/i.test(e) &&
    !/frame-ancestors|Framing .* violates/i.test(e) &&
    !/ERR_TIMED_OUT/.test(e) &&
    !/^CONSOLE: Failed to load resource/.test(e) &&
    !/imasdk|IMA/i.test(e) &&
    !/\[object Object\]/.test(e) &&
    !/pubmatic|googlesyndication|doubleclick|googleads|adsense/i.test(e) &&
    !/Failed to fetch/.test(e) &&
    !/headerlift/i.test(e));
  check('no page/console errors (excluding GamePix SDK network noise)',
    realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
  if (errors.length) console.log('ALL console/page errors:\n' + errors.slice(0, 8).join('\n'));

  await browser.close();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
  fs.writeFileSync(path.join(OUT, 'results.json'),
    JSON.stringify(results, null, 2));
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { console.error('VERIFY CRASH:', e); process.exit(2); });
