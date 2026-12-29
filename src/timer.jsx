import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { TableCircle } from './table.jsx';
import { usePending } from './pending.js';

export function DayTimer({ game, roles, marker, children }) {
  const [clock, save, , error] = usePending(`vigilia/clock/${game.id}/${game.round}`, {
    remaining: 300000, end: null,
  });
  const [now, tick] = useState(Date.now);
  const left = clock.end ? Math.max(0, clock.end - now) : clock.remaining;
  const running = !!clock.end && left > 0;
  const seconds = Math.ceil(left / 1000);
  useEffect(() => {
    if (!running) return;
    const refresh = () => tick(Date.now());
    const timer = setInterval(refresh, 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [running]);
  function adjust(delta) {
    const time = Date.now();
    const remaining = Math.max(0, (clock.end ? Math.max(0, clock.end - time) : left) + delta * 1000);
    tick(time);
    save({ remaining, end: running && remaining > 0 ? time + remaining : null });
  }
  return <section className="panel flow-table discussion">
    <TableCircle seats={game.seats} roles={roles} marker={marker}>
      <small>{left ? running ? 'En curso' : 'Temporizador' : 'Tiempo'}</small>
      <strong role="timer">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</strong>
      {!left && <span role="status">Tiempo terminado</span>}
    </TableCircle>
    <div className="flow-info">
      <div className="day-clock">
        <button className="button primary" aria-label={running ? 'Pausar temporizador' : 'Iniciar temporizador'} onClick={() => {
          const time = Date.now();
          tick(time);
          save(running ? { remaining: Math.max(0, clock.end - time), end: null } : { end: time + (left || 300000) });
        }}>{running ? <Pause size={21} /> : <Play size={21} />}{running ? 'Pausar' : 'Iniciar'}</button>
        <button className="button" aria-label="Reiniciar temporizador" onClick={() => save({ remaining: 300000, end: null })}>
          <RotateCcw size={19} />Reiniciar
        </button>
      </div>
      <div className="clock-adjust">{[-60, -30, 30, 60].map(delta =>
        <button key={delta} type="button" className="button" disabled={!left && delta < 0} onClick={() => adjust(delta)}>
          {delta > 0 ? '+' : '−'}{Math.abs(delta) === 30 ? '30 s' : '1 min'}
        </button>)}</div>
      {error && <p>{error}</p>}
      {children}
    </div>
  </section>;
}
