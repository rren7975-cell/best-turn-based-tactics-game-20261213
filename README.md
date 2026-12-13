# Emberline Command

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/rren7975-cell/best-turn-based-tactics-game-20261213/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/rren7975-cell/best-turn-based-tactics-game-20261213/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A turn-based tactics game about holding a line of light. Five
lantern-wardens walk the Emberline — a chain of shrine beacons — and each
night the ash-wraiths come to put them out. Three hand-built battles on
13×9 grids: rout the wraiths at the Coldwater bridge, keep the Shrine of
the Ninth Bell lit until dawn, then face the Pyre Tyrant, a king made of
fire. Everything is original and generated in code: canvas-drawn sprites
and terrain, WebAudio-synthesised sound, no assets, no network.

## Play

Serve the repo root and open the game (no build, no dependencies, works
offline):

```sh
python3 -m http.server
# then open the game/ path in a desktop browser
```

Everyone acts in **initiative order** (fastest first, shown in the bar at
the top). On a warden's activation they may **move once and act once, in
either order**. Teal tiles are reachable (with a dotted path preview);
red tiles are in attack range. Click a wraith to see a **damage forecast**
— hit %, damage, crit chance, the counterattack, and why (cover, high
ground, flanking) — then click again to strike. Waiting braces for a
+3 shield; undoing a move is free until you act.

**Mouse:** click tiles, wraiths and ability buttons; hover for terrain
notes and unit cards. **Keyboard:** arrows/WASD move the cursor, `Enter`
confirms, `Esc` cancels/pauses, `Tab` inspects the next warden, `Space`
waits, `1`/`2` trigger abilities, `H` help, `M` mute. Add `?seed=word`
to replay a deterministic battle; progress, difficulty and mute persist
in localStorage.

## What's in the game

- **5 wardens**, each with two cooldown abilities: Blade Warden (burning
  slash, party shield), Longbow Scout (piercing line shot, dash),
  Pyromancer (3×3 Sunburst, burn+slow), Lantern Mender (heal, shield +
  cleanse), Ember Lancer (knockback charge, adjacent sweep).
- **4 wraith kinds** with real AI: Ash Brute, Cinder Spitter (burning
  ash), Shade Flanker (fast, high crit, slows), and the Pyre Tyrant boss
  with a 3×3 Pyre Slam. The AI pathfinds over terrain costs, prefers
  wounded and high-value targets, uses cover and range, keeps squad
  cohesion, retreats when hurt, and goes for the shrine on defense maps.
- **Terrain that changes plans:** pine thicket (cover −20 hit, +1 DEF),
  ember ridge (+1 range, +10 hit, +1 DEF), cinder marsh (−10 hit, slow
  footing), river + bridge (knockback splash damage), ruins that block
  line of sight, ashfields, and the shrine itself.
- **Combat with reasons:** flanking bonuses, crits, counterattacks,
  burn/slow/shield status effects, miss explanations in the battle log.
- **Campaign:** 3 maps with distinct objectives (rout / defend 6 rounds
  against waves / slay the boss), unlock progression, Normal/Hard
  difficulty, victory/defeat screens with battle statistics.
- **Presentation:** animated sprites with distinct silhouettes, move and
  attack animation, projectiles, particles, floating damage numbers,
  screen shake, round banners, turn-order portraits, objective tracker,
  combat log, help and pause overlays, synthesised sound effects and an
  ambient bed.

## Structure

- `game/src/data.js` — terrain, classes, abilities, maps (pure tables)
- `game/src/logic.js` — pure rules: movement, line of sight, forecasts,
  combat, abilities, initiative, AI, whole-battle simulation
- `game/src/art.js` — canvas terrain, sprites, portraits, icons
- `game/src/render.js` — board, overlays, HUD panels, screens
- `game/src/main.js` — shell: turn flow, input, animation, persistence
- `game/src/audio.js` — WebAudio synthesis, no audio files
- `game/src/rng.js` — seeded RNG; `game/src/shots.js` — staged screenshots

## Tests

```sh
node tests/sim.mjs
```

60 assertions over the pure logic: movement costs, line of sight, cover
and flanking math, seeded determinism, abilities and cooldowns, burn
ticks, reinforcements, legal AI plans, and AI-vs-AI auto-battles proving
every map terminates with a winnable-but-losable balance.

## License

MIT — see `LICENSE`. The vendored `vendor/makefun-game.ts` is the
competition kit's hand-in library, unchanged.
