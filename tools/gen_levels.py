#!/usr/bin/env python3
"""Kitewash - level generator + bot mirror.

Generates main/levels.lua deterministically (seeded RNG). The bot
mirror below is a line-for-line twin of the autoplay bot in
main/model.lua: same decision procedure, same action sequence, same
score. Star thresholds and the win threshold are calibrated from the
mirror's score (62/75/92% rule: win = 62% clamped, s2 = 75%, s3 =
92%). The real bot runs in wall time, so its time bonus is a little
higher than the mirror's conservative estimate (the mirror charges
0.30s per bot action plus 3s overhead); thresholds stay safe.

Design:
- 5 slots: hat, top, bottoms, shoes, bag. 5 colors: 1 indigo,
  2 madder, 3 saffron, 4 teal, 5 white. 3 styles: 1 plain, 2 fancy,
  3 work. Brief color 0 = any (any color scores).
- Brief colors: L1-2 two slots, L3-4 three, L5-6 four, L7+ five,
  always distinct colors.
- Rail: 3 garments per slot (L1-8); L9+ 2 per slot, one slot has 1.
- Vats: 3, dye stock 5 per vat (L1-8), 4 (L9-12). Kite Master blocks
  one vat for the first 20s from L7, rotating vat (n-7)%3+1.
- Patience: 60s down to 35s. Missions rotate score / nowaste / exact.
- Score: +100 per slot matching brief color (+100 for an any slot),
  +50 per slot matching brief style, time bonus up to +100,
  +50 no-waste.
"""
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)

COLORS = ["indigo", "madder", "saffron", "teal", "white"]
STYLES = ["plain", "fancy", "work"]
SLOTS = ["hat", "top", "bottoms", "shoes", "bag"]

CLIENTS = [
    ("Amina", "Wedding Guest"),
    ("Omar", "Family Lunch"),
    ("Layla", "Kite Festival"),
    ("Karim", "Market Day"),
    ("Salma", "Nile Cruise"),
    ("Youssef", "School Play"),
    ("Nour", "Kite Master Visit"),
    ("Hana", "Rooftop Party"),
    ("Tarek", "Studio Opening"),
    ("Mariam", "Birthday"),
    ("Dina", "Gallery Night"),
    ("Adel", "Grand Festival"),
]

TIMERS = [60, 58, 55, 53, 50, 48, 45, 43, 40, 38, 36, 35]
DIPS = [5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4]


def n_brief_colors(n):
    if n <= 2:
        return 2
    if n <= 4:
        return 3
    if n <= 6:
        return 4
    return 5


def gen_level(n):
    rng = random.Random(20261210 + n)
    name = "%s - %s" % CLIENTS[n - 1]
    ncols = n_brief_colors(n)
    slots_colored = rng.sample(range(5), ncols)
    colors = rng.sample(range(1, 6), ncols)
    brief = []
    for s in range(5):
        if s in slots_colored:
            c = colors[slots_colored.index(s)]
        else:
            c = 0
        brief.append({"color": c, "style": rng.randint(1, 3)})
    rail = []
    rail_counts = [3] * 5
    if n >= 9:
        rail_counts = [2] * 5
        rail_counts[rng.randrange(5)] = 1
    for s in range(5):
        garments = []
        for _ in range(rail_counts[s]):
            garments.append({"color": rng.randint(1, 5),
                             "style": rng.randint(1, 3)})
        rail.append(garments)
    mission_kind = ["score", "nowaste", "exact"][n % 3]
    kite_block = 0
    if n >= 7:
        kite_block = ((n - 7) % 3) + 1
    return {
        "number": n, "name": name, "timer": TIMERS[n - 1],
        "dips": DIPS[n - 1], "brief": brief, "rail": rail,
        "mission": mission_kind, "kite_block": kite_block,
    }


# ------------------------------------------------------------- bot mirror --
def _choose(brief_slot, garments):
    """Best garment for a slot: prefer style match, then no dye."""
    best = None
    best_key = None
    for g in garments:
        style_match = 1 if g["style"] == brief_slot["style"] else 0
        needs_dye = 0 if (brief_slot["color"] == 0 or
                          g["color"] == brief_slot["color"]) else 1
        key = (style_match, -needs_dye)
        if best is None or key > best_key:
            best, best_key = g, key
    return best


def bot_next_action(st):
    """One bot tick. Returns an action tuple or None (wait)."""
    brief, rail, worn, vats = st["brief"], st["rail"], st["worn"], st["vats"]
    if all(worn[s] is not None for s in range(5)):
        return ("deliver",)
    for vi, vat in enumerate(vats):
        if vat["loaded"]:
            for s in range(5):
                if worn[s] is not None:
                    continue
                b = brief[s]
                if b["color"] == 0 or b["color"] != vat["color"]:
                    continue
                g = _choose(b, rail[s])
                if (g is not None and g["color"] != vat["color"]
                        and len(vat["loaded"]) < vat["stock"]):
                    return ("load", vi, s, g)
            return ("dip", vi)
    for s in range(5):
        if worn[s] is not None:
            continue
        b = brief[s]
        g = _choose(b, rail[s])
        if g is not None and (b["color"] == 0 or g["color"] == b["color"]):
            return ("wear", s, g)
    for s in range(5):
        if worn[s] is not None:
            continue
        b = brief[s]
        if b["color"] == 0:
            continue
        g = _choose(b, rail[s])
        if g is None or g["color"] == b["color"]:
            continue
        cands = [vi for vi, v in enumerate(vats)
                 if not v["blocked"] and v["stock"] >= 1]
        if not cands:
            # No dye left in any free vat: wear the best garment for
            # the first bare slot as-is and deliver what we have.
            for s2 in range(5):
                if worn[s2] is None:
                    g2 = _choose(brief[s2], rail[s2])
                    if g2 is not None:
                        return ("wear", s2, g2)
            return None
        vi = max(cands, key=lambda i: (vats[i]["color"] == b["color"],
                                       vats[i]["stock"]))
        if vats[vi]["color"] != b["color"]:
            return ("setcolor", vi, b["color"])
        return ("load", vi, s, g)
    return None


def bot_score(level):
    """Simulate the bot on a generated level; return (score, actions,
    wasted, time_bonus, (color_pts, style_pts))."""
    brief = level["brief"]
    rail = [[dict(g) for g in slot] for slot in level["rail"]]
    worn = [None] * 5
    vats = [{"color": c, "stock": level["dips"], "loaded": [],
             "blocked": (level["kite_block"] == i + 1)}
            for i, c in enumerate((1, 2, 3))]
    st = {"brief": brief, "rail": rail, "worn": worn, "vats": vats}
    actions = 0
    wasted = 0
    while actions < 200:
        a = bot_next_action(st)
        if a is None:
            actions += 1
            continue
        actions += 1
        if a[0] == "deliver":
            break
        if a[0] == "wear":
            _, s, g = a
            rail[s].remove(g)
            worn[s] = g
        elif a[0] == "setcolor":
            _, vi, c = a
            vats[vi]["color"] = c
        elif a[0] == "load":
            _, vi, s, g = a
            rail[s].remove(g)
            vats[vi]["loaded"].append((s, g))
        elif a[0] == "dip":
            _, vi = a
            vat = vats[vi]
            n = len(vat["loaded"])
            vat["stock"] -= n
            for (s, g) in vat["loaded"]:
                if g["color"] == vat["color"]:
                    wasted += 1
                elif (brief[s]["color"] != 0 and
                        vat["color"] != brief[s]["color"]):
                    wasted += 1
                g["color"] = vat["color"]
                rail[s].append(g)
            vat["loaded"] = []
    assert all(worn[s] is not None for s in range(5)), "bot left a slot bare"
    color_pts = 0
    style_pts = 0
    for s in range(5):
        b = brief[s]
        if b["color"] == 0 or worn[s]["color"] == b["color"]:
            color_pts += 100
        if worn[s]["style"] == b["style"]:
            style_pts += 50
    elapsed = 3.0 + 0.30 * actions
    time_bonus = max(0, int(100 * (level["timer"] - elapsed) / level["timer"]))
    nowaste = 50 if wasted == 0 else 0
    score = color_pts + style_pts + time_bonus + nowaste
    return score, actions, wasted, time_bonus, (color_pts, style_pts)


def lua_table_brief(brief):
    parts = []
    for b in brief:
        parts.append("{ color = %d, style = %d }" % (b["color"], b["style"]))
    return "{ " + ", ".join(parts) + " }"


def lua_table_rail(rail):
    slots = []
    for garments in rail:
        gs = ", ".join("{ color = %d, style = %d }" % (g["color"], g["style"])
                       for g in garments)
        slots.append("{ " + gs + " }")
    return "{ " + ", ".join(slots) + " }"


def main():
    levels = [gen_level(n) for n in range(1, 13)]
    out = []
    out.append("-- Kitewash: level definitions. GENERATED by")
    out.append("-- tools/gen_levels.py - do not hand-edit; edit the")
    out.append("-- generator and re-run it. A dye-house at the edge of")
    out.append("-- a Cairo neighbourhood during kite season. Dress the")
    out.append("-- model AND dye the clothes: garments sit on a rail;")
    out.append("-- three dye vats recolor EVERY garment loaded into a")
    out.append("-- vat at once with one DIP. Group garments that need")
    out.append("-- the same color; never load one that is already")
    out.append("-- right. From level 7 the Kite Master blocks one vat")
    out.append("-- with his soaking kite tail for the first 20s.")
    out.append("-- Score = +100 per slot matching the brief color")
    out.append("-- (+100 for an any slot), +50 per slot matching the")
    out.append("-- brief style, time bonus up to +100, +50 no-waste.")
    out.append("-- Stars: 3 at 92%, 2 at 75%, 1 at 62% of the bot")
    out.append("-- sweep score. Missions rotate score / nowaste / exact.")
    out.append("local M = {}")
    out.append("")
    out.append('M.COLORS = { "indigo", "madder", "saffron", "teal", "white" }')
    out.append('M.STYLES = { "plain", "fancy", "work" }')
    out.append('M.SLOTS = { "hat", "top", "bottoms", "shoes", "bag" }')
    out.append("M.KITE_BLOCK_SECS = 20")
    out.append("")
    for lv in levels:
        n = lv["number"]
        score, actions, wasted, tb, (cp, sp) = bot_score(lv)
        win = max(460, min(540, int(0.62 * score)))
        s2 = int(0.75 * score)
        s3 = int(0.92 * score)
        mk = lv["mission"]
        if mk == "score":
            mtext = "Score %d or more" % s2
            mtarget = s2
        elif mk == "nowaste":
            mtext = "Finish with no wasted dips"
            mtarget = 0
        else:
            mtext = "Every color exact"
            mtarget = 0
        out.append("M.LEVELS_%d = {" % n)
        out.append('  number = %d, name = "%s",' % (n, lv["name"]))
        out.append("  timer = %d, dips = %d, kite_block = %d," % (
            lv["timer"], lv["dips"], lv["kite_block"]))
        out.append('  mission = { type = "%s", text = "%s", target = %d },' % (
            mk, mtext, mtarget))
        out.append("  threshold = %d," % win)
        out.append("  stars = { s1 = %d, s2 = %d, s3 = %d }," % (win, s2, s3))
        out.append("  bot_score = %d," % score)
        out.append("  brief = %s," % lua_table_brief(lv["brief"]))
        out.append("  rail = %s," % lua_table_rail(lv["rail"]))
        out.append("}")
        out.append("")
        print("L%-2d bot=%d actions=%d wasted=%d timebonus=%d "
              "(color=%d style=%d) threshold=%d s2=%d s3=%d mission=%s" % (
                  n, score, actions, wasted, tb, cp, sp, win, s2, s3, mk))
    out.append("M.LEVELS = {")
    for n in range(1, 13):
        out.append("  M.LEVELS_%d," % n)
    out.append("}")
    out.append("")
    out.append("function M.level_def(n)")
    out.append("  local d = M.LEVELS[n]")
    out.append("  return {")
    out.append("    number = d.number, name = d.name,")
    out.append("    timer = d.timer, dips = d.dips,")
    out.append("    kite_block = d.kite_block,")
    out.append("    mission = d.mission, threshold = d.threshold,")
    out.append("    stars = d.stars, bot_score = d.bot_score,")
    out.append("    brief = d.brief, rail = d.rail,")
    out.append("  }")
    out.append("end")
    out.append("")
    out.append("-- Endless: wave k reuses the level template")
    out.append("-- ((k-1) % 12) + 1, so every wave is a proven-feasible")
    out.append("-- brief. The timer is 45s; 3 failed waves end the run.")
    out.append("function M.endless_def(wave)")
    out.append("  local t = M.level_def(((wave - 1) % 12) + 1)")
    out.append("  t.number = wave")
    out.append("  t.timer = 45")
    out.append("  t.endless = true")
    out.append("  return t")
    out.append("end")
    out.append("")
    out.append("return M")
    out.append("")
    path = os.path.join(PROJ, "main", "levels.lua")
    with open(path, "w") as f:
        f.write("\n".join(out))
    print("wrote", path)


if __name__ == "__main__":
    main()
