[![rank](https://make.fun/badge/best-flight-game-20261126-0057/bro-jack/steel-deck-carrier-ops/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/bro-jack/steel-deck-carrier-ops/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

# STEEL DECK — Carrier Ops

A naval fighter, a dawn sea, one moving carrier. Catapult off the deck of CVN-77
at first light, thread 10 glowing rings over open water, then come home and trap
the wire on a deck that never stops moving. A dead-centre ring pays +250; the
middle wire pays +1500. Miss the wires and you bolter — go around and fly it back.

Built for the [best flight game bounty](https://make.fun/bounty/best-flight-game-20261126-0057)
on make.fun. Play it with `node serve.ts` and open http://localhost:8902.

## Modes

1. **Carrier Run** — 10 rings, then trap the wire. The full sortie.
2. **Time Trial** — the same course against a 2:30 clock.
3. **Precision Trap** — 6 small rings, then a soft trap: the wire and the sink rate decide.

## Controls

- **W / S** throttle · **A / D** bank · **↑ / ↓** pitch · **mouse** steer
- **Esc** pause · **M** mute · seeded runs with `?seed=`

## How it plays

- Fuel is a decision, not a decoration: full throttle drinks it, a dry tank over open water is a dead stick.
- Damage comes from hard touches on the deck; three hard hits break the jet.
- The carrier sails into the wind at 7 m/s the whole sortie, so the trap is always a moving target — the meatball (optical landing aid) on the right of the HUD shows the glide slope on final.
- The autopilot (`?auto=1`) flies the whole sortie hands-off, so the game is provably finishable: 12/12 headless sim runs trap (4 seeds × 3 modes).

## Tech

Three.js (vendored) on a canvas, no network, no build step. The sea is a shader
ocean with layered swells, sun glint and whitecaps; the carrier is an extruded hull
with a painted deck, island, mast, parked jets and a foam wake; the jet is a lathed
fuselage with swept wings, canted twin tails and a tail hook.

Referral: https://make.fun/r/7xkxffzs
