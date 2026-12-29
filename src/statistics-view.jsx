import { Clock3, Gavel, Moon, Skull, Vote } from 'lucide-react';
import { roleName, TEAMS } from './content.js';
import { phaseLabel } from './model.js';
import { gameStatistics } from './statistics.js';
import './statistics.css';

function duration(ms) {
  if (ms == null) return 'Sin registrar';
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours && `${hours} h`, minutes && `${minutes} min`, `${seconds % 60} s`].filter(Boolean).join(' ');
}

export function StatisticsView({ game, describe }) {
  const stats = gameStatistics(game);
  const longest = Math.max(1, ...stats.phases.map(row => row.duration ?? 0));
  const highlights = [
    [Clock3, 'Tiempo de juego', duration(stats.duration)],
    [Moon, 'Noches / días', `${stats.nights} / ${stats.days}`],
    [Vote, 'Nominaciones', stats.nominations],
    [Gavel, 'Ejecuciones', stats.executions],
    [Skull, 'Muertes', stats.deaths],
  ];
  return <div className="game-statistics">
    <section className="panel content-panel">
      <h2>Estadísticas de la partida</h2>
      {stats.phases.length ? <dl className="statistics-highlights">{highlights.map(([Icon, label, value]) =>
        <div key={label}><dt><Icon size={17} />{label}</dt><dd>{value}</dd></div>)}</dl> :
        <p>No hay fases de juego registradas.</p>}
    </section>
    {!!stats.phases.length && <section className="panel content-panel">
      <h2>Fases de juego</h2>
      <ol className="statistics-phases">{stats.phases.map(row =>
        <li key={phaseLabel(row)}>
          <div className="statistics-phase-title"><strong>{phaseLabel(row)}</strong><span>{duration(row.duration)}</span></div>
          {row.duration != null && <div className={`statistics-track ${row.phase}`} aria-hidden="true">
            <span style={{ width: `${100 * row.duration / longest}%` }} />
          </div>}
          <small>{row.phase === 'night'
            ? `Pasos registrados: ${row.nightActions} · Omitidos: ${row.skipped} · Muertes: ${row.deaths}`
            : `Nominaciones: ${row.nominations} · Ejecuciones: ${row.executions} · Muertes: ${row.deaths}`}</small>
        </li>)}</ol>
    </section>}
    {!!stats.roster.length && <section className="panel content-panel">
      <h2>Jugadores</h2>
      <ul className="statistics-roster">{stats.roster.map(({ seat, left, initial }) =>
        <li key={seat.id}>
          <strong>{seat.name}</strong>
          <div>
            {initial && (initial.role !== seat.role || initial.team !== seat.team) &&
              <span>{roleName(initial.role)}{initial.team ? ` · ${TEAMS[initial.team]}` : ''} → </span>}
            <span>{roleName(seat.role)}{seat.team ? ` · ${TEAMS[seat.team]}` : ''}</span>
            {!left && seat.role && <small>{seat.feignsDeath ? 'Muerte aparente' : seat.alive ? 'Vivo' : 'Muerto'}</small>}
            {left && <small>Se retiró</small>}
          </div>
        </li>)}</ul>
    </section>}
    {!!stats.milestones.length && <section className="panel content-panel">
      <h2>Muertes, ejecuciones y resurrecciones</h2>
      <ol className="statistics-milestones">{stats.milestones.map(entry =>
        <li key={entry.id}><small>{phaseLabel(entry)}</small><span>{describe(entry)}</span></li>)}</ol>
    </section>}
  </div>;
}
