import { clearGameDrafts } from './pending.js';
import { newId } from './id.js';
import { Component, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ArrowDownToLine, ArrowLeft, BookOpen, Check, CircleHelp, Eye, EyeOff, Footprints, History, Users, Menu, House, LockKeyhole, Moon, Sun, Undo2, X } from 'lucide-react';
import { InstallDialog, OfflineButton, useOffline } from './offline.jsx';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import { ScriptLibrary } from './script-library.jsx';
import { BagLibrary } from './bag-library.jsx';
import { gameCharacters, getScript, isTraveller, travellersFor } from './scripts.js';
import { Guide, Help } from './guide.jsx';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import { TEAMS } from './content.js';
import { PrivateGame } from './table.jsx';
import { DayView } from './day-view.jsx';
import { Grimoire, PublicTable, RevealComposer } from './grimoire.jsx';
import { HistoryView } from './history.jsx';
import { ExportDialog } from './export-dialog.jsx';
import { Home, RosterDialog, SessionRecap, today } from './home.jsx';
import { changeGame, restartGame, closeGame, createGame, gameLabel, lastUndoable, newSeat, phaseLabel, publicTable, undo } from './model.js';
import { publicDayOf } from './model.js';
import { enableSound, startClock, stopClock, useDayChime } from './timer.jsx';
import { NightView } from './night-view.jsx';
import { advance, apparentWin, event, scenes, voteStanding } from './rules.js';
import { SetupView } from './setup-view.jsx';
import { readBook, storageMessage, writeBook } from './storage.js';
import { Brand, Button, Field, Gate, HidePrivate, Modal, SaveError, Warnings } from './ui.jsx';
import { Reveal } from './reveal.jsx';
import { TravellerPanel } from './traveller-view.jsx';
import { reconcileSetup } from './setup.js';
import './style.css';
import './table.css';
import './library.css';
import './play.css';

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
  const [bagScriptId, setBagScriptId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [payload, setPayload] = useState(null);
  const offline = useOffline();
  const openInstall = () => setDialog({ kind: 'install' });
  const [duskReview, setDuskReview] = useState(false);
  const [reviewedWin, setReviewedWin] = useState(null);
  const active = book?.games.find(game => ['setup', 'active'].includes(game.status));
  useDayChime(active?.status === 'active' && active.phase === 'day' ? active.clocks?.[active.round]?.end : null);
  const game = screen === 'public' ? active : book?.games.find(game => game.id === opened) ?? active;
  const selectedSession = book?.sessions.some(session => session.id === sessionId) ? sessionId : book?.sessions.findLast(session => session.date === today())?.id;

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
      if (screen !== 'private' && screen !== 'reveal' && !dialog && !reviewedWin) return;
      flushSync(() => {
        setDialog(null);
        setPayload(null);
        setFeedback('');
        setError('');
        setReviewedWin(null);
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
  }, [screen, active, dialog, reviewedWin]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen, tab, game?.phase, game?.setup.stage, game?.status]);

  useEffect(() => {
    setFeedback('');
  }, [tab]);

  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(''), 4500);
    return () => clearTimeout(timeout);
  }, [feedback]);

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
        setError(epoch === privacyEpoch.current && screen !== 'public' ? storageMessage(cause) :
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
    if (!details?.clock && game.status !== 'setup' && saved.ok && epoch === privacyEpoch.current) {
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
    setReviewedWin(null);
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
      const data = { id, date: fields.date, location: fields.location, recordNominationVotes: fields.recordNominationVotes, people: start && previous
        ? [...new Set([...previous.people, ...fields.selected])] : fields.selected };
      if (previous) Object.assign(previous, data);
      else draft.sessions.push(data);
      return start ? createGame(draft, id, fields.scriptId, fields.selected, fields.storyteller) : null;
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

  async function restart(reuse) {
    const epoch = privacyEpoch.current;
    const result = await save(draft => restartGame(draft, game.id, reuse));
    if (!result.ok) return;
    clearGameDrafts(game.id);
    if (epoch === privacyEpoch.current) openPhase();
  }

  async function show(payload, stepId = null, onChoose = null, recipientId = null) {
    const epoch = privacyEpoch.current;
    if (await change('Mostró información', draft => { event(draft, 'reveal', { payload, stepId, ...(recipientId && { recipientId }) }); }) &&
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

  async function shiftPhase(noExecution) {
    const fromNight = game.phase === 'night';
    if (apparentWin(game, !fromNight)) {
      closeDialog();
      setDuskReview(!fromNight);
      return;
    }
    const epoch = privacyEpoch.current;
    if (fromNight) enableSound();
    if (await change(fromNight ? 'Abrió el día' : 'Abrió la noche', state => {
      if (state.phase !== game.phase || state.round !== game.round) return;
      if (!fromNight) stopClock(state);
      if (!fromNight && noExecution) event(state, 'noExecution', {});
      advance(state);
      if (fromNight) startClock(state);
    }) && epoch === privacyEpoch.current) {
      setDuskReview(false);
      closeDialog();
      if (fromNight) navigate('public');
      else openPhase();
    }
  }

  async function close(status, team) {
    const epoch = privacyEpoch.current;
    const ok = await change(status === 'completed' ? 'Terminó la partida' : 'Abandonó la partida', draft => {
      if (draft.phase === 'day') stopClock(draft);
      closeGame(draft, status, team, dialog.reason);
    });
    if (ok) clearGameDrafts(game.id);
    if (ok && epoch === privacyEpoch.current) {
      closeDialog();
      setTab('history');
      setFeedback('');
      setDuskReview(false);
    }
  }

  if (screen === 'reveal' && payload) return <Reveal payload={payload} onReturn={selected => {
    const saved = selected ? payload.onChoose?.(selected) : true;
    navigate('private');
    if (saved === false) setError('No se pudo guardar la elección. Selecciónala de nuevo en el círculo.');
  }}
    onClose={() => navigate(active ? 'public' : 'home')} />;

  const privateScreen = screen === 'private' && !!game;
  const publicScreen = screen === 'public' && !!active;
  const publicDay = publicScreen && active.status === 'active' && active.phase === 'day';
  const privateDay = privateScreen && game.status === 'active' && game.phase === 'day';
  const manageTravellers = privateScreen && game.status === 'active' && (travellersFor(game).length > 0 || game.seats.some(isTraveller));
  const hint = (privateScreen || publicScreen) && apparentWin(game, duskReview);
  const canReviewWin = privateScreen || reviewedWin === hint?.key;
  const nextUndo = privateScreen && lastUndoable(game);
  const nominationSettings = {
    busy,
    recordNominationVotes: book?.sessions.find(session => session.id === game?.sessionId)?.recordNominationVotes !== false,
    onRecordingChange: recordNominationVotes => save(draft => {
      const session = draft.sessions.find(session => session.id === game.sessionId);
      if (!session) throw new Error('La sesión ya no está disponible.');
      session.recordNominationVotes = recordNominationVotes;
    }),
  };

  async function resolveVictory(confirm) {
    const epoch = privacyEpoch.current;
    const saved = await change(confirm ? 'Terminó la partida' : 'Decidió continuar', draft => {
      if (apparentWin(draft, duskReview)?.key !== hint.key) throw new Error('La condición de victoria cambió.');
      if (confirm) {
        stopClock(draft);
        closeGame(draft, 'completed', hint.team, hint.reason);
      } else {
        draft.dismissedWin = hint.key;
      }
    });
    if (saved && confirm) clearGameDrafts(game.id);
    if (!saved || epoch !== privacyEpoch.current) return;
    closeDialog();
    setReviewedWin(null);
    setDuskReview(false);
    if (confirm) {
      if (privateScreen) {
        setTab('history');
        setFeedback('');
      } else {
        navigate('records');
      }
    }
  }

  const navigation = [
    ['home', House, 'Inicio'], ['scripts', BookOpen, 'Guiones'], ['sessions', Users, 'Sesiones'], ['records', History, 'Historial'],
  ].map(([key, Icon, title]) => <button type="button" key={key}
    aria-current={screen === key ? 'page' : undefined} onClick={() => navigate(key)}><Icon size={18} />{title}</button>);

  const hidePrivate = privateScreen ? () => navigate(active ? 'public' : 'records') : null;
  return <SaveError.Provider value={error}><HidePrivate.Provider value={hidePrivate}><div className={`app-shell ${publicScreen ? 'is-public' : ''} ${privateScreen ? 'is-private' : ''} ${screen === 'home' ? 'is-home' : ''}`} aria-busy={busy}>
    {!privateScreen && !publicScreen && <header className="topbar">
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
      {publicScreen && <div className={`public-bar${publicDay ? ' day-bar' : ''}`}>
        <button className="nav-icon" aria-label="Inicio" onClick={() => navigate('home')}><House size={20}/></button>
        {publicDay ? <h1>{phaseLabel(active)}</h1> : <span>Vista pública</span>}
        <Button icon={EyeOff} aria-label="Vista privada" title="Abrir el grimorio" onClick={publicDay ? openPhase : () => requestPrivate(active.id, opened === active.id ? tab : 'phase')}>Abrir grimorio</Button>
      </div>}
      {!!book && screen === 'scripts' && <ScriptLibrary book={book} save={save} busy={busy} navigate={navigate}
        onGuide={script => setDialog({ kind: 'guide', script })}
        onBags={id => { setBagScriptId(id); navigate('bags'); }} />}
      {!!book && screen === 'bags' && <BagLibrary key={bagScriptId} script={getScript(book, bagScriptId)} book={book}
        save={save} busy={busy} back={() => navigate('scripts')} />}
      {!!book && !privateScreen && !publicScreen && !['scripts', 'bags'].includes(screen) && <Home
        book={book} active={active} selectedSession={selectedSession} openInstall={openInstall} offline={offline} navigate={navigate} onGuide={() => setDialog({ kind: 'guide' })}
        onRoster={id => setDialog({ kind: 'roster', id })} onOpen={openPublic}
        onNew={id => setDialog({ kind: 'roster', id, start: true })}
        onSession={id => setDialog({ kind: 'session', id })} onHistory={id => requestPrivate(id, 'history')} onExport={sessionId => setDialog({ kind: 'export', sessionId })} screen={screen}
      />}
      {publicDay && <DayView key={`public/${active.id}/${active.round}`} game={publicDayOf(active)} change={change} onPrivate={openPhase} {...nominationSettings}
        onUndoNomination={lastUndoable(active)?.label === 'Registró nominación' ? async () => {
          await save(draft => undo(draft.games.find(g => g.id === active.id)));
        } : null} advance={hint ? undefined : () => setDialog({ kind: 'advance' })} />}
      {publicScreen && !publicDay && <PublicTable table={publicTable(active)} setup={active.status === 'setup'} />}
      {privateScreen && <PrivateGame.Provider value={game}>
        <div className={`private-bar${privateDay ? ' day-bar' : ''}`}>
          {privateDay ? <div className="day-heading"><LockKeyhole size={16} aria-label="Vista privada" />
            <h1>{phaseLabel(game)}</h1></div> : <>
            <button className="nav-icon" aria-label="Inicio" onClick={() => navigate('home')}><House size={20} /></button>
            <div className="private-heading"><LockKeyhole size={16} /><span>Privado</span><span>· {gameLabel(game)}</span></div>
          </>}
          {!privateDay && game.status !== 'setup' && <nav className="private-nav" aria-label="Grimorio">
              {game.status === 'active' && <button aria-current={tab === 'phase' ? 'page' : undefined} aria-label={game.phase === 'night' ? 'Asistente nocturno' : 'Acciones del día'} onClick={() => setTab('phase')}>
                {game.phase === 'night' ? <Moon size={17} /> : <Sun size={17} />}<span>{game.phase === 'night' ? 'Asistente nocturno' : 'Acciones del día'}</span><span className="short">{game.phase === 'night' ? 'Noche' : 'Día'}</span>
              </button>}
              <button aria-current={tab === 'grimoire' ? 'page' : undefined} onClick={() => setTab('grimoire')}><BookOpen size={17} /> Grimorio</button>
              <button aria-current={tab === 'history' ? 'page' : undefined} onClick={() => setTab('history')}><History size={17} /> Historial</button>
            </nav>}
          <div className="actions">
            {privateDay && tab === 'history' && <Button icon={ArrowLeft} aria-label="Acciones del día" title="Volver al día"
              onClick={() => setTab('phase')} />}
            {!privateDay && <Button icon={BookOpen} aria-label="Personajes" title="Personajes" onClick={() => setDialog({ kind: 'guide' })}><span>Personajes</span></Button>}
            <Button icon={Undo2} disabled={!nextUndo} title="Deshacer" aria-label="Deshacer" onClick={() => setDialog({ kind: 'undo' })}><span>Deshacer</span></Button>
            {['setup','active'].includes(game.status) && <button className="nav-icon" title="Opciones de partida" aria-label="Opciones de partida" onClick={() => setDialog({ kind: 'options' })}><Menu size={20} /></button>}
            <Button icon={Eye} title="Ocultar grimorio" variant="hide" aria-label="Ocultar grimorio" onClick={hidePrivate}>{!privateDay && <>Ocultar<span>grimorio</span></>}</Button>
          </div>
        </div>
        {feedback && <div className="notice success" role="status"><Check size={17} /><span className="grow">{feedback}</span>
          <button className="icon-button" aria-label="Cerrar aviso" onClick={() => setFeedback('')}><X size={16} /></button></div>}
        {game.status === 'setup' ? <SetupView key={game.createdAt} game={game} book={book}
          change={change}
          onAddSeat={async (person, before) => {
            const result = await save(draft => {
              if (!draft.people.some(p => p.id === person.id)) draft.people.push(person);
              const session = draft.sessions.find(entry => entry.id === game.sessionId);
              if (!session.people.includes(person.id)) session.people.push(person.id);
              changeGame(draft, game.id, 'Agregó un asiento', state => {
                if (state.seats.length >= 15 || state.seats.some(seat => seat.id === person.id)) throw new Error('Revisa los asientos de la mesa.');
                const index = state.seats.findIndex(p => p.id === before);
                state.seats.splice(index < 0 ? state.seats.length : index, 0, newSeat(person));
                reconcileSetup(state);
              });
            });
            return result.ok;
          }} onStart={() => setTab('phase')} /> :
          <>
            {tab === 'grimoire' && !privateDay ? <Grimoire key={game.id} game={game} change={change} /> :
              tab === 'history' || game.status !== 'active' ? <HistoryView key={`${game.id}/${game.status}`} game={game} change={change}
                onSession={() => setDialog({ kind: 'session', id: game.sessionId })}
                onNext={!active ? () => setDialog({ kind: 'roster', id: game.sessionId, start: true, repeat: true }) : null}
                onExport={() => setDialog({ kind: 'export', gameId: game.id })} /> :
                game.phase === 'night' ? <NightView key={`${game.id}/${game.round}`} game={game} change={change} reveal={show} advance={shiftPhase} busy={busy} /> :
                  <DayView key={`${game.id}/${game.round}`} game={game} change={change} reveal={show} {...nominationSettings}
                    advance={hint ? undefined : () => setDialog({ kind: 'advance' })} />}

          </>}
      </PrivateGame.Provider>}
    </main>
    {dialog?.kind === 'session' && <SessionRecap book={book} sessionId={dialog.id} close={closeDialog}
      open={id => requestPrivate(id, book.games.find(g => g.id === id)?.status === 'active' ? 'phase' : 'history')} />}
    {dialog?.kind === 'options' && privateScreen && <Modal title="Opciones de partida" onClose={closeDialog}>
      <nav className="menu-nav">
        {privateDay && <>
          <Button icon={History} onClick={() => { setTab('history'); closeDialog(); }}>Historial</Button>
          <Button icon={BookOpen} onClick={() => setDialog({ kind: 'guide' })}>Personajes</Button>
        </>}
        {game.status === 'active' && <Button icon={Eye} onClick={() => setDialog({ kind: 'composer' })}>Mostrar información</Button>}
        {manageTravellers && <Button icon={Footprints} onClick={() => setDialog({ kind: 'travellers' })}>Viajeros</Button>}
        {privateDay && <Button icon={House} onClick={() => navigate('home')}>Inicio</Button>}
        <Button onClick={() => setDialog({ kind: 'restart' })}>Reiniciar partida</Button>
        <Button onClick={() => setDialog({ kind: 'abandon' })}>{game.status === 'setup' ? 'Abandonar preparación' : 'Cancelar partida'}</Button>
        {game.status === 'active' && <Button onClick={() => setDialog({ kind: 'end', team: '' })}>Terminar partida</Button>}
      </nav>
    </Modal>}
    {dialog?.kind === 'travellers' && manageTravellers && <Modal title="Viajeros" onClose={closeDialog}>
      <TravellerPanel game={game} change={change} reveal={show} embedded />
    </Modal>}
    {dialog?.kind === 'restart' && privateScreen && <Modal title="Reiniciar partida" onClose={closeDialog}>
      <p>Vuelves a la mesa con los mismos asientos, narrador y guion. Se guarda el intento en el historial y se borra el reparto. Recoge las fichas para volver a repartir.</p>
      <div className="actions">
        <Button disabled={busy} onClick={() => restart(false)}>Preparar una bolsa nueva</Button>
        <Button disabled={busy} variant="primary" onClick={() => restart(true)}>Reutilizar la bolsa</Button>
      </div>
    </Modal>}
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
    {dialog?.kind === 'advance' && (privateScreen || publicDay) && <AdvanceDialog game={publicDay ? publicDayOf(game) : game} close={closeDialog} advance={shiftPhase} busy={busy} />}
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
    {hint && <Modal title={canReviewWin ? `Posible victoria del ${TEAMS[hint.team].toLowerCase()}` : 'Condición de victoria'}
      onClose={canReviewWin && publicScreen ? () => setReviewedWin(null) : undefined}>
      {canReviewWin ? <>
        <p>{hint.reason}.</p>
        <div className="actions">
          <Button disabled={busy} onClick={() => resolveVictory(false)}>Continuar</Button>
          <Button icon={Check} variant="primary" disabled={busy} onClick={() => resolveVictory(true)}>Confirmar victoria</Button>
        </div>
      </> : <>
        <p>Revisa el resultado en privado antes de continuar.</p>
        <div className="actions"><Button icon={LockKeyhole} variant="primary" onClick={() => setReviewedWin(hint.key)}>Revisar en privado</Button></div>
      </>}
    </Modal>}
  </div></HidePrivate.Provider></SaveError.Provider>;
}

function AdvanceDialog({ game, close, advance, busy }) {
  const [noExecution, setNoExecution] = useState(false);
  const noRecordedExecution = !scenes(game).some(e => e.type === 'execution');
  const nominee = voteStanding(game).nominee;
  return <Modal title="Abrir la noche" onClose={close}>
    <Warnings items={nominee && noRecordedExecution ? ['Hay una persona en el bloque y la ejecución sigue sin registrar.'] : []} />
    {noRecordedExecution && <label className="check-line">
      <input type="checkbox" checked={noExecution} onChange={e => setNoExecution(e.target.checked)} />Confirmar que hoy no hubo ejecución
    </label>}
    <p>Se abrirá la vista privada de la noche. Comprueba que solo tú veas la pantalla.</p>
    <div className="actions"><Button icon={ArrowLeft} onClick={close}>Volver</Button>
      <Button variant="primary" disabled={busy} onClick={() => advance(noExecution)}>Empezar la noche</Button></div>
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
