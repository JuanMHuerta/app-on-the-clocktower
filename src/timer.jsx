import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { usePending } from './pending.js';
import { Button, Field, Modal } from './ui.jsx';

let audio;
export function enableSound() {
  if (!window.AudioContext) return;
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
}

function chime() {
  if (audio?.state !== 'running') return;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  const now = audio.currentTime;
  tone.frequency.value = 880;
  volume.gain.setValueAtTime(0, now);
  volume.gain.linearRampToValueAtTime(.23, now + .015);
  volume.gain.exponentialRampToValueAtTime(.0001, now + .85);
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(now + .9);
}

export function useDayChime(deadline) {
  useEffect(() => {
    const delay = deadline - Date.now();
    if (!(delay > 0)) return;
    const timer = setTimeout(() => {
      if (Date.now() - deadline < 2000) chime();
    }, delay);
    return () => clearTimeout(timer);
  }, [deadline]);
}

const defaultTime = 300000;

export function startClock(game) {
  game.clocks ??= {};
  game.clocks[game.round] = { remaining: defaultTime, end: Date.now() + defaultTime };
}

export function clockText(ms) {
  const seconds = Math.abs(Math.ceil(ms / 1000));
  const pad = n => String(n).padStart(2, '0');
  return (ms <= -1000 ? '−' : '') + pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
}

export function stopClock(game) {
  const clock = game.clocks?.[game.round];
  if (clock?.end) {
    clock.remaining = clock.end - Date.now();
    clock.end = null;
    clock.stopped = true;
  }
}

// Clock ticks only update the digits, leaving the table and its controls mounted.
function Countdown({ clock, onEdit, voting }) {
  const [now, tick] = useState(Date.now);
  const left = clock.end ? clock.end - now : clock.remaining;
  const [minutes, seconds] = clockText(left).split(':');
  const running = !!clock.end;
  useEffect(() => {
    if (!running) return;
    const refresh = () => tick(Date.now());
    refresh();
    const timer = setInterval(refresh, 200);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [clock.end, running]);
  return <>
      <small>{left < 0 && running ? 'Tiempo extra' : running ? 'En curso' :
        voting ? 'Nominaciones' : clock.stopped ? 'Fin de charla' : 'Conversación'}</small>
      <button className="timer-value" aria-label="Cambiar duración" onClick={onEdit}>
        <strong className={left < 0 ? 'clock-display overtime' : 'clock-display'} role="timer">
          <span className="clock-minutes">{minutes}</span><span className="clock-colon">:</span><span className="clock-seconds">{seconds}</span>
        </strong>
      </button>
  </>;
}

export function DayClock({ game, change, voting }) {
  const [legacy] = usePending(`vigilia/clock/${game.id}/${game.round}`, { remaining: defaultTime, end: null });
  const clock = game.clocks?.[game.round] ?? legacy;
  const [minutes, setMinutes] = useState(null);
  const running = !!clock.end;
  function save(label, remaining, run, stopped = false) {
    const time = Date.now();
    return change(label, state => {
      state.clocks ??= {};
      state.clocks[game.round] = { remaining, end: run ? time + remaining : null, stopped };
    }, { clock: true });
  }
  const remaining = () => running ? clock.end - Date.now() : clock.remaining;
  function adjust(delta) {
    change('Ajustó el temporizador', state => {
      state.clocks ??= {};
      const current = state.clocks[game.round] ?? clock;
      const added = delta * 1000;
      state.clocks[game.round] = {
        ...current, remaining: current.remaining + added, end: current.end ? current.end + added : null,
      };
    }, { clock: true });
  }
  return <>
      <Countdown clock={clock} onEdit={() => setMinutes(5)} voting={voting} />
      <div className="clock-tools">
        <button className="icon-button" aria-label="Reiniciar temporizador" onClick={() => save('Reinició el temporizador', defaultTime, false)}><RotateCcw size={18}/></button>
        <button className="icon-button primary" aria-label={running ? 'Pausar temporizador' : 'Iniciar temporizador'} onClick={() => {
          enableSound();
          save(running ? 'Pausó el temporizador' : 'Inició el temporizador', remaining(), !running);
        }}>{running ? <Pause size={21}/> : <Play size={21}/>}</button>
        <button className="icon-button" aria-label="Terminar conversación" onClick={() => save('Terminó la conversación', remaining(), false, true)}><Square size={17}/></button>
      </div>
      <div className="clock-adjust">{[-30, 30].map(delta =>
        <button key={delta} type="button" className="button" onClick={() => adjust(delta)}>
          {delta > 0 ? '+' : '−'}30 s
        </button>)}</div>
    {minutes !== null && createPortal(<Modal title="Duración de la conversación" onClose={() => setMinutes(null)}>
      <Field label="Minutos"><input type="number" min=".5" step=".5" max="120" value={minutes} onChange={e => setMinutes(e.target.value)} /></Field>
      <Button variant="primary" disabled={!(minutes >= .5 && minutes <= 120)} onClick={async () => {
        if (await save('Definió el temporizador', Math.round(minutes * 60000), running)) setMinutes(null);
      }}>Aplicar</Button>
    </Modal>, document.body)}
  </>;
}
