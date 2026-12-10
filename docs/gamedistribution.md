# Kitewash: GameDistribution Notes

Game: Kitewash. Category: Dress-up. Slug: kitewash.
Project: ~/workspace/defold/projects/kitewash/
Built with Defold 1.14.0, HTML5 platform wasm-web, release, archived.

## GD SDK

- The gamedistribution/ folder is vendored verbatim from gravity-trade.
- game.project has [library] include_dirs = gamedistribution and the URL
  dependency line removed. game_id = PLACEHOLDER.
- Wiring: pre-roll ad on the first Play tap, interstitial on Next after a
  level is complete. SDK_GAME_PAUSE mutes audio, pauses the game, and
  blocks input. SDK_GAME_START or CONTENT_RESUME_REQUESTED resumes.
  SDK_ERROR, AD_ERROR, and AD_SDK_CANCELED resume if the game was paused
  by an ad. show_play resets user_paused (stale pause flag fix).
- Verified live: window.gdsdk object, GD_OPTIONS gameId PLACEHOLDER,
  GD_DEFOLD.onEvent function, and SDK_READY in the console logs (SDK
  version 1.43.63).

## Build command (from the project dir)

export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true -Djavax.net.ssl.trustStore=$HOME/workspace/tools/egress-truststore.jks -Djavax.net.ssl.trustStorePassword=changeit -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort=3129 -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=3129 -Dhttp.nonProxyHosts=localhost|127.0.0.1"
~/workspace/defold/run-bob.sh --build-server http://127.0.0.1:8080 --platform wasm-web --variant release --archive --bundle-output dist/html5 resolve build bundle

Bundle: dist/html5/Kitewash/ (7.4 MB). Bob exit 0.
Zip: dist/gd-upload/Kitewash-gd-upload.zip (3,622,920 bytes, 12 entries,
index.html at zip root, testzip clean).

## Verify results

- verify/verify.js, run 5 (Dec 10, 2026): 51/51 checks PASS, exit 0.
  Results in verify/verify-run5.log. SDK 4/4, title loads, canvas
  non-blank, click-driven load/dip/re-dip proven, wrong DELIVER loses,
  patience expiry loses, Kite Master vat-block + free at ~20s, pause
  (timer freezes) and mute in play and endless, level select, save
  unlocks the next level in-session, endless run ends after 3 failed
  waves, no page/console errors (excluding GD SDK network noise and
  favicon.ico 404s).
- verify/sweep_levels.js, run 2 (Dec 10, 2026): 12/12 levels won by
  autoplay, 12/12 scores within 5% of the bot scores in main/levels.lua.
  Results in verify/sweep_results.json. Live scores: L1 841, L2 890,
  L3 838, L4 839, L5 789, L6 835, L7 787, L8 784, L9 783, L10 782,
  L11 735, L12 832. All 3 stars, all missions complete, 0 wasted dips
  on every level.
- Level winnability was validated before building with the Python mirror
  in tools/gen_levels.py (all 12 winnable, 0 wasted dips in sim).

## Bugs found and fixed

1. Score double-count (fix cycle 1, game rebuild). M.score_for treated
   preview_score's first return value (the color+style total) as
   color_pts and added style_pts again, so delivered scores ran up to
   1341 against a 900 maximum. Fix: score_for uses the total directly.
   The win panel had shown the correct 842 all along (it recomputed at
   fire time), which is how the bug was spotted.
2. Title and play layout (fix cycle 2, game rebuild). The mission
   banner overlapped the brief chips; the selected-vat ring was a solid
   amber block (alpha 0.9); the title-screen diorama overlapped the
   tagline. Fix: banner moved below the brief strip, ring alpha 0.35
   (a soft glow), diorama shrunk and repositioned, the redundant second
   title text removed.
3. Banner micro-adjust (fix cycle 3, game rebuild). The banner still
   clipped the brief chips' style line. Fix: banner to y 525, height 24.
4. Vat over-load stall (fix cycle 4, game rebuild). The bot (and a
   human player) could load more garments into a vat than its dye
   stock, so DIP refused with "nodue" forever: sweep run 1 lost L8
   (dyed 7, 3 garments stuck loaded, patience expired). Fix: M.load
   refuses when stock <= loaded; the bot only loads while loaded <
   stock; the bot falls back to wearing the best garment as-is and
   delivering when no dye is left anywhere. The Python mirror in
   tools/gen_levels.py got the same fixes; L8 bot_score moved 776 to
   777 (s3 713 to 714), all other levels unchanged. Sweep run 2 then
   passed 12/12.

## Known defects and owed tests

- Click-through on a real device is unverified in this VM (headless
  only). Headless clicks DO reach Lua: the verify load/dip/setcolor/
  re-dip checks are all click-driven and pass.
- Cross-reload save persistence over file:// is a known platform
  artifact. In-session save is verified: winning L1 unlocks L2, and
  PLAY starts the highest unlocked level.
- The GD portal upload itself is not done (owner go-ahead needed for
  the repo and the portal step).

## Infra notes

- Egress proxies: the 3129 forwarder and the 8080 extender reverse proxy
  must be running for bob builds and for the browser to fetch the GD SDK
  script. They died once mid-session (verify run 3 went 0/51 with an
  empty title channel); restarting both plus the 8909 server restored
  everything. Restart with:
  setsid nohup python3 ~/workspace/tools/egress-proxy-forward.py >/tmp/egress-fwd.log 2>&1 &
  setsid nohup python3 ~/workspace/tools/extender-reverse-proxy.py >/tmp/extender-rproxy.log 2>&1 &
  and serve the bundle with python3 -m http.server 8909 from inside
  dist/html5/Kitewash/. Load via file://.../verify/redirect.html, which
  navigates to http://127.0.0.1:8909/index.html. The harness skips the
  manual EngineLoader.load() call when location.protocol is not file: a
  second load kills all input.
- The truststore ~/workspace/tools/egress-truststore.jks holds 121 certs
  (complete, Dec 10). bare keytool is NOT on PATH; use
  ~/workspace/tools/jdk-25.0.4.1+1/bin/keytool.
- Level data is generated: edit tools/gen_levels.py and re-run it; do not
  hand-edit main/levels.lua. Art is PIL-drawn (tools/make_art.py), audio
  is numpy-synthesized (tools/synth_audio.py). No AI images, no copied assets.
