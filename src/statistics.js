const phaseOrder = ({ phase, round }) => round * 2 - Number(phase === 'night');
const elapsed = (start, end) => {
  const difference = Date.parse(end) - Date.parse(start);
  return Number.isFinite(difference) && difference >= 0 ? difference : null;
};

export function gameStatistics(game) {
  const start = game.events.find(entry => entry.type === 'start');
  const startedAt = start?.at ?? null;
  const initial = new Map((start?.roles ?? []).map(player => [player.id, player]));
  const players = new Map(game.seats.map(seat => [seat.id, { seat, left: false }]));
  for (const seat of game.departed ?? []) players.set(seat.id, { seat, left: true });

  const byPhase = new Map();
  const milestones = [];
  let deaths = 0, executions = 0, nominations = 0, nightActions = 0, skipped = 0;
  for (const entry of game.events) {
    const { type, phase, round, player, at } = entry;
    if (type === 'arrival' && !initial.has(player)) initial.set(player, { role: entry.role, team: entry.team, believed: entry.role });
    if (type === 'outcome' || !['day', 'night'].includes(phase)) continue;

    const order = phaseOrder(entry);
    if (!byPhase.has(order)) byPhase.set(order, { phase, round, startedAt: null, deaths: 0, executions: 0,
      nominations: 0, nightActions: 0, skipped: 0 });
    const row = byPhase.get(order);
    if (type === 'start' || type === 'phase') row.startedAt ??= at;
    if (type === 'death' && !entry.simulated) { row.deaths++; deaths++; }
    if (type === 'execution') { row.executions++; executions++; }
    if (type === 'nomination') { row.nominations++; nominations++; }
    if (type === 'nightAction' && entry.status === 'recorded') { row.nightActions++; nightActions++; }
    if (type === 'nightAction' && entry.status === 'skipped') { row.skipped++; skipped++; }
    if (['death', 'execution', 'revival'].includes(type)) milestones.push(entry);
  }
  const ordered = [...byPhase.entries()].sort(([a], [b]) => a - b);
  const phases = ordered.map(([order, row], index) => {
    const next = ordered[index + 1];
    const endedAt = next?.[0] === order + 1 ? next[1].startedAt :
      !next && order === phaseOrder(game) ? game.endedAt : null;
    return { ...row, endedAt, duration: elapsed(row.startedAt, endedAt) };
  });
  const roster = [...players].map(([id, player]) => ({ ...player, initial: initial.get(id) }));
  const prep = { seats: 0, bag: 0, draw: 0 };
  let stage = 'seats';
  let since = game.createdAt;
  const prepEnd = startedAt ?? game.endedAt;
  for (const entry of game.log ?? []) {
    if (entry.at > prepEnd) break;
    const next = entry.kind === 'undo'
      ? game.log.find(change => change.id === entry.target)?.delta?.setup?.before?.stage
      : entry.delta?.setup?.after?.stage;
    if (!next || next === stage) continue;
    prep[stage] += elapsed(since, entry.at) ?? 0;
    since = entry.at;
    stage = next;
  }
  prep[stage] += elapsed(since, prepEnd) ?? 0;
  return { prep, prepTime: elapsed(game.createdAt, prepEnd), total: elapsed(game.createdAt, game.endedAt),
    startedAt, duration: elapsed(startedAt, game.endedAt), roster, phases, milestones,
    deaths, executions, nominations, nightActions, skipped,
    days: phases.filter(row => row.phase === 'day').length,
    nights: phases.filter(row => row.phase === 'night').length };
}
