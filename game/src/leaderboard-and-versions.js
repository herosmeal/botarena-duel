// Leaderboard round-robin and bot version comparison, both built purely
// from playDuel so every number on screen replays from its seed.

import { playDuel, allEntries } from './duel-engine.js';

/**
 * Round-robin of all built-in bots: each pair meets in both seat orders
 * (bot X as A vs bot Y as B, then swapped), over `seedsPerPair` seeds.
 * Note a single duel already swaps seats between its two legs; the swapped
 * pairing additionally swaps who is "bot A" for the whole duel.
 * Returns rows sorted by league points (3 win / 1 draw), then avg score.
 */
export function runRoundRobin(bots, baseSeed, seedsPerPair = 4) {
  const table = new Map(bots.map((bot) => [bot.id + bot.version, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreTotal: 0,
  }]));
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      for (let s = 0; s < seedsPerPair; s++) {
        const seed = `${baseSeed}-${i}${j}-${s}`;
        const log = playDuel(seed, bots[i], bots[j]);
        matches.push({ seed, a: bots[i], b: bots[j], totals: log.totals, winner: log.winner, hash: log.hash });
        const rowA = table.get(bots[i].id + bots[i].version);
        const rowB = table.get(bots[j].id + bots[j].version);
        rowA.played++; rowB.played++;
        rowA.scoreTotal += log.totals.A;
        rowB.scoreTotal += log.totals.B;
        if (log.winner === 'draw') {
          rowA.draws++; rowB.draws++; rowA.points += 1; rowB.points += 1;
        } else if (log.winner === 'A') {
          rowA.wins++; rowB.losses++; rowA.points += 3;
        } else {
          rowB.wins++; rowA.losses++; rowB.points += 3;
        }
      }
    }
  }
  const rows = [...table.values()].map((row) => ({
    ...row,
    avgScore: row.played ? row.scoreTotal / row.played : 0,
  }));
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore
    || x.bot.name.localeCompare(y.bot.name));
  return { rows, matches };
}

/**
 * Version comparison: bot version X and version Y each face the same three
 * opponents on the same seeds. Returns per-opponent totals for both
 * versions, the overall difference, and every order whose result changed
 * (different winner or different profit for the compared bot).
 */
export function compareBotVersions(versionX, versionY, opponents, baseSeed, seedsPerOpponent = 3) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppScoreX = 0;
    let oppScoreY = 0;
    for (let s = 0; s < seedsPerOpponent; s++) {
      const seed = `${baseSeed}-vs-${opponent.id}-${s}`;
      const logX = playDuel(seed, versionX, opponent);
      const logY = playDuel(seed, versionY, opponent);
      scoreX += logX.totals.A; oppScoreX += logX.totals.B;
      scoreY += logY.totals.A; oppScoreY += logY.totals.B;
      if (logX.winner === 'A') winsX++;
      if (logY.winner === 'A') winsY++;
      const entriesX = allEntries(logX);
      const entriesY = allEntries(logY);
      for (let k = 0; k < entriesX.length; k++) {
        const ex = entriesX[k];
        const ey = entriesY[k];
        if (ex.winner !== ey.winner || ex.profit.A !== ey.profit.A || ex.bids.A !== ey.bids.A) {
          changedOrders.push({
            opponent: opponent.name, seed, leg: ex.leg, index: ex.index,
            size: ex.size, ceiling: ex.ceiling,
            bidX: ex.bids.A, bidY: ey.bids.A, oppBidX: ex.bids.B, oppBidY: ey.bids.B,
            winnerX: ex.winner, winnerY: ey.winner,
            profitX: ex.profit.A, profitY: ey.profit.A,
          });
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({
      opponent, scoreX, scoreY, oppScoreX, oppScoreY, diff: scoreY - scoreX,
    });
  }
  return {
    versionX, versionY, perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY,
    duelsEach: opponents.length * seedsPerOpponent,
  };
}
