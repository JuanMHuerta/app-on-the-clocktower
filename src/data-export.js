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

function localDrafts(gameId) {
  const drafts = Object.create(null);
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith('vigilia/')) continue;
    if (gameId && key.split('/')[2] !== gameId) continue;
    drafts[key] = localStorage.getItem(key);
  }
  return drafts;
}

export function buildExport(book, { gameId, exportedAt, drafts = {} }) {
  const game = gameId ? book.games.find(game => game.id === gameId) : null;
  if (gameId && !game) throw new Error('La partida ya no está disponible.');
  const games = game ? [game] : book.games;
  const raw = { version: 1, exportedAt, scope: game ? 'game' : 'all', ...(game ? { game } : { book }), drafts };
  const files = { 'datos.json': JSON.stringify(raw, null, 2) };
  const gamesRows = [], players = [], phases = [], events = [], deaths = [], actions = [], audit = [];
  for (const game of games) {
    const stats = gameStatistics(game);
    const id = game.id;
    gamesRows.push([id, game.sessionId, game.number, game.scriptId, game.script, game.status, game.outcome,
      game.createdAt, stats.startedAt, game.endedAt, stats.duration, game.notes]);
    for (const { seat, initial, left } of stats.roster) {
      players.push([id, seat.id, seat.name, initial?.role, initial?.believed, initial?.team,
        seat.role, seat.believed, seat.team, seat.role ? seat.alive || !!seat.feignsDeath : null,
        seat.feignsDeath, left, seat.notes]);
    }
    for (const row of stats.phases) {
      phases.push([id, row.phase, row.round, row.startedAt, row.endedAt, row.duration,
        row.deaths, row.executions, row.nominations, row.nightActions, row.skipped]);
    }
    for (const [index, event] of game.events.entries()) {
      const columns = [id, event.id, index + 1, event.at, event.phase, event.round];
      events.push([...columns, event.type, event]);
      if (event.type === 'death') deaths.push([...columns, event.player, event.role,
        event.teamAtDeath, event.cause, event.source, !!event.simulated, !!event.hidden]);
      if (event.type === 'nightAction') actions.push([...columns, event.step.id, event.step.kind, event.step.actor,
        event.status, event.input.targets, event.input, event.changes]);
    }
    for (const entry of game.log) {
      audit.push([id, entry.id, entry.at, entry.kind, entry.label, entry.target, entry.details, entry.delta]);
    }
  }
  const eventColumns = ['partida_id', 'evento_id', 'orden', 'hora', 'fase', 'ronda'];
  files['partidas.csv'] = csv(['partida_id', 'sesion_id', 'numero', 'guion_id', 'guion', 'estado', 'equipo_ganador',
    'creada', 'inicio', 'fin', 'duracion_ms', 'notas'], gamesRows);
  files['jugadores.csv'] = csv(['partida_id', 'jugador_id', 'nombre', 'personaje_inicial', 'percibido_inicial',
    'equipo_inicial', 'personaje_final', 'percibido_final', 'equipo_final', 'vivo', 'muerte_aparente', 'se_retiro', 'notas'], players);
  files['fases.csv'] = csv(['partida_id', 'fase', 'ronda', 'inicio', 'fin', 'duracion_ms', 'muertes',
    'ejecuciones', 'nominaciones', 'pasos_registrados', 'pasos_omitidos'], phases);
  files['eventos.csv'] = csv([...eventColumns, 'tipo', 'datos_json'], events);
  files['muertes.csv'] = csv([...eventColumns, 'jugador_id', 'personaje', 'equipo', 'causa', 'origen_id', 'simulada', 'oculta'], deaths);
  files['acciones-nocturnas.csv'] = csv([...eventColumns, 'paso_id', 'habilidad', 'actor_id', 'estado',
    'objetivos_json', 'entrada_json', 'cambios_json'], actions);
  files['auditoria.csv'] = csv(['partida_id', 'cambio_id', 'hora', 'tipo', 'accion', 'cambio_revertido_id',
    'detalle', 'cambios_json'], audit);
  if (!game) {
    files['sesiones.csv'] = csv(['sesion_id', 'fecha', 'personas_json'], book.sessions.map(s => [s.id, s.date, s.people]));
    files['personas.csv'] = csv(['persona_id', 'nombre', 'notas'], book.people.map(p => [p.id, p.name, p.notes]));
  }
  files['LEEME.txt'] = [
    'App on the Clocktower · Exportación privada',
    '',
    'datos.json contiene el registro completo en su estructura original, con los borradores del alcance elegido.',
    'Los CSV son vistas para análisis. Cruza partidas por partida_id, jugadores por partida_id + jugador_id y eventos por evento_id.',
    'Las fechas con hora están en formato ISO. Las duraciones se expresan en milisegundos. Una celda vacía indica un dato sin registrar o no aplicable.',
    'El archivo contiene información privada del grimorio, nombres y notas.',
  ].join('\n');
  return files;
}

export function downloadExport(book, gameId) {
  const exportedAt = new Date().toISOString();
  const files = buildExport(book, { gameId, exportedAt, drafts: localDrafts(gameId) });
  const url = URL.createObjectURL(zipFiles(files));
  const link = document.createElement('a');
  link.href = url;
  link.download = `clocktower-${gameId ? 'partida' : 'datos'}-${exportedAt.slice(0, 10)}.zip`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
