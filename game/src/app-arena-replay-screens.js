// BotArena app: Arena (live duel), Replay, Leaderboard, Version comparison
// and Developer screens, all rendered from the duel engine's logs.
// Deterministic screenshot scenes: ?shot=arena|replay|leaderboard|versions
// with &seed=... opens that screen at a fixed step, no timers running.

import { playDuel, allEntries, START_CAPACITY } from './duel-engine.js';
import { BUILTIN_BOTS, BOT_VERSIONS } from './bots-builtin.js';
import { runRoundRobin, compareBotVersions } from './leaderboard-and-versions.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLog } from './duel-log-export-import.js';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const state = {
  tab: shot === 'replay' ? 'replay'
    : shot === 'leaderboard' ? 'leaderboard'
    : shot === 'versions' ? 'versions' : 'arena',
  botAId: 'taktik', botBId: 'sprint',
  seed: params.get('seed') || '42',
  step: 0, playing: false, timer: null,
  log: null,
  replayLog: null, replayStep: 0,
  versionFamily: 'taktik',
  importMessage: '',
};

const $screen = document.getElementById('screen');
const $tabs = document.getElementById('tabs');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = (selected) => BUILTIN_BOTS.map((b) =>
  `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${b.name} ${b.version}</option>`).join('');
const findBot = (id) => BUILTIN_BOTS.find((b) => b.id === id) ?? BUILTIN_BOTS[0];

function currentLog() {
  if (!state.log || state.log.seed !== String(state.seed)
    || state.log.bots.A.id !== state.botAId || state.log.bots.B.id !== state.botBId) {
    state.log = playDuel(state.seed, findBot(state.botAId), findBot(state.botBId));
  }
  return state.log;
}

/** Running totals after `step` of 60 entries (step 0 = before order 1). */
function progressAt(log, step) {
  const entries = allEntries(log);
  if (step === 0) {
    return { score: { A: 0, B: 0 }, capacity: { A: START_CAPACITY, B: START_CAPACITY }, entry: null };
  }
  const entry = entries[step - 1];
  const legStart = entry.leg === 2 ? 30 : 0;
  const base = entry.leg === 2
    ? { A: entries[29].scoreAfter.A, B: entries[29].scoreAfter.B }
    : { A: 0, B: 0 };
  void legStart;
  return {
    score: { A: base.A + entry.scoreAfter.A, B: base.B + entry.scoreAfter.B },
    capacity: entry.capacityAfter,
    entry,
  };
}

function seedHashStrip(log) {
  return `<div class="seedhash">
    <span><span class="k">Seed</span><span class="v">${esc(log.seed)}</span></span>
    <span><span class="k">Duel-log hash</span><span class="v hash">${log.hash}</span></span>
  </div>`;
}

function fighterCard(log, side, progress) {
  const bot = log.bots[side];
  const cap = progress.capacity[side];
  const seat = progress.entry ? progress.entry.seats[side] + 1 : (side === 'A' ? 1 : 2);
  return `<div class="fighter ${side.toLowerCase()}">
    <div class="name">${esc(bot.name)} <span class="sub">${esc(bot.version)}</span></div>
    <div class="sub">Bot ${side} · Seat ${seat}${seat === 1 ? ' · wins ties' : ''}</div>
    <div class="score">${progress.score[side]}</div>
    <div class="cap">capacity left: <b>${cap}</b> / ${START_CAPACITY}</div>
    <div class="capbar"><i style="width:${(cap / START_CAPACITY) * 100}%"></i></div>
  </div>`;
}

function orderPanel(log, progress) {
  const e = progress.entry;
  if (!e) {
    return `<div class="orderbox"><div class="big">30 orders · played twice, seats swapped</div>
      <div class="why">Press play or step forward. Both hidden bids are revealed on every order.</div></div>`;
  }
  const bidText = (side) => {
    if (e.bids[side] === null) return 'pass';
    return e.judged[side].valid ? `bid ${e.bids[side]}` : `bid ${e.bids[side]} (invalid)`;
  };
  const cls = (side) => (e.winner === side ? 'win' : 'lose');
  const crown = (side) => (e.winner === side ? ' ★ wins +' + e.profit[side] : '');
  return `<div class="orderbox">
    <div class="big">Leg ${e.leg} · Order ${e.index + 1}/30 — needs ${e.size} capacity · ceiling ${e.ceiling} · cost ${e.cost}</div>
    <div class="bidrow">
      <span class="${cls('A')}">${esc(log.bots.A.name)}: ${bidText('A')}${crown('A')}</span>
      <span class="${cls('B')}">${esc(log.bots.B.name)}: ${bidText('B')}${crown('B')}</span>
    </div>
    <div class="why">${esc(e.why)}</div>
  </div>`;
}

function entriesTable(log, step, clickable) {
  const rows = allEntries(log).map((e, i) => {
    const winner = e.winner
      ? `<span class="pill ${e.winner.toLowerCase()}">${esc(log.bots[e.winner].name)}</span>`
      : '<span class="pill none">unfilled</span>';
    const bid = (side) => (e.bids[side] === null ? 'pass' : e.bids[side]);
    return `<tr data-step="${i + 1}" class="${i + 1 === step ? 'current' : ''}" ${clickable ? 'style="cursor:pointer"' : ''}>
      <td>${e.leg}.${e.index + 1}</td><td>${e.size}</td><td>${e.ceiling}</td><td>${e.cost}</td>
      <td>${bid('A')}</td><td>${bid('B')}</td><td>${winner}</td>
      <td>${e.profit.A || '–'}</td><td>${e.profit.B || '–'}</td>
      <td>${e.capacityAfter.A} / ${e.capacityAfter.B}</td></tr>`;
  }).join('');
  return `<div class="scroll"><table><thead><tr>
    <th>Leg.order</th><th>Size</th><th>Ceiling</th><th>Cost</th>
    <th>${esc(log.bots.A.name)} bid</th><th>${esc(log.bots.B.name)} bid</th><th>Winner</th>
    <th>+A</th><th>+B</th><th>Capacity A/B</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function transport(step, total, prefix) {
  return `<div class="transport">
    <button class="btn" id="${prefix}-back" ${step === 0 ? 'disabled' : ''}>◀ Step back</button>
    <button class="btn primary" id="${prefix}-play">${state.playing && prefix === 'arena' ? '❚❚ Pause' : '▶ Play'}</button>
    <button class="btn" id="${prefix}-fwd" ${step === total ? 'disabled' : ''}>Step forward ▶</button>
    <input type="range" id="${prefix}-range" min="0" max="${total}" value="${step}" aria-label="Order position">
    <span class="pos">Order ${step} / ${total}</span>
  </div>`;
}

function duelStage(log, step, prefix, clickable) {
  const progress = progressAt(log, step);
  const finished = step === 60;
  const verdict = finished
    ? (log.winner === 'draw'
      ? `Draw ${log.totals.A} – ${log.totals.B}`
      : `${log.bots[log.winner].name} wins the duel ${log.totals.A} – ${log.totals.B}`)
    : 'VS';
  return `${seedHashStrip(log)}
  <div class="versus">${fighterCard(log, 'A', progress)}
    <div class="mid"><div class="vs">${esc(verdict)}</div><div>leg ${progress.entry ? progress.entry.leg : 1} of 2</div></div>
    ${fighterCard(log, 'B', progress)}</div>
  ${orderPanel(log, progress)}
  ${transport(step, 60, prefix)}
  ${entriesTable(log, step, clickable)}`;
}

function wireTransport(prefix, getStep, setStep) {
  const rerender = () => render();
  document.getElementById(`${prefix}-back`)?.addEventListener('click', () => { stopPlay(); setStep(Math.max(0, getStep() - 1)); rerender(); });
  document.getElementById(`${prefix}-fwd`)?.addEventListener('click', () => { stopPlay(); setStep(Math.min(60, getStep() + 1)); rerender(); });
  document.getElementById(`${prefix}-range`)?.addEventListener('input', (ev) => { stopPlay(); setStep(Number(ev.target.value)); rerender(); });
  document.getElementById(`${prefix}-play`)?.addEventListener('click', () => {
    if (state.playing) { stopPlay(); rerender(); return; }
    if (getStep() >= 60) setStep(0);
    state.playing = true;
    state.timer = setInterval(() => {
      if (getStep() >= 60) { stopPlay(); rerender(); return; }
      setStep(getStep() + 1);
      rerender();
    }, 650);
    rerender();
  });
}

function stopPlay() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function renderArena() {
  const log = currentLog();
  $screen.innerHTML = `<div class="card">
    <div class="controls">
      <div><label for="botA">Bot A (Seat 1, leg 1)</label><select id="botA">${botOptions(state.botAId)}</select></div>
      <div><label for="botB">Bot B (Seat 2, leg 1)</label><select id="botB">${botOptions(state.botBId)}</select></div>
      <div><label for="seed">Seed</label><input type="text" id="seed" value="${esc(state.seed)}"></div>
      <button class="btn primary" id="new-duel">New duel</button>
      <button class="btn" id="random-seed">Random seed</button>
      <button class="btn" id="open-replay">Open in replay</button>
    </div>
    ${duelStage(log, state.step, 'arena', true)}
  </div>`;
  document.getElementById('botA').addEventListener('change', (e) => { state.botAId = e.target.value; state.step = 0; stopPlay(); render(); });
  document.getElementById('botB').addEventListener('change', (e) => { state.botBId = e.target.value; state.step = 0; stopPlay(); render(); });
  document.getElementById('new-duel').addEventListener('click', () => {
    state.seed = document.getElementById('seed').value.trim() || '42';
    state.step = 0; stopPlay(); render();
  });
  document.getElementById('random-seed').addEventListener('click', () => {
    state.seed = String(Math.floor(Math.random() * 100000));
    state.step = 0; stopPlay(); render();
  });
  document.getElementById('open-replay').addEventListener('click', () => {
    state.replayLog = currentLog();
    state.replayStep = state.step;
    state.tab = 'replay'; stopPlay(); render();
  });
  $screen.querySelectorAll('tr[data-step]').forEach((row) =>
    row.addEventListener('click', () => { stopPlay(); state.step = Number(row.dataset.step); render(); }));
  wireTransport('arena', () => state.step, (v) => { state.step = v; });
}

function renderReplay() {
  if (!state.replayLog) state.replayLog = currentLog();
  const log = state.replayLog;
  const progress = progressAt(log, state.replayStep);
  $screen.innerHTML = `<div class="card">
    <h2>Replay — ${esc(log.bots.A.name)} ${esc(log.bots.A.version)} vs ${esc(log.bots.B.name)} ${esc(log.bots.B.version)}</h2>
    <div class="controls">
      <div><label for="replay-seed">Open duel from seed</label><input type="text" id="replay-seed" value="${esc(log.seed)}"></div>
      <div><label for="replay-a">Bot A</label><select id="replay-a">${botOptions(log.bots.A.id)}</select></div>
      <div><label for="replay-b">Bot B</label><select id="replay-b">${botOptions(log.bots.B.id)}</select></div>
      <button class="btn primary" id="replay-open">Open replay</button>
      <button class="btn" id="replay-export">Export log JSON</button>
    </div>
    ${duelStage(log, state.replayStep, 'replay', true)}
    <p class="note" style="margin-top:14px"><b>Why this order ended this way:</b>
      ${progress.entry ? esc(progress.entry.why) : 'Step forward to the first order.'}
      The seed plus the two bots always rebuild this exact log — the hash above proves it.</p>
  </div>`;
  document.getElementById('replay-open').addEventListener('click', () => {
    const seed = document.getElementById('replay-seed').value.trim() || '42';
    state.replayLog = playDuel(seed,
      findBot(document.getElementById('replay-a').value),
      findBot(document.getElementById('replay-b').value));
    state.replayStep = 0; stopPlay(); render();
  });
  document.getElementById('replay-export').addEventListener('click', () => downloadDuelLog(log));
  $screen.querySelectorAll('tr[data-step]').forEach((row) =>
    row.addEventListener('click', () => { stopPlay(); state.replayStep = Number(row.dataset.step); render(); }));
  wireTransport('replay', () => state.replayStep, (v) => { state.replayStep = v; });
}

function renderLeaderboard() {
  const { rows, matches } = runRoundRobin(BUILTIN_BOTS, state.seed, 4);
  const body = rows.map((row, i) => `<tr>
    <td><b>${i + 1}</b></td><td><b>${esc(row.bot.name)}</b> ${esc(row.bot.version)}</td>
    <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
    <td><b>${row.points}</b></td><td>${row.avgScore.toFixed(1)}</td></tr>`).join('');
  $screen.innerHTML = `<div class="card">
    <h2>Leaderboard — round-robin, both seat orders</h2>
    <p class="note">Every pair meets as A-vs-B and B-vs-A over 4 seeds each (${matches.length} duels,
    base seed <b>${esc(state.seed)}</b>). League points: 3 per win, 1 per draw.
    Change the seed in the Arena to re-run the league on new orders.</p>
    <table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
    <th>League points</th><th>Avg score</th></tr></thead><tbody>${body}</tbody></table>
    <p class="note" style="margin-top:12px">Roster: Sprint bids low for volume · Marge bids for margin ·
    Taktik adapts to capacity and orders left · Zufall-fix is seeded pseudo-random ·
    Sniper waits for exceptional profit per capacity unit.</p>
  </div>`;
}

function renderVersions() {
  const family = BOT_VERSIONS[state.versionFamily];
  const [versionX, versionY] = family.versions;
  const opponents = BUILTIN_BOTS.filter((b) => b.id !== state.versionFamily).slice(0, 3);
  const result = compareBotVersions(versionX, versionY, opponents, state.seed, 3);
  const diffCell = (d) => `<span class="${d > 0 ? 'diffpos' : d < 0 ? 'diffneg' : ''}">${d > 0 ? '+' : ''}${d}</span>`;
  const perOpp = result.perOpponent.map((row) => `<tr>
    <td><b>${esc(row.opponent.name)}</b> ${esc(row.opponent.version)}</td>
    <td>${row.scoreX} <span class="note">(opp ${row.oppScoreX})</span></td>
    <td>${row.scoreY} <span class="note">(opp ${row.oppScoreY})</span></td>
    <td>${diffCell(row.diff)}</td></tr>`).join('');
  const changed = result.changedOrders.slice(0, 40).map((c) => `<tr>
    <td>${esc(c.opponent)}</td><td>${esc(c.seed)}</td><td>${c.leg}.${c.index + 1}</td>
    <td>${c.size} / ${c.ceiling}</td>
    <td>${c.bidX ?? 'pass'} → ${c.bidY ?? 'pass'}</td>
    <td>${c.winnerX ?? '—'} → ${c.winnerY ?? '—'}</td>
    <td>${c.profitX} → ${c.profitY}</td></tr>`).join('');
  $screen.innerHTML = `<div class="card">
    <h2>Version comparison — same opponents, same seeds</h2>
    <div class="controls">
      <div><label for="family">Bot family</label><select id="family">
        ${Object.entries(BOT_VERSIONS).map(([id, f]) =>
          `<option value="${id}" ${id === state.versionFamily ? 'selected' : ''}>${f.label} ${f.versions[0].version} vs ${f.versions[1].version}</option>`).join('')}
      </select></div>
      <div><label>Base seed</label><input type="text" value="${esc(state.seed)}" disabled></div>
    </div>
    <p class="note"><b>${esc(versionX.name)} ${versionX.version}</b> and <b>${esc(versionY.name)} ${versionY.version}</b>
    each played ${result.duelsEach} duels against the same three opponents on identical seeds.
    Totals: ${versionX.version} <b>${result.totalX}</b> (${result.winsX} duel wins) ·
    ${versionY.version} <b>${result.totalY}</b> (${result.winsY} duel wins) ·
    difference ${diffCell(result.diff)} for ${versionY.version}.</p>
    <table><thead><tr><th>Opponent</th><th>${esc(versionX.name)} ${versionX.version} total</th>
    <th>${esc(versionY.name)} ${versionY.version} total</th><th>Diff (${versionY.version} − ${versionX.version})</th></tr></thead>
    <tbody>${perOpp}</tbody></table>
    <h2 style="margin-top:22px">Orders where the result changed (${result.changedOrders.length})</h2>
    <div class="scroll"><table><thead><tr><th>Opponent</th><th>Seed</th><th>Leg.order</th>
    <th>Size / ceiling</th><th>Bid ${versionX.version} → ${versionY.version}</th>
    <th>Winner ${versionX.version} → ${versionY.version}</th><th>Profit ${versionX.version} → ${versionY.version}</th></tr></thead>
    <tbody>${changed || '<tr><td colspan="7">No order changed.</td></tr>'}</tbody></table></div>
  </div>`;
  document.getElementById('family').addEventListener('change', (e) => {
    state.versionFamily = e.target.value; render();
  });
}

function renderDeveloper() {
  const log = currentLog();
  $screen.innerHTML = `<div class="card">
    <h2>Developer — write your own bot</h2>
    <p class="note">A bot is a JavaScript function that receives the <b>visible state</b> and returns one
    hidden integer bid, or <b>null</b> to pass. It never sees the opponent's bid or capacity.
    Use <b>state.random</b> (your private seeded stream) instead of Math.random so duels replay exactly.</p>
    <div class="grid2">
      <div><pre>// bot interface: bid(visibleState) -&gt; integer bid | null (pass)
function myBot(state) {
  // state.orderIndex   0..29
  // state.ordersLeft   30..1 (including this order)
  // state.size         capacity this order needs (1..5)
  // state.ceiling      price ceiling in points (8..28)
  // state.cost         your cost = 3 * size
  // state.capacityLeft your remaining capacity (24 at leg start)
  // state.scoreSoFar   your profit so far this leg
  // state.seat         1 or 2 (Seat 1 wins equal bids)
  // state.history      revealed past orders of this leg
  // state.random       () =&gt; [0,1), seeded per duel
  if (state.capacityLeft &lt; state.size) return null;
  const bid = state.cost + 2;          // valid only if
  return bid &lt;= state.ceiling ? bid : null; // cost &lt; bid &lt;= ceiling
}
// Register it in game/src/bots-builtin.js:
//   export const myBotEntry = asBot('my-bot', 'MyBot', 'v1', myBot);
// then add it to BUILTIN_BOTS — Arena, Replay, Leaderboard
// and Version comparison pick it up automatically.</pre></div>
      <div>
        <h2>Duel log JSON — export / import</h2>
        <p class="note">Export the current arena duel (seed <b>${esc(log.seed)}</b>, hash <b>${log.hash}</b>),
        or paste a previously exported log to import it into the replay screen.
        Import re-checks the hash, so altered logs are rejected.</p>
        <div class="transport">
          <button class="btn primary" id="dev-export">Download duel log JSON</button>
          <button class="btn" id="dev-fill">Show JSON below</button>
        </div>
        <textarea id="dev-json" placeholder="Paste a BotArena duel log JSON here, then import…"></textarea>
        <div class="transport" style="margin-top:10px">
          <button class="btn primary" id="dev-import">Import into replay</button>
          <span id="dev-msg">${state.importMessage}</span>
        </div>
      </div>
    </div>
  </div>`;
  document.getElementById('dev-export').addEventListener('click', () => downloadDuelLog(log));
  document.getElementById('dev-fill').addEventListener('click', () => {
    document.getElementById('dev-json').value = exportDuelLogJson(log);
  });
  document.getElementById('dev-import').addEventListener('click', () => {
    const result = importDuelLogJson(document.getElementById('dev-json').value);
    if (!result.ok) {
      state.importMessage = `<span class="err">${esc(result.error)}</span>`;
      render();
      return;
    }
    state.replayLog = result.log;
    state.replayStep = 0;
    state.importMessage = '<span class="ok">Imported — opening replay.</span>';
    state.tab = 'replay';
    render();
  });
}

const TABS = [
  ['arena', 'Arena'], ['replay', 'Replay'], ['leaderboard', 'Leaderboard'],
  ['versions', 'Version comparison'], ['developer', 'Developer'],
];

function render() {
  $tabs.innerHTML = TABS.map(([id, label]) =>
    `<button data-tab="${id}" class="${state.tab === id ? 'active' : ''}">${label}</button>`).join('');
  $tabs.querySelectorAll('button').forEach((btn) =>
    btn.addEventListener('click', () => { stopPlay(); state.tab = btn.dataset.tab; render(); }));
  if (state.tab === 'arena') renderArena();
  else if (state.tab === 'replay') renderReplay();
  else if (state.tab === 'leaderboard') renderLeaderboard();
  else if (state.tab === 'versions') renderVersions();
  else renderDeveloper();
}

// Deterministic screenshot scenes (fixed step, no animation timers).
if (shot === 'arena') state.step = 17;
if (shot === 'replay') { state.replayLog = currentLog(); state.replayStep = 23; }
render();
