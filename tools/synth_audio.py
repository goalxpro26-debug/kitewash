#!/usr/bin/env python3
"""Kitewash - all audio synthesized locally with numpy. No AI
audio, no downloads. 44.1kHz 16-bit mono WAVs. Music loops are
exactly periodic: notes are scheduled on a grid and decay to silence
well before the loop boundary, so the loop point is clean. The
melodies use a warm Cairo dye-house mood: pentatonic bells for the
menu, a light rhythmic groove for the game (a hint of hijaz in the
game melody: E F G# A B).
"""
import os
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "audio", "wav")
os.makedirs(OUT, exist_ok=True)

SR = 44100
rng = np.random.default_rng(20261210)


def write(name, data, peak_db=-3.0):
    data = np.asarray(data, dtype=np.float64)
    peak = np.max(np.abs(data)) + 1e-12
    target = 10 ** (peak_db / 20.0)
    data = np.clip(data * (target / peak), -1.0, 1.0)
    path = os.path.join(OUT, name)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((data * 32767).astype(np.int16).tobytes())
    print("wrote", path, f"{len(data)/SR:.2f}s")


def env(n, attack=0.005, decay=None):
    t = np.arange(n) / SR
    a = np.minimum(1.0, t / attack)
    if decay is None:
        decay = n / SR
    d = np.exp(-t / max(decay, 1e-4))
    return a * d


def sine(freq, dur, amp=0.5, decay=0.15):
    n = int(dur * SR)
    t = np.arange(n) / SR
    return amp * np.sin(2 * np.pi * freq * t) * env(n, decay=decay)


def tri(freq, dur, amp=0.4, decay=0.2):
    n = int(dur * SR)
    t = np.arange(n) / SR
    ph = (freq * t) % 1.0
    wave_ = 4 * np.abs(ph - 0.5) - 1.0
    return amp * wave_ * env(n, decay=decay)


def bell(freq, dur, amp=0.5, decay=0.4):
    """Warm bell: fundamental + inharmonic partials."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = amp * np.sin(2 * np.pi * freq * t) * env(n, decay=decay)
    out += 0.35 * amp * np.sin(2 * np.pi * freq * 2.76 * t) * env(n, decay=decay * 0.5)
    out += 0.2 * amp * np.sin(2 * np.pi * freq * 5.4 * t) * env(n, decay=decay * 0.3)
    return out


def noise_burst(dur, amp=0.5, cutoff=3000):
    n = int(dur * SR)
    x = rng.standard_normal(n)
    alpha = cutoff / (cutoff + SR)
    y = np.zeros(n)
    for i in range(1, n):
        y[i] = y[i - 1] + alpha * (x[i] - y[i - 1])
    return amp * y * env(n, decay=dur / 3)


def mix_at(base, clip, at):
    n0 = int(at * SR)
    end = min(len(base), n0 + len(clip))
    if end > n0:
        base[n0:end] += clip[:end - n0]
    return base


def note_seq(notes, note_dur, amp=0.4, wave_fn=sine):
    total = int(len(notes) * note_dur * SR)
    out = np.zeros(total)
    for i, f in enumerate(notes):
        if f:
            out = mix_at(out, wave_fn(f, note_dur * 1.05, amp=amp,
                                      decay=note_dur * 0.9), i * note_dur)
    return out


# ------------------------------------------------------------------- SFX ---
# click: bright button blip
write("sfx_click.wav", mix_at(sine(880, 0.08, 0.5, 0.05),
                             sine(1320, 0.06, 0.25, 0.04), 0.0))
# wear: a soft cloth pop (low thump + high tick)
_wr = np.zeros(int(0.14 * SR))
_wr = mix_at(_wr, sine(320, 0.1, 0.5, 0.06), 0.0)
_wr = mix_at(_wr, noise_burst(0.04, 0.25, 5000), 0.0)
_wr = mix_at(_wr, sine(660, 0.08, 0.3, 0.05), 0.03)
write("sfx_wear.wav", _wr)
# load: a plip as a garment drops into a vat
_ld = np.zeros(int(0.16 * SR))
_ld = mix_at(_ld, sine(520, 0.1, 0.45, 0.06), 0.0)
_ld = mix_at(_ld, sine(780, 0.1, 0.3, 0.06), 0.05)
write("sfx_load.wav", _ld)
# dip: a splash (noise wash + low plop)
_dp = np.zeros(int(0.45 * SR))
_dp = mix_at(_dp, noise_burst(0.4, 0.55, 2500), 0.0)
_dp = mix_at(_dp, sine(220, 0.15, 0.35, 0.1), 0.0)
_dp = mix_at(_dp, sine(140, 0.2, 0.3, 0.12), 0.1)
write("sfx_dip.wav", _dp)
# deliver: a warm chime as the outfit is shown
write("sfx_deliver.wav",
      mix_at(bell(659, 0.3, 0.5, 0.2),
             bell(988, 0.4, 0.4, 0.28), 0.1))
# win: the client loves it (rising major arpeggio)
write("sfx_win.wav", note_seq([523, 659, 784, 880, 1046, 1318], 0.13, 0.45))
# lose: the client walks away (descending minor)
write("sfx_lose.wav", note_seq([392, 370, 330, 262], 0.22, 0.45, tri))
# mission: warm chime
write("sfx_mission.wav",
      mix_at(sine(784, 0.25, 0.45, 0.18), sine(1174, 0.3, 0.35, 0.2), 0.12))
# tick: soft tap (patience warning)
_tick = np.zeros(int(0.03 * SR))
_tick = mix_at(_tick, sine(1800, 0.03, 0.5, 0.015), 0.0)
_tick = mix_at(_tick, noise_burst(0.02, 0.3, 5000), 0.0)
write("sfx_tick.wav", _tick)
# kite: a whoosh as the Kite Master arrives / his tail is collected
_kt = np.zeros(int(0.6 * SR))
_kt = mix_at(_kt, noise_burst(0.5, 0.4, 1200), 0.0)
_kt = mix_at(_kt, sine(440, 0.3, 0.2, 0.2), 0.15)
_kt = mix_at(_kt, sine(660, 0.3, 0.2, 0.2), 0.3)
write("sfx_kite.wav", _kt)
# error: a dull buzz for a refused action (blocked vat, empty dip)
write("sfx_error.wav",
      mix_at(tri(140, 0.18, 0.5, 0.12),
             tri(110, 0.18, 0.4, 0.12), 0.0))

# ------------------------------------------------------------------ music ---
# Menu: calm evening loop, 8s, A minor pentatonic bells, slow.
menu_notes = [440, 0, 523, 0, 659, 0, 523, 0,
              440, 0, 494, 0, 587, 0, 659, 0]
menu = note_seq(menu_notes, 0.5, 0.3, bell)
bass = note_seq([110, 0, 131, 0, 165, 0, 131, 0,
                 110, 0, 123, 0, 147, 0, 165, 0], 0.5, 0.2, tri)
write("bgm_menu.wav", menu + bass)
# Game: light dye-house groove, 8s, hijaz flavour (E F G# A B),
# 8th notes at 0.25s, pulsing bass under a rolling melody.
game_notes = [659, 0, 698, 659, 0, 831, 0, 784,
              659, 0, 698, 659, 0, 622, 698, 0]
game = note_seq(game_notes, 0.25, 0.32)
gbass = note_seq([165, 165, 175, 165, 165, 208, 175, 165,
                  165, 165, 175, 165, 185, 196, 208, 0], 0.25, 0.24, tri)
write("bgm_game.wav", game + gbass)
print("audio done")
