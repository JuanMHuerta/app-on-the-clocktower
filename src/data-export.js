import { gameStatistics } from './statistics.js';
import { zipFiles } from './zip.js';

function csv(headers, rows) {
  function cell(value) {
    if (value == null) return '';
    if (typeof value !== 'string') value = typeof value === 'object' ? JSON.stringify(value) : String(value);
    // Text from players and notes must not become a spreadsheet formula.
    else if (/^[\t\r\n]|^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  }
  return '\uFEFF' + [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

function localDrafts() {
  const drafts = Object.create(null);
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith('vigilia/')) continue;
    drafts[key] = localStorage.getItem(key);
  }
  return drafts;
}

function ballotStatus(entry) {
  if (entry.triggered) return 'interrumpida';
  if (entry.pardoned) return 'sin_efecto';
  if (entry.votesSkipped) return 'externo';
  if (entry.votes == null) return 'pendiente';
  return entry.voterIds ? 'por_persona' : 'total';
}

export function buildExport(book, { gameId, sessionId, exportedAt, drafts = {} }) {
  const game = gameId ? book.games.find(game => game.id === gameId) : null;
  if (gameId && !game) throw new Error('La partida ya no está disponible.');
  const session = sessionId ? book.sessions.find(s => s.id === sessionId) : null;
  if (sessionId && !session) throw new Error('La sesión ya no está disponible.');
  const games = game ? [game] : session ? book.games.filter(g => g.sessionId === sessionId) : book.games;
  const sessionDate = game => game.sessionDate ?? book.sessions.find(s => s.id === game.sessionId)?.date;
  const location = game => book.sessions.find(s => s.id === game.sessionId)?.location;
  const scope = game ? 'game' : session ? 'session' : 'all';
  const gameIds = new Set(games.map(g => g.id));
  const participantIds = new Set(games.flatMap(g => g.seats.map(p => p.id)));
  const people = session ? book.people.filter(p => session.people.includes(p.id) || participantIds.has(p.id)) : book.people;
  const records = game ? { game, sessionDate: sessionDate(game), location: location(game) } : session ? { session, people, games } : { book };
  const raw = { version: 1, exportedAt, scope, ...records, drafts: scope === 'all' ? drafts :
    Object.fromEntries(Object.entries(drafts).filter(([key]) => gameIds.has(key.split('/')[2]))) };
  const files = { 'datos.json': JSON.stringify(raw, null, 2) };
  const gamesRows = [], players = [], phases = [], events = [], deaths = [], actions = [], audit = [];
  const nominations = [], executions = [], abilities = [], reveals = [], tables = [], setups = [];
  for (const game of games) {
    const stats = gameStatistics(game);
    const id = game.id;
    const start = game.events.find(e => e.type === 'start');
    const outcome = game.events.findLast(e => e.type === 'outcome');
    const setup = start?.setup ?? game.setup ?? {};
    setups.push([id, setup.roleIds, setup.travellerIds, setup.modifiers, start?.bag ?? setup.bag, setup.drawn,
      setup.bluffs, setup.links, setup.firstNight, setup]);
    gamesRows.push([id, game.sessionId, game.number, game.scriptId, game.script, game.status, game.outcome,
      game.createdAt, stats.startedAt, game.endedAt, stats.duration, game.notes, sessionDate(game), outcome?.reason,
      game.snapshot, start?.roles?.length, stats.roster.length, stats.nights, stats.days, stats.deaths,
      stats.executions, stats.nominations, stats.nightActions, stats.skipped, game.storyteller, location(game), stats.prepTime, stats.total, game.attempts?.length ?? 0]);
    for (const { seat, initial, left } of stats.roster) {
      const position = start?.roles?.findIndex(p => p.id === seat.id) ?? -1;
      const arrival = game.events.find(e => e.type === 'arrival' && e.player === seat.id);
      const departure = game.events.find(e => e.type === 'departure' && e.player === seat.id);
      players.push([id, seat.id, seat.name, initial?.role, initial?.believed, initial?.team,
        seat.role, seat.believed, seat.team, seat.role ? seat.alive || !!seat.feignsDeath : null,
        seat.feignsDeath, left, seat.notes, position >= 0 ? position + 1 : arrival?.position,
        left ? departure?.position : game.seats.indexOf(seat) + 1, arrival?.at, departure?.at, setup.drawn?.[seat.id],
        seat.ghost, seat.used, seat.gained, seat.reminders, seat]);
    }
    for (const row of stats.phases) {
      phases.push([id, row.phase, row.round, row.startedAt, row.endedAt, row.duration,
        row.deaths, row.executions, row.nominations, row.nightActions, row.skipped]);
    }
    for (const [index, event] of game.events.entries()) {
      const columns = [id, event.id, index + 1, event.at, event.phase, event.round];
      events.push([...columns, event.type, event]);
      if (['start', 'phase', 'outcome'].includes(event.type)) {
        event.roles?.forEach((seat, index) => tables.push([...columns, event.type, index + 1, seat.id,
          seat.role, seat.believed, seat.team, seat.alive, seat.ghost, seat.feignsDeath, seat, event.rotation]));
      }
      if (event.type === 'nomination') nominations.push([...columns, event.from, event.to, ballotStatus(event),
        event.votes, event.votedAt, event.threshold, event.maxVotes, event.ghostVoters, event.voterIds,
        event.livingIds, event.availableGhostIds, event.fromRole, event.toRole, event.evilOnly, event.butcher, event.note]);
      if (event.type === 'execution') executions.push([...columns, event.player, event.role, event.team, event.reason,
        event.survived, event.nominationId, event.note]);
      if (['ability', 'slayer', 'exile', 'ghostVote'].includes(event.type)) abilities.push([...columns,
        event.kind ?? event.type, event.player ?? event.from, event.to ? [event.to] : event.targets, event.answer,
        event.note, event]);
      if (event.type === 'reveal') reveals.push([...columns, event.stepId, event.payload.title, event.payload.lines, event.payload, event.recipientId]);
      if (event.type === 'death') deaths.push([...columns, event.player, event.role,
        event.teamAtDeath, event.cause, event.source, !!event.simulated, !!event.hidden, event.executionId, event.impairmentAtDeath]);
      if (event.type === 'nightAction') actions.push([...columns, event.step.id, event.step.kind, event.step.actor,
        event.status, event.input.targets, event.input, event.changes]);
    }
    for (const entry of game.log) {
      audit.push([id, entry.id, entry.at, entry.kind, entry.label, entry.target, entry.details, entry.delta]);
    }
  }
  const eventColumns = ['partida_id', 'evento_id', 'orden', 'hora', 'fase', 'ronda'];
  files['partidas.csv'] = csv(['partida_id', 'sesion_id', 'numero', 'guion_id', 'guion', 'estado', 'equipo_ganador',
    'creada', 'inicio', 'fin', 'duracion_ms', 'notas', 'fecha_sesion', 'motivo_cierre', 'version_reglas', 'jugadores_iniciales',
    'participantes', 'noches', 'dias', 'muertes', 'ejecuciones', 'nominaciones', 'pasos_registrados', 'pasos_omitidos', 'narrador', 'lugar', 'preparacion_ms', 'total_ms', 'reinicios'], gamesRows);
  files['preparacion.csv'] = csv(['partida_id', 'personajes_json', 'viajeros_json', 'modificadores_json', 'bolsa_json',
    'reparto_json', 'coartadas_json', 'vinculos_json', 'primera_noche_json', 'preparacion_json'], setups);
  files['jugadores.csv'] = csv(['partida_id', 'jugador_id', 'nombre', 'personaje_inicial', 'percibido_inicial',
    'equipo_inicial', 'personaje_final', 'percibido_final', 'equipo_final', 'vivo', 'muerte_aparente', 'se_retiro', 'notas',
    'asiento_inicial', 'asiento_final', 'entrada', 'salida', 'ficha', 'voto_fantasma', 'habilidad_usada', 'habilidad_adquirida',
    'recordatorios_json', 'estado_json'], players);
  files['fases.csv'] = csv(['partida_id', 'fase', 'ronda', 'inicio', 'fin', 'duracion_ms', 'muertes',
    'ejecuciones', 'nominaciones', 'pasos_registrados', 'pasos_omitidos'], phases);
  files['eventos.csv'] = csv([...eventColumns, 'tipo', 'datos_json'], events);
  files['mesa.csv'] = csv([...eventColumns, 'momento', 'asiento', 'jugador_id', 'personaje', 'percibido', 'equipo',
    'vivo_en_mesa', 'voto_fantasma', 'muerte_aparente', 'estado_json', 'giro'], tables);
  files['nominaciones.csv'] = csv([...eventColumns, 'nominador_id', 'nominado_id', 'recuento', 'votos', 'hora_recuento',
    'minimo', 'maximo', 'fantasmas_marcados_json', 'votantes_json', 'vivos_json', 'fantasmas_disponibles_json',
    'personaje_nominador', 'personaje_nominado', 'solo_malvados', 'carnicero', 'notas'], nominations);
  files['ejecuciones.csv'] = csv([...eventColumns, 'jugador_id', 'personaje', 'equipo', 'motivo', 'sobrevivio',
    'nominacion_id', 'notas'], executions);
  files['muertes.csv'] = csv([...eventColumns, 'jugador_id', 'personaje', 'equipo', 'causa', 'origen_id', 'simulada',
    'oculta', 'ejecucion_id', 'impedimentos_json'], deaths);
  files['acciones-diurnas.csv'] = csv([...eventColumns, 'accion', 'jugador_id', 'objetivos_json', 'respuesta',
    'notas', 'datos_json'], abilities);
  files['informacion-mostrada.csv'] = csv([...eventColumns, 'paso_id', 'titulo', 'lineas_json', 'contenido_json', 'destinatario_id'], reveals);
  files['acciones-nocturnas.csv'] = csv([...eventColumns, 'paso_id', 'habilidad', 'actor_id', 'estado',
    'objetivos_json', 'entrada_json', 'cambios_json'], actions);
  files['auditoria.csv'] = csv(['partida_id', 'cambio_id', 'hora', 'tipo', 'accion', 'cambio_revertido_id',
    'detalle', 'cambios_json'], audit);
  if (!game) {
    files['sesiones.csv'] = csv(['sesion_id', 'fecha', 'personas_json', 'lugar'], (session ? [session] : book.sessions).map(s => [s.id, s.date, s.people, s.location]));
    files['personas.csv'] = csv(['persona_id', 'nombre', 'notas'], people.map(p => [p.id, p.name, p.notes]));
  }
  files['LEEME.txt'] = [
    'App on the Clocktower · Exportación privada',
    '',
    'datos.json contiene el registro completo en su estructura original, con los borradores del alcance elegido.',
    'Los CSV son vistas para análisis. Cruza partidas por partida_id, jugadores por partida_id + jugador_id y eventos por evento_id.',
    'Las fechas con hora están en formato ISO. Las duraciones se expresan en milisegundos. Una celda vacía indica un dato sin registrar o no aplicable.',
    'mesa.csv recoge los asientos al inicio, en cada cambio de fase y al cierre. Las partidas anteriores pueden tener menos datos.',
    'En nominaciones.csv, externo indica un recuento omitido. Un total vacío no equivale a cero. Solo se identifican los votos marcados.',
    'El archivo contiene información privada del grimorio, nombres y notas.',
  ].join('\n');
  return files;
}

export function downloadExport(book, gameId, sessionId) {
  const exportedAt = new Date().toISOString();
  const files = buildExport(book, { gameId, sessionId, exportedAt, drafts: localDrafts() });
  const url = URL.createObjectURL(zipFiles(files));
  const link = document.createElement('a');
  link.href = url;
  const label = gameId ? 'partida-' + book.games.find(game => game.id === gameId).number : sessionId ? 'sesion' : 'datos';
  link.download = `clocktower-${label}-${exportedAt.slice(0, 10)}.zip`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
