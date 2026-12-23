// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// A duel is exactly 30 orders. Each order needs 1-5 capacity units and pays
// at most 8-28 points (its price ceiling). Each bot starts every playing
// with 24 capacity units. On each order both bots see the order size, the
// ceiling and their own remaining capacity, then submit one hidden integer
// bid or pass. A bid is valid only if it is above cost (3 points per
// capacity unit), not above the ceiling, and the bot has enough capacity.
// The lowest valid bid wins; on equal bids the fixed seat priority decides
// (Seat 1, the first seat, always wins ties). The winner spends the
// capacity and earns its own bid minus its cost. An order with no valid
// bid goes to nobody. Every order sequence is played twice with the seats
// swapped; the higher total score wins the duel, equal totals are a draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_SEAT = 0; // fixed seat priority: Seat 1 (index 0) wins equal bids

/** Hash any seed text/number to a uint32 (FNV-1a). */
export function seedToUint32(seed) {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic PRNG (mulberry32): same seed, same stream, everywhere. */
export function makeRng(seed) {
  let a = seedToUint32(seed);
  return function nextRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel seed: size 1-5 capacity, ceiling 8-28 points. */
export function generateOrders(seed) {
  const rng = makeRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

/**
 * Why a bid counts or not. Returns { valid, reason } where reason is one of
 * 'ok' | 'pass' | 'not-integer' | 'at-or-below-cost' | 'above-ceiling' |
 * 'not-enough-capacity'.
 */
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not-integer' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not-enough-capacity' };
  if (bid <= order.cost) return { valid: false, reason: 'at-or-below-cost' };
  if (bid > order.ceiling) return { valid: false, reason: 'above-ceiling' };
  return { valid: true, reason: 'ok' };
}

const REASON_TEXT = {
  pass: 'passed',
  'not-integer': 'bid was not an integer',
  'at-or-below-cost': 'bid not above cost',
  'above-ceiling': 'bid above the ceiling',
  'not-enough-capacity': 'not enough capacity left',
};

/** Human sentence for why an order ended the way it did (replay screen). */
export function explainOrder(entry, nameA, nameB) {
  const names = { A: nameA, B: nameB };
  const seatName = (side) => (entry.seats[side] === TIE_SEAT ? 'Seat 1' : 'Seat 2');
  if (!entry.winner) {
    const bits = ['A', 'B'].map((s) => `${names[s]} ${REASON_TEXT[entry.judged[s].reason]}`);
    return `No valid bid — order unfilled. ${bits.join('; ')}.`;
  }
  const w = entry.winner;
  const l = w === 'A' ? 'B' : 'A';
  const head = `${names[w]} wins at ${entry.bids[w]} (profit ${entry.profit[w]} = bid − cost ${entry.cost}).`;
  if (!entry.judged[l].valid) {
    return `${head} ${names[l]} ${REASON_TEXT[entry.judged[l].reason]}, so the only valid bid took it.`;
  }
  if (entry.bids[l] === entry.bids[w]) {
    return `${head} Equal bids ${entry.bids[w]} — fixed seat priority: ${seatName(w)} (${names[w]}) wins ties.`;
  }
  return `${head} Lowest valid bid beats ${names[l]}'s ${entry.bids[l]}.`;
}

/**
 * Play one leg: `seatBots[0]` sits in Seat 1, `seatBots[1]` in Seat 2.
 * `sides` maps each seat to 'A' or 'B' (the duel identities), so leg 2 can
 * swap seats while scores stay attached to the bots, not the seats.
 * Each bot receives only its visible state (see bots-builtin.js).
 */
export function playLeg(orders, seatBots, sides, seed, leg) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const history = [];
  const entries = [];
  // One private deterministic random stream per seat, for seeded bots.
  const streams = seatBots.map((bot, seat) =>
    makeRng(`bot:${seed}:leg${leg}:seat${seat}:${bot.id}`));
  for (const order of orders) {
    const bids = [null, null];
    const judged = [null, null];
    for (let seat = 0; seat < 2; seat++) {
      const visibleState = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: capacity[seat],
        scoreSoFar: score[seat],
        seat: seat + 1,
        history: history.map((h) => ({ ...h })),
        random: streams[seat],
      };
      let bid = null;
      try {
        bid = seatBots[seat].bid(visibleState);
      } catch {
        bid = null; // a crashing bot passes; the duel log stays complete
      }
      bids[seat] = bid === undefined ? null : bid;
      judged[seat] = judgeBid(bids[seat], order, capacity[seat]);
    }
    let winnerSeat = null;
    if (judged[0].valid && judged[1].valid) {
      if (bids[0] < bids[1]) winnerSeat = 0;
      else if (bids[1] < bids[0]) winnerSeat = 1;
      else winnerSeat = TIE_SEAT;
    } else if (judged[0].valid) winnerSeat = 0;
    else if (judged[1].valid) winnerSeat = 1;

    const profit = [0, 0];
    if (winnerSeat !== null) {
      capacity[winnerSeat] -= order.size;
      profit[winnerSeat] = bids[winnerSeat] - order.cost;
      score[winnerSeat] += profit[winnerSeat];
    }
    const bySide = (values) => ({ A: values[sides.indexOf('A')], B: values[sides.indexOf('B')] });
    const entry = {
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      seats: { A: sides.indexOf('A'), B: sides.indexOf('B') },
      bids: bySide(bids),
      judged: bySide(judged),
      winner: winnerSeat === null ? null : sides[winnerSeat],
      profit: bySide(profit),
      capacityAfter: bySide([...capacity]),
      scoreAfter: bySide([...score]),
    };
    entry.why = explainOrder(entry, seatBots[sides.indexOf('A')].name, seatBots[sides.indexOf('B')].name);
    entries.push(entry);
    history.push({
      index: order.index, size: order.size, ceiling: order.ceiling,
      bids: [...bids], winnerSeat,
    });
  }
  return { entries, scoreBySeat: score, capacityBySeat: capacity };
}

/**
 * Play a full duel: the seed's 30 orders twice, seats swapped in leg 2.
 * Returns the complete duel log — the single source every screen renders.
 */
export function playDuel(seed, botA, botB) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, [botA, botB], ['A', 'B'], seed, 1);
  const leg2 = playLeg(orders, [botB, botA], ['B', 'A'], seed, 2);
  const totals = {
    A: leg1.scoreBySeat[0] + leg2.scoreBySeat[1],
    B: leg1.scoreBySeat[1] + leg2.scoreBySeat[0],
  };
  const log = {
    format: 'botarena-duel-log',
    version: 1,
    seed: String(seed),
    bots: {
      A: { id: botA.id, name: botA.name, version: botA.version },
      B: { id: botB.id, name: botB.name, version: botB.version },
    },
    rules: {
      orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT, tieSeat: TIE_SEAT + 1,
    },
    orders,
    legs: [
      { leg: 1, seat1: 'A', seat2: 'B', entries: leg1.entries },
      { leg: 2, seat1: 'B', seat2: 'A', entries: leg2.entries },
    ],
    totals,
    winner: totals.A === totals.B ? 'draw' : totals.A > totals.B ? 'A' : 'B',
  };
  log.hash = duelLogHash(log);
  return log;
}

/** Short hash of a duel log (cyrb53 over its canonical JSON, 12 hex chars). */
export function duelLogHash(log) {
  const { hash, ...unsigned } = log;
  const text = JSON.stringify(unsigned);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const value = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return value.toString(16).padStart(12, '0').slice(-12);
}

/** Flat list of all 60 order entries (leg 1 then leg 2) for step-through UI. */
export function allEntries(log) {
  return [...log.legs[0].entries, ...log.legs[1].entries];
}
