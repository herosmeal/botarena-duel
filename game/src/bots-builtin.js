// Built-in deterministic bots and the bot interface they implement.
//
// BOT INTERFACE — a bot is a plain object with a `bid(visibleState)` function
// (a bare function works too, see `asBot` below). On every order the engine
// calls it with ONLY what that bot may see, and it returns one hidden
// integer bid, or null to pass:
//
//   visibleState = {
//     orderIndex,    // 0..29
//     ordersLeft,    // orders remaining including this one (30..1)
//     size,          // capacity units this order needs (1..5)
//     ceiling,       // price ceiling in points (8..28)
//     cost,          // your cost: 3 * size
//     capacityLeft,  // your remaining capacity (starts at 24 each leg)
//     scoreSoFar,    // your profit so far in this leg
//     seat,          // 1 or 2; Seat 1 wins equal bids (fixed priority)
//     history,       // revealed past orders of this leg: {index,size,ceiling,bids,winnerSeat}
//     random,        // your private seeded random stream: () => [0,1)
//   }
//
// A bid counts only if cost < bid <= ceiling and capacityLeft >= size.
// Lowest valid bid wins the order; the winner earns bid - cost.
// Bots must be deterministic: use state.random, never Math.random or Date,
// so the same seed and bots always replay the identical duel log.

/** Wrap a bare bid function into a bot object (developer entry point). */
export function asBot(id, name, version, bidFunction) {
  return { id, name, version, bid: bidFunction };
}

function clampBid(state, wanted) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(wanted)));
  return bid > state.cost && bid <= state.ceiling ? bid : null;
}

// Sprint: bids just above cost to win volume. v2 shades up on big orders
// and stops wasting capacity once it is nearly gone.
export const sprintV1 = asBot('sprint', 'Sprint', 'v1', (state) =>
  clampBid(state, state.cost + 1));

export const sprintV2 = asBot('sprint', 'Sprint', 'v2', (state) => {
  // v2 learned capacity is the real budget: skip bulky orders early so the
  // 24 units last, and shade two points above cost instead of one.
  if (state.size >= 4 && state.ordersLeft > 8) return null;
  if (state.capacityLeft <= 4 && state.ordersLeft > 6 && state.size >= 3) return null;
  return clampBid(state, state.cost + 2);
});

// Marge: bids for margin — only plays when the ceiling leaves real profit,
// and asks close to the ceiling. v2 demands less margin late in the leg.
export const margeV1 = asBot('marge', 'Marge', 'v1', (state) => {
  if (state.ceiling - state.cost < 6) return null;
  return clampBid(state, state.ceiling - 1);
});

export const margeV2 = asBot('marge', 'Marge', 'v2', (state) => {
  const wantedMargin = state.ordersLeft <= 8 ? 3 : 5;
  if (state.ceiling - state.cost < wantedMargin) return null;
  return clampBid(state, state.ceiling - 2);
});

// Taktik: adapts to remaining capacity and orders left. When capacity is
// plentiful relative to the orders left it bids low to convert it; when
// capacity is scarce it holds out for high profit per capacity unit.
// v2 also reads the revealed history: if the opponent keeps undercutting,
// it shades one point lower; if the opponent passes often, it asks more.
function taktikBid(state, useHistory) {
  if (state.capacityLeft < state.size) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  const capacityPerOrder = state.capacityLeft / state.ordersLeft;
  const profitPerUnit = headroom / state.size;
  // Scarcity price: the profit per unit Taktik insists on keeping.
  let keepPerUnit = capacityPerOrder >= 1.6 ? 0.4 : capacityPerOrder >= 1.0 ? 1.1 : 2.0;
  if (state.ordersLeft <= 5) keepPerUnit *= 0.4; // spend it or lose it
  if (profitPerUnit < keepPerUnit) return null;
  let bid = state.cost + Math.max(1, Math.round(keepPerUnit * state.size));
  if (useHistory && state.history.length >= 4) {
    const oppSeat = state.seat === 1 ? 1 : 0;
    const recent = state.history.slice(-6);
    const oppPasses = recent.filter((h) => h.bids[oppSeat] === null).length;
    const oppWins = recent.filter((h) => h.winnerSeat === oppSeat).length;
    if (oppPasses >= 3) bid += 2; // opponent is picky: ask more
    else if (oppWins >= 4) bid -= 1; // opponent undercuts: shade lower
  }
  return clampBid(state, bid);
}

export const taktikV1 = asBot('taktik', 'Taktik', 'v1', (state) => taktikBid(state, false));
export const taktikV2 = asBot('taktik', 'Taktik', 'v2', (state) => taktikBid(state, true));

// Zufall-fix: seeded pseudo-random. Every draw comes from state.random, the
// engine's per-seat stream, so its "random" bids replay exactly per seed.
export const zufallFix = asBot('zufall-fix', 'Zufall-fix', 'v1', (state) => {
  if (state.capacityLeft < state.size) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  if (state.random() < 0.18) return null; // sometimes sits an order out
  const bid = state.cost + 1 + Math.floor(state.random() * headroom);
  return clampBid(state, bid);
});

// Sniper: only strikes when profit per capacity unit is exceptional, then
// bids the minimum that still leaves that margin. Patient, few wins.
export const sniper = asBot('sniper', 'Sniper', 'v1', (state) => {
  const headroom = state.ceiling - state.cost;
  if (headroom / state.size < 2.2) return null;
  return clampBid(state, state.cost + Math.ceil(headroom * 0.45));
});

/** The roster that ships in the arena and plays the leaderboard. */
export const BUILTIN_BOTS = [sprintV2, margeV2, taktikV2, zufallFix, sniper];

/** Bot families with two versions, for the version-comparison screen. */
export const BOT_VERSIONS = {
  sprint: { label: 'Sprint', versions: [sprintV1, sprintV2] },
  marge: { label: 'Marge', versions: [margeV1, margeV2] },
  taktik: { label: 'Taktik', versions: [taktikV1, taktikV2] },
};

export function botByIdVersion(id, version) {
  const family = BOT_VERSIONS[id];
  if (family) return family.versions.find((b) => b.version === version) ?? family.versions[0];
  return BUILTIN_BOTS.find((b) => b.id === id) ?? BUILTIN_BOTS[0];
}
