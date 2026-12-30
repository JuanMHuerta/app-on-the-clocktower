import { clearGameDrafts } from './pending.js';
import { newId } from './id.js';
import { Component, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ArrowDownToLine, ArrowLeft, BookOpen, Check, CircleHelp, EyeOff, History, Users, Menu, House, LockKeyhole, Moon, Sun, Undo2, X } from 'lucide-react';
import { InstallDialog, OfflineButton, useOffline } from './offline.jsx';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import { ScriptLibrary } from './script-library.jsx';
import { gameCharacters, getScript } from './scripts.js';
import { Guide, Help } from './guide.jsx';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import { TEAMS } from './content.js';
import { Rotation } from './table.jsx';
import { DayView } from './day-view.jsx';
import { Grimoire, PublicTable, RevealComposer } from './grimoire.jsx';
import { HistoryView } from './history.jsx';
import { ExportDialog } from './export-dialog.jsx';
import { Home, RosterDialog } from './home.jsx';
import { changeGame, closeGame, createGame, gameLabel, lastUndoable, nameOf, newSeat, publicTable, undo } from './model.js';
import { publicDayOf } from './model.js';
import { NightView } from './night-view.jsx';
import { advance, apparentWin, event, nightSteps, scenes, voteStanding } from './rules.js';
import { SetupView } from './setup-view.jsx';
import { readBook, storageMessage, writeBook } from './storage.js';
import { Brand, Button, Field, Gate, HidePrivate, Modal, SaveError, Warnings } from './ui.jsx';
import { Reveal } from './reveal.jsx';
import { reconcileSetup } from './setup.js';
import './style.css';
import './table.css';
import './library.css';

function App() {
  const [book, setBook] = useState(null);
  const lastBook = useRef(null);
  const writes = useRef(Promise.resolve());
  const pendingWrites = useRef(0);
  const privacyEpoch = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [screen, setScreen] = useState('home');
  const [tab, setTab] = useState('phase');
  const [opened, setOpened] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [payload, setPayload] = useState(null);
  const offline = useOffline();
  const openInstall = () => setDialog({ kind: 'install' });
  const [showWin, setShowWin] = useState(false);
  const active = book?.games.find(game => ['setup', 'active'].includes(game.status));
  const game = screen === 'public' ? active : book?.games.find(game => game.id === opened) ?? active;
  const selectedSession = book?.sessions.some(session => session.id === sessionId) ? sessionId : book?.sessions.at(-1)?.id;

  async function load(initial = false) {
    try {
      await writes.current;
      const next = await readBook();
      for (const item of next.games) {
        if (item.status === 'setup') reconcileSetup(item);
      }
      lastBook.current = next;
      setBook(next);
      setError('');
      if (initial && next.games.some(game => ['setup', 'active'].includes(game.status))) setScreen('public');
    } catch (cause) {
      setError(`No se pudo abrir el registro local. ${storageMessage(cause)}`);
    }
  }

  useEffect(() => {
    load(true);
  }, []);

  useEffect(() => {
    function mask() {
      privacyEpoch.current++;
      if (screen !== 'private' && screen !== 'reveal' && !dialog) return;
      flushSync(() => {
        setDialog(null);
        setPayload(null);
        setFeedback('');
        setError('');
        setShowWin(false);
        setScreen(active ? 'public' : 'home');
      });
    }
    const onVisibility = () => { if (document.hidden) mask(); };
    const onPageShow = e => { if (e.persisted) mask(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', mask);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', mask);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [screen, active, dialog]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen, tab, game?.phase, game?.setup.stage, game?.status]);

  useEffect(() => {
    setFeedback('');
  }, [tab]);

  useEffect(() => {
    if (error) window.scrollTo(0, 0);
  }, [error]);

  function save(edit) {
    const epoch = privacyEpoch.current;
    pendingWrites.current++;
    setBusy(true);
    setError('');
    const task = writes.current.then(async () => {
      try {
        if (!lastBook.current) throw new Error('El registro local todavía no está disponible.');
        const value = await writeBook(lastBook.current, edit);
        lastBook.current = value.book;
        setBook(value.book);
        return { ok: true, result: value.result };
      } catch (cause) {
        setError(epoch === privacyEpoch.current ? storageMessage(cause) :
          'No se guardó el último cambio. Revisa el registro antes de continuar.');
        return { ok: false };
      } finally {
        pendingWrites.current--;
        if (!pendingWrites.current) setBusy(false);
      }
    });
    writes.current = task;
    return task;
  }

  async function change(label, edit, details) {
    const epoch = privacyEpoch.current;
    const saved = await save(draft => {
      let result;
      changeGame(draft, game.id, label, state => { result = edit(state); }, details);
      return result;
    });
    if (game.status !== 'setup' && saved.ok && epoch === privacyEpoch.current) {
      const consequences = Array.isArray(saved.result) ? saved.result.join(' ') : '';
      if (screen === 'private') setFeedback(game.phase === 'night' && tab === 'phase' ? consequences :
        consequences ? `${label}. ${consequences}` : label);
    }
    return saved.ok;
  }

  function closeDialog() { setDialog(null); }
  function navigate(where) {
    privacyEpoch.current++;
    setFeedback('');
    setError('');
    setDialog(null);
    setPayload(null);
    setShowWin(false);
    setScreen(where);
  }
  function openPublic() {
    setOpened(active.id);
    setTab('phase');
    navigate('public');
  }
  function requestPrivate(id = game?.id, nextTab = 'phase') {
    setDialog({ kind: 'gate', id, tab: nextTab });
  }
  function enter() {
    setOpened(dialog.id);
    setTab(dialog.tab);
    navigate('private');
  }

  async function saveRoster(fields, start) {
    const epoch = privacyEpoch.current;
    const id = fields.sessionId ?? newId();
    const saved = await save(draft => {
      draft.people = fields.people;
      const previous = draft.sessions.find(entry => entry.id === id);
      const data = { id, date: fields.date, people: start && previous
        ? [...new Set([...previous.people, ...fields.selected])] : fields.selected };
      if (previous) Object.assign(previous, data);
      else draft.sessions.push(data);
      return start ? createGame(draft, id, fields.scriptId, fields.selected) : null;
    });
    if (saved.ok && epoch === privacyEpoch.current) {
      setSessionId(id);
      if (saved.result) {
        setOpened(saved.result);
        setTab('phase');
        navigate('private');
      } else closeDialog();
    }
  }

  async function show(payload, stepId = null, onChoose = null) {
    const epoch = privacyEpoch.current;
    if (await change('Mostró información', draft => { event(draft, 'reveal', { payload, stepId }); }) &&
      epoch === privacyEpoch.current && !document.hidden) {
      setDialog(null);
      setFeedback('');
      setPayload({ ...payload, onChoose });
      setScreen('reveal');
    }
  }

  function openPhase() {
    setOpened(active.id);
    setTab('phase');
    navigate('private');
  }

  async function shiftPhase() {
    if (game.phase === 'day' && apparentWin(game, true)) {
      openPhase();
      setShowWin(true);
      return;
    }
    const fromNight = game.phase === 'night';
    const epoch = privacyEpoch.current;
    if (await change(fromNight ? 'Abrió el día' : 'Abrió la noche', advance) && epoch === privacyEpoch.current) {
      closeDialog();
      if (fromNight) navigate('public');
      else openPhase();
    }
  }

  async function close(status, team) {
    const epoch = privacyEpoch.current;
    const ok = await change(status === 'completed' ? 'Terminó la partida' : 'Abandonó la partida', draft => closeGame(draft, status, team, dialog.reason));
    if (ok) clearGameDrafts(game.id);
    if (ok && epoch === privacyEpoch.current) {
      closeDialog();
      setTab('history');
      setFeedback('');
      setShowWin(false);
    }
  }

  if (screen === 'reveal' && payload) return <Rotation.Provider value={game?.rotation ?? 0}><Reveal payload={payload} onReturn={selected => {
    const saved = selected ? payload.onChoose?.(selected) : true;
    navigate('private');
    if (saved === false) setError('No se pudo guardar la elección. Selecciónala de nuevo en el círculo.');
  }}
    onClose={() => navigate(active ? 'public' : 'home')} /></Rotation.Provider>;

  const privateScreen = screen === 'private' && !!game;
  const publicScreen = screen === 'public' && !!active;
  const publicDay = publicScreen && active.status === 'active' && active.phase === 'day';
  const hint = privateScreen && (apparentWin(game, showWin));
  const nextUndo = privateScreen && lastUndoable(game);

  const navigation = [
    ['home', House, 'Inicio'], ['scripts', BookOpen, 'Guiones'], ['sessions', Users, 'Sesiones'], ['records', History, 'Historial'],
  ].map(([key, Icon, title]) => <button type="button" key={key}
    aria-current={screen === key ? 'page' : undefined} onClick={() => navigate(key)}><Icon size={18} />{title}</button>);

  const hidePrivate = privateScreen ? () => navigate(active ? 'public' : 'records') : null;
  return <Rotation.Provider value={game?.rotation ?? 0}><SaveError.Provider value={error}><HidePrivate.Provider value={hidePrivate}><div className={`app-shell ${privateScreen ? 'is-private' : ''} ${screen === 'home' ? 'is-home' : ''}`} aria-busy={busy}>
    {!privateScreen && <header className="topbar">
      <div className="topbar-inner">
        <button className="brand-button" aria-label="Inicio de App on the Clocktower" onClick={() => navigate('home')}><Brand /></button>
        <nav className="main-nav" aria-label="Navegación">
          {navigation}
        </nav>
        <div className="header-state">
          <OfflineButton status={offline} onClick={openInstall} />
          <button className="nav-icon help-link" aria-label="Guía del narrador" onClick={() => setDialog({ kind: 'help' })}><CircleHelp size={21} /></button>
          {!publicScreen && screen !== 'home' && <button className="nav-icon menu-link" aria-label="Inicio" onClick={() => navigate('home')}><House size={19} /></button>}
          <button className="nav-icon menu-link" aria-label="Menú" onClick={() => setDialog({ kind: 'menu' })}><Menu size={23} /></button>
        </div>
      </div>
    </header>}
    <main className="shell-content">
      {error && <div className="notice warning" role="alert"><CircleHelp size={19} /><div className="grow">{error}</div>
        <Button onClick={() => load(!book)}>Recargar datos</Button>
      </div>}
      {!book && !error && <div className="panel empty"><p>Abriendo el registro local…</p></div>}
      {!!book && screen === 'scripts' && <ScriptLibrary book={book} save={save} busy={busy} navigate={navigate}
        onGuide={script => setDialog({ kind: 'guide', script })} />}
      {!!book && !privateScreen && !publicScreen && screen !== 'scripts' && <Home
        book={book} active={active} selectedSession={selectedSession} openInstall={openInstall} offline={offline} navigate={navigate} onGuide={() => setDialog({ kind: 'guide' })}
        onRoster={id => setDialog({ kind: 'roster', id })} onOpen={openPublic}
        onNew={id => setDialog({ kind: 'roster', id, start: true })}
        onHistory={id => requestPrivate(id, 'history')} onExport={sessionId => setDialog({ kind: 'export', sessionId })} screen={screen}
      />}
      {publicDay && <DayView key={`public/${active.id}/${active.round}`} game={publicDayOf(active)} change={change} onPrivate={openPhase}
        onUndoNomination={lastUndoable(active)?.label === 'Registró nominación' ? async () => {
          await save(draft => undo(draft.games.find(g => g.id === active.id)));
        } : null} advance={() => setDialog({ kind: 'advance' })} />}
      {publicScreen && !publicDay && <PublicTable table={publicTable(active)} setup={active.status === 'setup'}
        onPrivate={() => requestPrivate(active.id, opened === active.id ? tab : 'phase')} />}
      {privateScreen && <>
        <div className="private-bar">
          <button className="nav-icon" aria-label="Inicio" onClick={() => navigate('home')}><House size={20} /></button>
          <div className="private-heading"><LockKeyhole size={16} /><span>Privado</span><span>· {gameLabel(game)}</span></div>
          <div className="actions">
            <Button icon={BookOpen} aria-label="Personajes" onClick={() => setDialog({ kind: 'guide' })}><span>Personajes</span></Button>
            {nextUndo && <Button icon={Undo2} aria-label="Deshacer" onClick={() => setDialog({ kind: 'undo' })}><span>Deshacer</span></Button>}
            <Button icon={EyeOff} variant="hide" aria-label="Ocultar grimorio" onClick={hidePrivate}>Ocultar<span>grimorio</span></Button>
          </div>
        </div>
        {feedback && <div className="notice success" role="status"><Check size={17} /><span className="grow">{feedback}</span>
          <button className="icon-button" aria-label="Cerrar aviso" onClick={() => setFeedback('')}><X size={16} /></button></div>}
        {hint && <div className="notice warning win" role="status"><div className="grow"><strong>Posible victoria del {TEAMS[hint.team].toLowerCase()}</strong><div>{hint.reason}.</div></div>
          <div className="actions"><Button onClick={async () => {
            if (await change('Decidió continuar', draft => { draft.dismissedWin = hint.key; })) setShowWin(false);
          }}>Continuar</Button>
            <Button variant="primary" onClick={() => setDialog({ kind: 'end', team: hint.team, reason: hint.reason })}>Confirmar victoria</Button></div></div>}
        {game.status === 'setup' ? <SetupView key={game.id} game={game} book={book}
          change={change}
          onAddSeat={async person => {
            const result = await save(draft => {
              if (!draft.people.some(p => p.id === person.id)) draft.people.push(person);
              const session = draft.sessions.find(entry => entry.id === game.sessionId);
              if (!session.people.includes(person.id)) session.people.push(person.id);
              changeGame(draft, game.id, 'Agregó un asiento', state => {
                if (!state.seats.some(seat => seat.id === person.id)) state.seats.push(newSeat(person));
                reconcileSetup(state);
              });
            });
            return result.ok;
          }} onStart={() => setTab('phase')} onAbandon={() => setDialog({ kind: 'abandon' })} /> :
          <>
            <nav className="private-nav" aria-label="Grimorio">
              {game.status === 'active' && <button aria-current={tab === 'phase' ? 'page' : undefined} aria-label={game.phase === 'night' ? 'Asistente nocturno' : 'Acciones del día'} onClick={() => setTab('phase')}>
                {game.phase === 'night' ? <Moon size={17} /> : <Sun size={17} />}<span>{game.phase === 'night' ? 'Asistente nocturno' : 'Acciones del día'}</span><span className="short">{game.phase === 'night' ? 'Noche' : 'Día'}</span>
              </button>}
              <button aria-current={tab === 'grimoire' ? 'page' : undefined} onClick={() => setTab('grimoire')}><BookOpen size={17} /> Grimorio</button>
              <button aria-current={tab === 'history' ? 'page' : undefined} onClick={() => setTab('history')}><History size={17} /> Historial</button>
            </nav>
            {tab === 'grimoire' ? <Grimoire key={game.id} game={game} change={change} reveal={show} onReveal={() => setDialog({ kind: 'composer' })} /> :
              tab === 'history' || game.status !== 'active' ? <HistoryView key={`${game.id}/${game.status}`} game={game} change={change}
                onNext={!active ? () => setDialog({ kind: 'roster', id: game.sessionId, start: true, repeat: true }) : null}
                onExport={() => setDialog({ kind: 'export', gameId: game.id })} /> :
                game.phase === 'night' ? <NightView key={`${game.id}/${game.round}`} game={game} change={change} reveal={show} advance={() => setDialog({ kind: 'advance' })} /> :
                  <DayView key={`${game.id}/${game.round}`} game={game} change={change} reveal={show} advance={() => {
                    if (apparentWin(game, true)) setShowWin(true);
                    else setDialog({ kind: 'advance' });
                  }} />}
            {game.status === 'active' && <div className="game-footer actions"><Button onClick={() => setDialog({ kind: 'abandon' })}>Abandonar</Button>
              <Button onClick={() => setDialog({ kind: 'end', team: '' })}>Terminar partida</Button></div>}
          </>}
      </>}
    </main>
    {dialog?.kind === 'help' && <Help onClose={closeDialog} />}
    {dialog?.kind === 'guide' && <Guide onClose={closeDialog} script={dialog.script ?? (privateScreen ? { id: game.scriptId ?? 'tb', name: game.script, roles: gameCharacters(game) } : getScript(book))} />}
    {dialog?.kind === 'install' && <InstallDialog status={offline} busy={busy} active={active} close={closeDialog} />}
    {dialog?.kind === 'export' && <ExportDialog gameId={dialog.gameId} sessionId={dialog.sessionId} onClose={closeDialog} />}
    {dialog?.kind === 'menu' && <Modal title="App on the Clocktower" onClose={closeDialog}>
      <nav className="menu-nav" aria-label="Navegación">{navigation}
        <button onClick={() => setDialog({ kind: 'guide' })}><BookOpen size={18} />Personajes</button>
        <button onClick={openInstall}><ArrowDownToLine size={18} />Instalación y uso sin conexión</button>
        <button onClick={() => setDialog({ kind: 'help' })}><CircleHelp size={18} />Guía del narrador</button>
      </nav>
    </Modal>}
    {dialog?.kind === 'gate' && <Gate onClose={closeDialog} onOpen={enter} />}
    {dialog?.kind === 'roster' && <RosterDialog book={book} sessionId={dialog.id} busy={busy} onClose={closeDialog} start={dialog.start} repeat={dialog.repeat} save={saveRoster} />}
    {dialog?.kind === 'composer' && privateScreen && <RevealComposer game={game} onClose={closeDialog} show={show} />}
    {dialog?.kind === 'undo' && privateScreen && <Modal title="Deshacer la última acción" onClose={closeDialog}>
      <p>{nextUndo?.label}. Se revertirán también sus consecuencias en el estado de la partida.</p>
      <div className="actions"><Button onClick={closeDialog}>Cancelar</Button>
        <Button variant="primary" icon={Undo2} disabled={!nextUndo || busy} onClick={async () => {
          const saved = await save(draft => undo(draft.games.find(g => g.id === game.id)));
          if (saved.ok) { closeDialog(); setFeedback(`Deshecho · ${nextUndo.label}`); }
        }}>Deshacer acción</Button></div>
    </Modal>}
    {dialog?.kind === 'advance' && (privateScreen || publicDay) && <AdvanceDialog game={game} close={closeDialog} advance={shiftPhase} busy={busy} />}
    {['end', 'abandon'].includes(dialog?.kind) && privateScreen && <Modal
      title={dialog.kind === 'end' ? 'Terminar partida' : 'Abandonar partida'} onClose={closeDialog}>
      <p>La partida quedará disponible en el historial.</p>
      {dialog.kind === 'end' && <Field label="Equipo ganador"><select value={dialog.team} onChange={e => setDialog({ ...dialog, team: e.target.value, reason: '' })}>
        <option value="">Sin registrar</option><option value="good">Bien</option><option value="evil">Mal</option>
      </select></Field>}
      <Field label="Motivo del cierre (opcional)"><input value={dialog.reason ?? ''} maxLength={300}
        onChange={e => setDialog({ ...dialog, reason: e.target.value })} /></Field>
      <div className="actions"><Button onClick={closeDialog}>Cancelar</Button>
        <Button variant="primary" disabled={busy} onClick={() => close(dialog.kind === 'end' ? 'completed' : 'abandoned', dialog.team || null)}>Confirmar cierre</Button></div>
    </Modal>}
  </div></HidePrivate.Provider></SaveError.Provider></Rotation.Provider>;
}

function AdvanceDialog({ game, close, advance, busy }) {
  const night = game.phase === 'night';
  const pending = night ? nightSteps(game).filter(step => !game.nightActions[step.id]).length : 0;
  const deaths = night ? [...new Set(scenes(game).filter(entry => entry.type === 'death' && !entry.hidden &&
    game.seats.some(seat => seat.id === entry.player && !seat.alive)).map(entry => entry.player))] : [];
  const revived = night ? game.seats.filter(p => p.alive && scenes(game).some(e => e.type === 'revival' && e.player === p.id)) : [];
  const standing = !night && voteStanding(game);
  const warnings = [
    pending > 0 && `Quedan ${pending} pasos pendientes. Se conservarán como acciones sin registrar.`,
    standing?.nominee && !scenes(game).some(e => e.type === 'execution') && 'Hay una persona en el bloque y la ejecución sigue sin registrar.',
    standing?.incomplete && !scenes(game).some(e => e.type === 'execution') && 'Hay nominaciones con total de votos pendiente.',
  ].filter(Boolean);
  return <Modal title={night ? 'Abrir el día' : 'Abrir la noche'} onClose={close}>
    <Warnings items={warnings} />
    {night && <p>{deaths.length ? `Muertes para anunciar · ${deaths.map(id => nameOf(game, id)).join(', ')}` : 'La noche no tiene muertes registradas para anunciar.'}</p>}
    {!!revived.length && <p>Vuelven a la vida · {revived.map(p => p.name).join(', ')}</p>}
    {!night && <p>Se abrirá la vista privada de la noche. Comprueba que solo tú veas la pantalla.</p>}
    <div className="actions"><Button icon={ArrowLeft} onClick={close}>Volver</Button>
      <Button variant="primary" disabled={busy} onClick={advance}>{night ? 'Mostrar mesa pública' : 'Empezar la noche'}</Button></div>
  </Modal>;
}

// A render failure should remove any private view and leave a way back to
// the last committed game. Never render stack traces or game data here.
class Recovery extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="shell-content">
      <section className="panel empty" role="alert">
        <Brand />
        <h1>No se pudo mostrar esta pantalla</h1>
        <p>Vuelve a abrir el registro local para continuar desde el último cambio guardado.</p>
        <Button onClick={() => window.location.reload()} variant="primary">Volver a abrir</Button>
      </section>
    </main>;
  }
}

createRoot(document.getElementById('root')).render(<Recovery><App /></Recovery>);
