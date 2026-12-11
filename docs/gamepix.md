# Kitewash - GamePix conversion notes

GamePix build: `dist/html5/Kitewash/` + upload pack
`dist/gpx-upload/` (zip 3,619,727 bytes, cover 1360x850, icon 256x256,
description/instructions/tags). GamePix SDK v3, manual lifecycle.
Kitewash has NO GameDistribution portal entry yet (game_id was
PLACEHOLDER; the GD pack in `dist/gd-upload/` is ready but unlisted),
so the GD lane for this game is just the local pack - untouched here,
except that the save-file fix below also needs to reach the GD build
before it is ever uploaded.

## What the conversion changed (GamePix SDK v3, no native extension)

- `main/gpx.lua` + `tools/inject_gamepix.py`: copied verbatim from
  Night Bell (diff-verified identical). Pure-Lua bridge over
  `html5.run` (`pcall(require, "html5")`, so the game runs fully
  without the SDK). `loaded()` (once: `lifecycle.loading(100)` +
  `loaded()`, sets `window.__gpx_loaded_called=1`), `game_start()`
  (once, sets `window.__gpx_started=1`), `show_interstitial()`
  (fire-and-forget `GamePix.ads.interstitial()`), `happy_moment(kind)`
  / `sad_moment(kind)`, `poll_paused()` (true when `__gpx_paused` or
  `__gpx_hidden` is 1), `sdk_present()`. All calls guarded.
- `main/game.script`: GD listener block (`gd_ads.init` with the
  SDK_GAME_PAUSE / SDK_GAME_START callbacks) removed; NEW `update()`
  added (Kitewash had none) polling `gpx.poll_paused()` once per
  frame and applying ad-pause transitions (mute + `ad_pause` /
  `ad_resume` GUI messages); `gpx.show_interstitial()` for the
  pre-roll on first Play tap and on Next Level / Next Client;
  `gpx.loaded()` in `show_title` (once-only guard inside);
  `gpx.game_start()` in `start_level`;
  `happy_moment("level_complete")` on `ui_level_won`;
  `sad_moment("game_over")` (endless) / `"level_failed"` (normal) on
  `ui_level_lost`. No message rename was needed: the GUI already
  handles `ad_pause` / `ad_resume`.
- `main/gd_ads.lua`: deleted (nothing references it after the
  game.script edit).
- `game.project`: `[library] include_dirs = gamedistribution` and
  `[gamedistribution] game_id = PLACEHOLDER` removed.
- `gamedistribution/` folder moved OUT of the project to sibling
  backup `~/workspace/defold/projects/kitewash-gd-extension/`
  (Defold discovers extensions by scanning for `ext.manifest`;
  removing the game.project lines alone does NOT stop bob from using
  it). The backup holds the extension contents at its top level
  (`api/`, `ext.manifest`, `include/`, `lib/`, `manifests/`, `src/`).
- `tools/inject_gamepix.py`: post-processes the built `index.html` -
  inserts `window.GamePixConfig = { lifecycle: 'manual' }` + the SDK
  script (`https://integration.gamepix.com/sdk/v3/gamepix.sdk.js`) +
  glue JS as the first scripts in `<head>`; glue registers
  pause/resume handlers setting `window.__gpx_paused`, tracks
  visibility in `window.__gpx_hidden`, calls `lifecycle.loading(0)`;
  adds `body{touch-action:none}`; verifies SDK present and NO
  GameDistribution residue; idempotent. Run after every rebuild.
- Ads: pre-roll interstitial on first Play tap, interstitial on
  Next Level / Next Client (level complete). Pause during ads is
  automatic (SDK calls our pause handler before the ad, resume
  after); the game also mutes audio while paused. No rewarded ads
  (no reward flow in the game).

## Bug fixed: save file never persisted on HTML5

`SAVE_FILE` was the bare filename `"kitewash"`. On HTML5 that writes
to the in-memory FS root, outside the persistent mount, so progress
(unlocked levels, stars, mute, played-once) was lost on every page
reload (found Dec 11, 2026 on Night Bell). Fix:
`sys.get_save_file("kitewash", "kitewash.save")`, which lands in the
persistent root. Proven by `verify/gpx/probe_save.js`: mute on,
IndexedDB `/data` keys include `/data/.kitewash/kitewash.save`,
reload reads muted=1 (PROBE PASS). **The same bare-filename pattern
is in the GD build - the GD pack needs this fix before upload; the
12 live GamePix games were NOT touched here.**

## Audits: banner fix already in place, no missing-self calls

- The mission banner (2.5s timer) was ALREADY fixed before this
  conversion: the banner node is tracked as `self.banner_node` and
  deleted directly on timer expiry, paused or not. Verify confirms
  it: shot 03 (taken right after the pre-roll pause) shows NO banner
  strip over the rail.
- Colon-defined functions: NONE in the project
  (`grep 'function [A-Za-z_]*:' main/` empty), so no missing-self
  call site of the Pigeon Post DELIVER kind exists.

## Build (canonical, proven Nov 24, 2026)

From the project dir, with the egress truststore in JAVA_TOOL_OPTIONS:

```
export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true -Djavax.net.ssl.trustStore=$HOME/workspace/tools/egress-truststore.jks -Djavax.net.ssl.trustStorePassword=changeit"
export _JAVA_OPTIONS="-Djava.io.tmpdir=$HOME/workspace/tmp-bob"
~/workspace/defold/run-bob.sh --platform wasm-web --variant release --archive --bundle-output dist/html5 resolve build bundle
python3 tools/inject_gamepix.py "dist/html5/Kitewash"
```

No `--build-server` needed (no native extensions in the GamePix
build). The `resolve build bundle` verbs are REQUIRED. `build/`,
`.internal/` and `dist/html5/` were cleaned before the build
(extension removed - bob's incremental build reuses the cached GD
template otherwise).

## Verify - Chrome 157 LNA lesson (Nov 24, 2026)

Headless Chrome 157 blocks navigation to ANY loopback http origin
with `ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`. The working route
is **file://**: load
`file:///.../dist/html5/Kitewash/index.html` directly and call
`EngineLoader.load("canvas", "Kitewash")` manually. The GamePix SDK
script loads fine from file:// (https CDN via the 3129 forwarding
proxy - start `~/workspace/tools/egress-proxy-forward.py` first).
Harness: `verify/verify_gpx.js` (adapted from the GD `verify.js`
plus the GamePix checks), full 12-level sweep in
`verify/gpx/sweep_gpx.js`, save probe `verify/gpx/probe_save.js`.
WebGL policy file in `verify/gpx/webgl-policy-all.txt`.

Harness notes from this conversion: (1) the pre-roll is observed
before the level-content check, and the harness waits for the
game-side `paused=0` flag plus a settle after each interstitial;
(2) the U-unlock moved to after the L1 click-mechanics section
(first PLAY must start L1 on a fresh save for the pre-roll);
(3) the NEXT LEVEL interstitial is exercised on the L5 win panel
(L5->L6) so the L1 win panel LEVELS / save-unlock check stays;
(4) save/load reload check forces muted=1 first (fresh-save default
is 0, so reading 1 back proves the load) and waits 5s for the
IDBFS sync before reloading.

Verify final run (Dec 11, 2026, final build with save fix):
**59/59 PASS** - GamePix SDK loads, lifecycle/ads/events API,
loaded()/gameStart() from Lua, pre-roll + level-complete (L5->L6)
+ endless NEXT CLIENT interstitials pause then resume with
sawPause=true, no GD residue, no errors; gameplay: how-to overlay,
L1 load/timer/R-restart, wrong DELIVER loses + TRY AGAIN, click
load/dip/wrong-color waste/vat color set/re-dip, autoplay wins L1
(842, 3 stars, no-waste mission, brief matched), save unlock to L2,
L5 won (787), L12 won (832), Kite Master vat block + refusal + free
at ~20s + L7 won (747), patience expiry loses, pause/resume + mute
in play and endless, endless wave 1 won (838) + NEXT CLIENT wave 2,
3 failed waves end the run + NEW RUN, save/load reload (muted
1 -> 1). No flakes, no defects found in the GamePix build. See
`verify/gpx/results.json`.

Sweep final run (Dec 11, 2026, final build): **12/12 levels won by
autoplay, all 3 stars, all missions complete, 0 wasted dips, 12/12
scores within 5% of the solver** - L1 842, L2 890, L3 838, L4 839,
L5 790, L6 836, L7 786, L8 784, L9 782, L10 782, L11 735, L12 832.
See `verify/gpx/sweep_results.json`.

Save probe (Dec 11, 2026): `verify/gpx/probe_save.js kitewash
Kitewash Kitewash` - muted 0 -> 1, IndexedDB `/data` keys
`["/data/.Defold","/data/.kitewash","/data/.kitewash/kitewash.save"]`,
reload muted=1, PROBE PASS. Log: `verify/gpx/probe-save.log`.

## Assets (all from real GamePix-build gameplay, verify/gpx/)

- Cover 1360x850 (`dist/gpx-upload/cover_1360x850.jpg`, 182,270
  bytes): shot 03 (model left, garment rail centre, dye vats right,
  no mission banner). Crop (60,110,1040,640) below the brief chips;
  title low at 0.88 over the DELIVER strip.
- Icon 256x256 (`dist/gpx-upload/icon_256x256.jpg`, 21,080 bytes):
  same shot, crop (40,100,560,620), model + rail rows, title low.
- Built with `~/workspace/defold/projects/tools/make_gpx_assets.py
  kitewash` (scoped run; the kitewash job was appended to the tool
  in this conversion).

## Listing (GamePix dashboard)

- Title: Kitewash (8 chars, no colon; check not taken globally at
  submission).
- Description: `dist/gpx-upload/description.txt` (468 chars, no
  em-dashes) - reused verbatim from the GD listing copy.
  Instructions: `dist/gpx-upload/instructions.txt` (437 chars) -
  also reused verbatim from GD. Tags: `dist/gpx-upload/tags.txt` -
  puzzle (main), dress-up, casual, arcade. All extras are from the
  verified GamePix tag list; the GD tags matching/logic/relaxing/
  thinking do NOT exist on GamePix and were dropped.
- Orientation: Landscape (1136x640). Engine: HTML5-JS. SDK
  integration: checked. Desktop + Mobile friendly: both checked.
- "Allow Distribution": ON.
- REVIEW LOCK: submit only the verified final build.
- Owed preview tests: NONE specific to this game - every
  click-through was verified headless and all three interstitials
  were observed pausing then resuming. The dashboard preview still
  gets its normal play-test.

## Re-enable GameDistribution (GD lane, do NOT do this for GamePix)

1. Copy the contents of
   `~/workspace/defold/projects/kitewash-gd-extension/` back into
   the project as `gamedistribution/` (api/, ext.manifest, include/,
   lib/, manifests/, src/).
2. Restore `game.project`: `[library] include_dirs =
   gamedistribution` + `[gamedistribution] game_id = PLACEHOLDER`
   (no GD portal entry exists yet - get the real HEX ID from the
   portal Upload tab when one is created).
3. Restore `main/gd_ads.lua` and the GD listener block in
   `main/game.script` from the GD-era code (the GamePix edit
   replaced the `gd_ads.init` block with the `update()` poll and
   deleted gd_ads.lua). KEEP the `sys.get_save_file` save fix.
4. Rebuild with the extender reverse proxy + `--build-server
   http://127.0.0.1:8080` (GD extension needs the extender), verbs
   `resolve build bundle`, then re-zip into `dist/gd-upload/`.
5. The GamePix files (`main/gpx.lua`, injector, verify_gpx.js) stay
   in the repo unused by the GD build.
