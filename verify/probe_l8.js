// Probe: L8 autoplay timeline. Loads L8, turns the bot on, samples the
// title channel every 2s until the level ends, logging time/dyed/worn.
const { chromium } = require('/home/hatch/workspace/tools/pw-shot/node_modules/playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 1136, H = 640;
const url = 'file:///home/hatch/workspace/defold/projects/kitewash/verify/redirect.html';
async function heldKey(page, key, holdMs) {
  await page.keyboard.down(key);
  await sleep(holdMs || 2500);
  await page.keyboard.up(key);
  await sleep(300);
}
async function guiClick(page, x, y, holdMs) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sleep(holdMs || 3000);
  await page.mouse.up();
  await sleep(400);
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
(async () => {
  const browser = await chromium.launch({
    executablePath: '/opt/meta-chromium/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
      '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--hatch-webgl-allowed-domains-file=/home/hatch/workspace/defold/projects/kitewash/verify/webgl-policy-all.txt',
      '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,local-network-access-check',
      '--proxy-server=http://127.0.0.1:3129',
      '--proxy-bypass-list=localhost,127.0.0.1',
      '--single-process',
      '--js-flags=--max-old-space-size=1024',
      '--ignore-certificate-errors'],
  });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERROR:', m.text().slice(0, 200)); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(12000);
  let s = await state(page);
  console.log('title:', JSON.stringify(s));
  // U unlock
  await heldKey(page, 'u', 2500);
  // LEVELS button (400,110 GUI -> page y 530)
  await guiClick(page, 400, H - 110);
  await sleep(2000);
  s = await state(page);
  console.log('levels screen:', s.screen);
  // L8: col 3, row 1 -> x 218+3*240=938, y 460-150=310 GUI
  await guiClick(page, 938, H - 310);
  await sleep(3000);
  s = await state(page);
  console.log('L8 loaded:', s.screen, 'level=', s.level, 'time=', s.time, 'blocked=', s.blocked, 'brief=', s.brief);
  // A autoplay on
  await heldKey(page, 'a', 2500);
  s = await state(page);
  console.log('bot on:', 'auto=', s.auto, 'time=', s.time);
  const t0 = Date.now();
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    s = await state(page);
    console.log(((Date.now() - t0) / 1000).toFixed(0) + 's',
      'screen=', s.screen, 'time=', s.time, 'dyed=', s.dyed, 'wasted=', s.wasted,
      'worn=', s.worn, 'loaded=', s.loaded, 'dips=', s.dips, 'blocked=', s.blocked,
      'kitefree=', s.kitefree, 'score=', s.score, 'delivered=', s.delivered, 'over=', s.over);
    if (s.over === '1' || s.screen === 'win' || s.screen === 'lose') break;
  }
  await browser.close();
})().catch((e) => { console.error('PROBE ERROR', e); process.exit(1); });
