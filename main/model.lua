-- Kitewash: pure game model. No GUI, no Defold APIs - the GUI
-- and the autoplay bot both drive through this module.
--
-- A dye-house at the industrial edge of a Cairo neighbourhood
-- during kite season. You dress a model AND dye the clothes.
-- Garments sit on a rail with base colors; three dye vats recolor
-- EVERY garment loaded into a vat at once with one DIP, so you must
-- group garments that need the same color and never load one that
-- is already right. Each vat has a fixed dye stock per level: one
-- DIP consumes 1 dye per garment loaded. A garment dipped the
-- wrong color must be re-dipped (costs more dye). From level 7 the
-- Kite Master blocks one vat with his soaking kite tail for the
-- first 20s of the level.
--
-- 5 slots: 1 hat, 2 top, 3 bottoms, 4 shoes, 5 bag. 5 colors:
-- 1 indigo, 2 madder, 3 saffron, 4 teal, 5 white (undyed).
-- 3 styles: 1 plain, 2 fancy, 3 work. Brief color 0 = any.
--
-- Score = +100 per slot matching the brief color (+100 for an any
-- slot), +50 per slot matching the brief style, time bonus up to
-- +100, +50 if no dips were wasted. Win when the DELIVER score
-- reaches the level threshold. Stars: 3 at 92%, 2 at 75%, 1 at
-- 62% of the bot sweep score (thresholds baked into levels.lua).
-- Missions rotate score / nowaste / exact.
--
-- The bot (mirrored in tools/gen_levels.py - keep them in sync):
-- wear garments already the right color; group same-target-color
-- garments into one vat; dip in batches; deliver when all slots
-- match. A dip is wasted when a loaded garment was already the
-- vat color, or was dipped to a color that is not its slot target.
local levels = require("main.levels")

local M = {}

M.KITE_BLOCK_SECS = levels.KITE_BLOCK_SECS or 20
M.BOT_STEP = 0.15 -- seconds of wall time between bot actions

function M.preview_score(s)
  local color_pts, style_pts = 0, 0
  for slot = 1, 5 do
    local g = s.worn[slot]
    local b = s.def.brief[slot]
    if g then
      if b.color == 0 or g.color == b.color then
        color_pts = color_pts + 100
      end
      if g.style == b.style then style_pts = style_pts + 50 end
    end
  end
  return color_pts + style_pts, color_pts, style_pts
end

function M.score_for(s)
  local sc = M.preview_score(s)
  sc = sc + math.floor(100 * math.max(0, s.time_left or 0)
    / (s.def.timer or 1))
  if (s.wasted_dips or 0) == 0 then sc = sc + 50 end
  return sc
end

function M.stars_for(s)
  local st = s.def.stars or {}
  local sc = M.score_for(s)
  if sc >= (st.s3 or 1e9) then return 3 end
  if sc >= (st.s2 or 1e9) then return 2 end
  return 1
end

local function mission_met(s)
  local m = s.def.mission
  if not m then return true end
  if m.type == "score" then
    return M.score_for(s) >= (m.target or 0)
  end
  if m.type == "nowaste" then return (s.wasted_dips or 0) == 0 end
  if m.type == "exact" then
    for slot = 1, 5 do
      local g = s.worn[slot]
      local b = s.def.brief[slot]
      if not g then return false end
      if b.color ~= 0 and g.color ~= b.color then return false end
    end
    return true
  end
  return true
end

function M.new(def, wave)
  local rail = {}
  for slot = 1, 5 do
    rail[slot] = {}
    for i, g in ipairs(def.rail[slot] or {}) do
      rail[slot][i] = { color = g.color, style = g.style, id = i }
    end
  end
  local vats = {}
  for i = 1, 3 do
    vats[i] = {
      color = i, -- vat 1 indigo, vat 2 madder, vat 3 saffron to start
      stock = def.dips or 5,
      blocked = def.kite_block == i,
      loaded = {},
    }
  end
  local s = {
    def = def,
    endless = def.endless or false,
    wave = wave or 0,
    rail = rail,
    worn = { nil, nil, nil, nil, nil },
    vats = vats,
    kite_block = def.kite_block or 0,
    kite_freed = (def.kite_block or 0) == 0,
    dyed = 0,
    dips_used = 0,
    wasted_dips = 0,
    refused = 0,
    last_dip_vat = 1,
    t = 0,
    acc = 0,
    last_elapsed = 0,
    bot_acc = 0,
    time_left = def.timer or 60,
    elapsed = 0,
    over = false,
    won = false,
    reason = nil,
    mission_ok = false,
    stars = 0,
    score = 0,
    events = {},
  }
  return s
end

local function remove_garment(list, g)
  for i, x in ipairs(list) do
    if x == g then
      table.remove(list, i)
      return true
    end
  end
  return false
end

-- Wear a rail garment on the model. A garment already worn in the
-- slot swaps back to the rail.
function M.wear(s, slot, g)
  if s.over then return false, "over" end
  if not g or not remove_garment(s.rail[slot], g) then
    return false, "not_on_rail"
  end
  local old = s.worn[slot]
  if old then s.rail[slot][#s.rail[slot] + 1] = old end
  s.worn[slot] = g
  s.events[#s.events + 1] = "wear"
  return true
end

-- Take a worn garment off the model, back to the rail.
function M.unwear(s, slot)
  if s.over then return false, "over" end
  local g = s.worn[slot]
  if not g then return false, "bare" end
  s.worn[slot] = nil
  s.rail[slot][#s.rail[slot] + 1] = g
  s.events[#s.events + 1] = "unwear"
  return true
end

-- Load a rail garment into a vat (staging for a DIP).
function M.load(s, vat_i, slot, g)
  if s.over then return false, "over" end
  local vat = s.vats[vat_i]
  if not vat then return false, "no_vat" end
  if vat.blocked then
    s.refused = s.refused + 1
    s.events[#s.events + 1] = "blocked"
    return false, "blocked"
  end
  if #vat.loaded >= 4 then
    s.refused = s.refused + 1
    s.events[#s.events + 1] = "vatfull"
    return false, "vatfull"
  end
  if vat.stock <= #vat.loaded then
    s.refused = s.refused + 1
    s.events[#s.events + 1] = "nodue"
    return false, "nodue"
  end
  if not g or not remove_garment(s.rail[slot], g) then
    return false, "not_on_rail"
  end
  vat.loaded[#vat.loaded + 1] = { slot = slot, g = g }
  s.events[#s.events + 1] = "load"
  return true
end

-- Take a loaded garment out of a vat, back to the rail.
function M.unload(s, vat_i, idx)
  if s.over then return false, "over" end
  local vat = s.vats[vat_i]
  if not vat then return false, "no_vat" end
  local item = vat.loaded[idx]
  if not item then return false, "empty" end
  table.remove(vat.loaded, idx)
  s.rail[item.slot][#s.rail[item.slot] + 1] = item.g
  s.events[#s.events + 1] = "unload"
  return true
end

-- Set a vat's dye color. Refused while the Kite Master blocks it.
function M.set_vat_color(s, vat_i, color)
  if s.over then return false, "over" end
  local vat = s.vats[vat_i]
  if not vat then return false, "no_vat" end
  if vat.blocked then
    s.refused = s.refused + 1
    s.events[#s.events + 1] = "blocked"
    return false, "blocked"
  end
  if vat.color == color then return true end
  vat.color = color
  s.events[#s.events + 1] = "setcolor"
  return true
end

-- DIP: every loaded garment takes the vat color at once. Costs 1
-- dye per garment loaded. Garments return to the rail.
function M.dip(s, vat_i)
  if s.over then return false, "over" end
  local vat = s.vats[vat_i]
  if not vat then return false, "no_vat" end
  if vat.blocked then
    s.refused = s.refused + 1
    s.events[#s.events + 1] = "blocked"
    return false, "blocked"
  end
  if #vat.loaded == 0 then
    s.refused = s.refused + 1
    s.events[#s.events + 1] = "empty"
    return false, "empty"
  end
  if vat.stock < #vat.loaded then
    s.refused = s.refused + 1
    s.events[#s.events + 1] = "nodue"
    return false, "nodue"
  end
  vat.stock = vat.stock - #vat.loaded
  s.dips_used = s.dips_used + 1
  s.last_dip_vat = vat_i
  local wasted_here = 0
  for _, item in ipairs(vat.loaded) do
    local g = item.g
    local b = s.def.brief[item.slot]
    if g.color == vat.color then
      wasted_here = wasted_here + 1
    elseif b.color ~= 0 and vat.color ~= b.color then
      wasted_here = wasted_here + 1
    end
    g.color = vat.color
    s.dyed = s.dyed + 1
    s.rail[item.slot][#s.rail[item.slot] + 1] = g
  end
  vat.loaded = {}
  if wasted_here > 0 then
    s.wasted_dips = s.wasted_dips + wasted_here
    s.events[#s.events + 1] = "wasted"
  end
  s.events[#s.events + 1] = "dip"
  return true
end

-- DELIVER when you choose: score the outfit against the brief.
function M.deliver(s)
  if s.over then return false, "over" end
  s.score = M.score_for(s)
  s.stars = M.stars_for(s)
  s.mission_ok = mission_met(s)
  s.over = true
  if s.score >= (s.def.threshold or 0) then
    s.won = true
    s.events[#s.events + 1] = "win"
  else
    s.won = false
    s.reason = "The client walked away - the outfit scored "
      .. s.score .. ", needed " .. (s.def.threshold or 0) .. "."
    s.events[#s.events + 1] = "lose"
  end
  return true
end

-- Best garment for a slot: prefer a style match, then no dye.
-- Mirrors _choose in tools/gen_levels.py.
local function choose(s, slot, garments)
  local b = s.def.brief[slot]
  local best, best_sm, best_nd = nil, nil, nil
  for _, g in ipairs(garments) do
    local sm = (g.style == b.style) and 1 or 0
    local nd = (b.color == 0 or g.color == b.color) and 0 or 1
    if not best or sm > best_sm or (sm == best_sm and nd < best_nd) then
      best, best_sm, best_nd = g, sm, nd
    end
  end
  return best
end

-- One bot tick. Returns an action table or nil (wait).
-- Mirrors bot_next_action in tools/gen_levels.py.
local function bot_next_action(s)
  local brief, rail, worn, vats =
    s.def.brief, s.rail, s.worn, s.vats
  local all_worn = true
  for slot = 1, 5 do
    if not worn[slot] then all_worn = false break end
  end
  if all_worn then return { "deliver" } end
  -- A vat with loaded garments: load more of its color, else DIP.
  -- Never load more than the vat can dye (stock): a DIP refuses
  -- when stock < loaded, and a bot that keeps loading would stall.
  for vi = 1, 3 do
    local vat = vats[vi]
    if #vat.loaded > 0 then
      for slot = 1, 5 do
        if not worn[slot] then
          local b = brief[slot]
          if b.color ~= 0 and b.color == vat.color then
            local g = choose(s, slot, rail[slot])
            if g and g.color ~= vat.color and #vat.loaded < vat.stock then
              return { "load", vi, slot, g }
            end
          end
        end
      end
      return { "dip", vi }
    end
  end
  -- Wear any chosen garment already the right color.
  for slot = 1, 5 do
    if not worn[slot] then
      local b = brief[slot]
      local g = choose(s, slot, rail[slot])
      if g and (b.color == 0 or g.color == b.color) then
        return { "wear", slot, g }
      end
    end
  end
  -- Dye the next garment that needs it.
  for slot = 1, 5 do
    if not worn[slot] then
      local b = brief[slot]
      if b.color ~= 0 then
        local g = choose(s, slot, rail[slot])
        if g and g.color ~= b.color then
          local best_vi, best_key = nil, nil
          for vi = 1, 3 do
            local vat = vats[vi]
            if not vat.blocked and vat.stock >= 1 then
              local key = (vat.color == b.color) and 1000 or 0
              key = key + vat.stock
              if not best_key or key > best_key then
                best_vi, best_key = vi, key
              end
            end
          end
          if not best_vi then
            -- No dye left in any free vat: wear the best garment
            -- for the first bare slot as-is and deliver what we
            -- have, instead of waiting out the patience timer.
            for slot2 = 1, 5 do
              if not worn[slot2] then
                local g2 = choose(s, slot2, rail[slot2])
                if g2 then return { "wear", slot2, g2 } end
              end
            end
            return nil
          end
          if vats[best_vi].color ~= b.color then
            return { "setcolor", best_vi, b.color }
          end
          return { "load", best_vi, slot, g }
        end
      end
    end
  end
  return nil
end

local function bot_apply(s, a)
  if a[1] == "deliver" then
    M.deliver(s)
  elseif a[1] == "wear" then
    M.wear(s, a[2], a[3])
  elseif a[1] == "load" then
    M.load(s, a[2], a[3], a[4])
  elseif a[1] == "setcolor" then
    M.set_vat_color(s, a[2], a[3])
  elseif a[1] == "dip" then
    M.dip(s, a[2])
  end
end

-- Advance the model. wall_elapsed is wall-clock seconds since level
-- start (socket.gettime precision, pauses excluded by the caller).
-- autoplay: the bot drives, one action per M.BOT_STEP of wall time.
function M.update(s, wall_elapsed, autoplay, inputs)
  if s.over then return end
  s.elapsed = wall_elapsed or s.elapsed or 0
  s.time_left = (s.def.timer or 60) - s.elapsed
  if s.time_left <= 0 then
    s.time_left = 0
    s.over = true
    s.won = false
    s.reason = "Out of patience - the client walked away."
    s.events[#s.events + 1] = "lose"
    return
  end
  -- Kite Master collects his tail 20s in; the vat frees.
  if s.kite_block > 0 and not s.kite_freed
      and s.elapsed >= M.KITE_BLOCK_SECS then
    s.kite_freed = true
    s.vats[s.kite_block].blocked = false
    s.events[#s.events + 1] = "kite_free"
  end
  if autoplay then
    local wall_dt = s.elapsed - (s.last_elapsed or 0)
    if wall_dt < 0 then wall_dt = 0 end
    if wall_dt > 10 then wall_dt = 10 end
    s.bot_acc = (s.bot_acc or 0) + wall_dt
    local nsteps = 0
    while s.bot_acc >= M.BOT_STEP and nsteps < 20 do
      s.bot_acc = s.bot_acc - M.BOT_STEP
      nsteps = nsteps + 1
      local a = bot_next_action(s)
      if not a then break end
      bot_apply(s, a)
      if s.over then break end
    end
    if nsteps >= 20 then s.bot_acc = 0 end
  end
  s.last_elapsed = s.elapsed
end

-- Autoplay bot (verification aid): kept for API symmetry; the bot
-- runs inside M.update via the autoplay flag.
function M.bot_act(s)
  if s.over then return nil end
  return bot_next_action(s)
end

return M
