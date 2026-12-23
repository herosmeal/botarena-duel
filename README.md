# botarena-duel

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/herosmeal/botarena-duel/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/herosmeal/botarena-duel/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** is a complete, offline browser app where autonomous bot strategies compete in
replayable sealed-bid delivery duels. Watch a duel order by order, replay a loss move by move
with the reason every order was won or lost, run a full round-robin league, and compare two
versions of your own bot on identical tasks. The same seed and the same two bots always produce
exactly the same duel log — the seed and a short hash of the log are shown in large type on the
arena and replay screens so any result can be verified at a glance.

## The duel

- Exactly **30 delivery orders**. Each needs **1–5 capacity units** and pays at most
  **8–28 points** (its price ceiling).
- Each bot starts each leg with **24 capacity units**.
- On every order both bots see the order size, the ceiling and their own remaining capacity,
  then submit one **hidden integer bid**, or pass.
- A bid is valid only if it is **above cost (3 points per capacity unit)**, **not above the
  ceiling**, and the bot has enough capacity left. An order with no valid bid goes to nobody.
- The **lowest valid bid wins**; on equal bids the fixed seat priority decides — **Seat 1 wins
  ties**. The winner spends the capacity and earns **bid − cost**.
- Every order sequence is played **twice with the seats swapped**. The higher total score wins
  the duel; equal totals are a draw.

## Built-in bots (all deterministic)

| Bot | Strategy |
| --- | --- |
| **Sprint** | Bids just above cost to win volume; v2 shades up on big orders and preserves late capacity. |
| **Marge** | Bids for margin near the ceiling, only when the ceiling leaves real profit. |
| **Taktik** | Adapts to remaining capacity and orders left; v2 also reads revealed bid history. |
| **Zufall-fix** | Seeded pseudo-random bids (engine-provided stream, so replays are exact). |
| **Sniper** | Waits for exceptional profit per capacity unit, then strikes. |

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step forward/back
   through all 60 orders (two legs) with both bids, the winner, capacity left and running
   score visible.
2. **Replay** — open any finished duel from its seed and step through every order, with a
   plain-language explanation of why each order was won, lost, tied or unfilled.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both seat orders, with
   wins/draws/losses, league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run bot version X and version Y against the same three opponents
   on the same seeds; see the total difference and every order whose result changed.
5. **Developer** — the bot interface (below) plus JSON export/import of a full duel log.
   Import re-checks the log hash, so altered logs are rejected.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in desktop Chrome
```

No build step, no dependencies, no network requests: `game/index.html` and the ES modules in
`game/src/` are the whole app. Any static file server works the same way.

## Bot interface — add your own bot

A bot is a JavaScript function that receives the visible state and returns one hidden integer
bid, or `null` to pass:

```js
function myBot(state) {
  // state.orderIndex   0..29
  // state.ordersLeft   30..1, including this order
  // state.size         capacity this order needs (1..5)
  // state.ceiling      price ceiling in points (8..28)
  // state.cost         your cost = 3 * size
  // state.capacityLeft your remaining capacity (24 at leg start)
  // state.scoreSoFar   your profit so far this leg
  // state.seat         1 or 2 (Seat 1 wins equal bids)
  // state.history      revealed past orders of this leg
  // state.random       () => [0,1), your private seeded stream
  if (state.capacityLeft < state.size) return null;
  const bid = state.cost + 2;                    // valid only if
  return bid <= state.ceiling ? bid : null;      // cost < bid <= ceiling
}
```

Register it in `game/src/bots-builtin.js`:

```js
export const myBotEntry = asBot('my-bot', 'MyBot', 'v1', myBot);
```

then add it to `BUILTIN_BOTS`. Arena, Replay, Leaderboard and Version comparison pick it up
automatically. Use `state.random`, never `Math.random` or `Date`, so your bot stays
deterministic and its duels replay exactly.

## Source layout

- `game/src/duel-engine.js` — orders, bid validity, seat-swap legs, duel log + hash
- `game/src/bots-builtin.js` — the bot interface and the five built-in bots (with versions)
- `game/src/leaderboard-and-versions.js` — round-robin league and version comparison
- `game/src/duel-log-export-import.js` — JSON export/import with hash verification
- `game/src/app-arena-replay-screens.js` — the five screens

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
