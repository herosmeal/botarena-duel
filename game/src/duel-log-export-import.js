// JSON export and import of a full duel log (developer page).
// Export is the exact log object the engine produced, hash included.
// Import validates the shape, then re-derives the hash: a log whose hash
// does not match its contents is rejected, so an imported replay is
// provably the duel that was exported. Imported logs render in the replay
// screen exactly like a duel opened from its seed.

import { duelLogHash, ORDERS_PER_DUEL } from './duel-engine.js';

/** Serialize a duel log to pretty JSON text for download / copy-paste. */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/** Suggested file name for an exported log, e.g. botarena-seed-42-a1b2c3.json. */
export function duelLogFileName(log) {
  return `botarena-seed-${log.seed}-${log.hash.slice(0, 6)}.json`;
}

function fail(message) {
  return { ok: false, error: message };
}

/**
 * Parse and validate duel-log JSON text.
 * Returns { ok: true, log } or { ok: false, error } with a readable reason.
 */
export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    return fail('That is not valid JSON.');
  }
  if (!log || typeof log !== 'object') return fail('The log must be a JSON object.');
  if (log.format !== 'botarena-duel-log') return fail('Missing format "botarena-duel-log".');
  if (typeof log.seed !== 'string' || log.seed === '') return fail('The log has no seed.');
  if (!log.bots?.A?.name || !log.bots?.B?.name) return fail('The log does not name both bots.');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) {
    return fail(`A duel has exactly ${ORDERS_PER_DUEL} orders.`);
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2) {
    return fail('A duel log has two legs (seats swapped).');
  }
  for (const leg of log.legs) {
    if (!Array.isArray(leg.entries) || leg.entries.length !== ORDERS_PER_DUEL) {
      return fail(`Each leg lists ${ORDERS_PER_DUEL} order entries.`);
    }
    for (const entry of leg.entries) {
      const shapeOk = entry && Number.isInteger(entry.size) && Number.isInteger(entry.ceiling)
        && entry.bids && 'A' in entry.bids && 'B' in entry.bids
        && entry.capacityAfter && entry.scoreAfter;
      if (!shapeOk) return fail('An order entry is missing bids, capacity or score.');
    }
  }
  if (!log.totals || !Number.isInteger(log.totals.A) || !Number.isInteger(log.totals.B)) {
    return fail('The log has no integer totals.');
  }
  if (typeof log.hash !== 'string' || duelLogHash(log) !== log.hash) {
    return fail('Hash mismatch: this log was altered after export.');
  }
  return { ok: true, log };
}

/** Trigger a browser download of the exported JSON (no network involved). */
export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = duelLogFileName(log);
  link.click();
  URL.revokeObjectURL(url);
}
