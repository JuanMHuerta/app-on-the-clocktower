import { ScriptSelect, Cover } from './script-library.jsx';
import { duration } from './statistics-view.jsx';
import { gameStatistics } from './statistics.js';
import { getScript, normalize } from './scripts.js';
import { newId } from './id.js';
import { useId, useRef, useState } from 'react';
import { Download, RefreshCw, ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight, Pencil, Plus, ShieldCheck, Users } from 'lucide-react';
import { gameLabel, lastLineup, phaseLabel, statusLabel } from './model.js';
import { Badge, Button, Field, Modal, Ornament, Warnings } from './ui.jsx';

export function formatDate(date) {
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T12:00:00`));
}
export const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

function Shortcut({ title, description, art, onClick }) {
  return <button className="shortcut" aria-label={title} onClick={onClick}>
    <span className={`relic ${art}`} aria-hidden="true" />
    <span><strong>{title}</strong><small>{description}</small></span>
    <ChevronRight size={19} aria-hidden="true" />
  </button>;
}

export function SessionRecap({ book, sessionId, close, open }) {
  const session = book.sessions.find(entry => entry.id === sessionId);
  const games = book.games.filter(game => game.sessionId === sessionId);
  const finished = games.filter(game => game.status === 'completed');
  const stats = finished.map(gameStatistics);
  const players = new Map(stats.flatMap(row => row.roster.map(({ seat }) => [seat.id, seat.name])));
  const narrators = [...new Set(finished.map(g => g.storyteller).filter(Boolean))];
  const sum = key => stats.reduce((total, row) => total + (row[key] ?? 0), 0);
  const interrupted = games.flatMap(g => [...g.attempts ?? [], ...(g.status === 'abandoned' ? [g] : [])]);
  const lost = interrupted.reduce((total, game) => total + (gameStatistics(game).total ?? 0), 0);
  const gaps = games.slice(1).reduce((total, g, i) =>
    total + Math.max(0, Date.parse(g.attempts?.[0]?.createdAt ?? g.createdAt) - Date.parse(games[i].endedAt)), 0);
  return <Modal title="Resumen de la sesión" onClose={close}>
    <h3>{formatDate(session.date)} · {session.location || 'Lugar sin registrar'}</h3>
    <p>{finished.length} {finished.length === 1 ? 'partida terminada' : 'partidas terminadas'} · {players.size} jugadores</p>
    <p>Bien · {finished.filter(g => g.outcome === 'good').length}　 Mal · {finished.filter(g => g.outcome === 'evil').length}　 Sin resultado · {finished.filter(g => !g.outcome).length}</p>
    <p>Juego · {duration(sum('duration'))}　 Preparación · {duration(sum('prepTime'))}</p>
    <p>{sum('days')} días · {sum('nights')} noches · {sum('executions')} ejecuciones registradas · {sum('deaths')} muertes</p>
    <p>Entre partidas · {duration(gaps)}　 Intentos interrumpidos · {duration(lost)}</p>
    <p>Narradores · {narrators.join(', ') || 'Sin registrar'}</p>
    <p>{[...players.values()].join(', ')}</p>
    {games.map(game => <button className="list-row" key={game.id} onClick={() => open(game.id)}>
      <span><strong>{gameLabel(game)} · {game.script}</strong>
      <small>{game.outcome === 'good' ? 'Victoria del bien · ' : game.outcome === 'evil' ? 'Victoria del mal · ' : ''}{game.storyteller || 'Sin narrador'} · {statusLabel[game.status]} · {duration(gameStatistics(game).duration)}</small></span>
      <ChevronRight size={18} />
    </button>)}
  </Modal>;
}

export function Home({ book, active, selectedSession, onRoster, onOpen, onNew, onHistory, onSession, onExport, screen, navigate, onGuide, openInstall, offline }) {
  const selectedScript = getScript(book);
  const past = [...book.games].reverse().filter(game => ['completed', 'abandoned'].includes(game.status));
  if (screen === 'records') return <section className="page-block">
    <div className="page-title">
      <div><h1>Historial de partidas</h1><p>Consulta y corrige los registros de tus sesiones.</p></div>
      <Button icon={Download} onClick={() => onExport()}>Exportar todos los datos</Button>
    </div>
    {past.length ? <div className="records panel">
      {past.map(game => <button className="list-row" key={game.id} onClick={() => onHistory(game.id)}>
        <CalendarDays size={19} /><span><strong>{gameLabel(game)} · {game.script}</strong><small>{formatDate(game.sessionDate ?? book.sessions.find(s => s.id === game.sessionId).date)} · {game.seats.length} asientos</small></span>
        <Badge>{statusLabel[game.status]}</Badge><ChevronRight size={17} />
      </button>)}
    </div> : <div className="panel empty"><span className="relic scroll" /><h2>El historial está vacío</h2><p>Las partidas terminadas y abandonadas aparecen aquí.</p></div>}
  </section>;

  if (screen === 'sessions') return <section className="page-block">
    <div className="page-title"><div><h1>Sesiones</h1><p>Cada encuentro reúne las partidas de un mismo lugar y fecha.</p></div>
      <Button variant="primary" icon={Plus} onClick={() => onRoster(null)}>Nueva sesión</Button></div>
    {!book.sessions.length && <div className="panel empty"><span className="relic pawns" /><h2>Tu primera sesión</h2>
      <p>Elige la fecha y el lugar. También puedes hacerlo al crear una partida.</p></div>}
    {[...book.sessions].reverse().map(entry => {
      const games = past.filter(game => game.sessionId === entry.id);
      const attendees = new Set(games.flatMap(game => [...game.seats, ...game.departed ?? []].map(p => p.name)));
      return <section key={entry.id} className="panel content-panel">
        <div className="section-label"><Users size={16} /> {games.length} {games.length === 1 ? 'PARTIDA' : 'PARTIDAS'}</div>
        <h2>{formatDate(entry.date)} · {entry.location || 'Lugar sin registrar'}</h2>
        <p>{[...attendees].join(', ') || 'Sin partidas cerradas'}</p>
        <div className="actions">
          <Button icon={Pencil} onClick={() => onRoster(entry.id)}>Editar sesión</Button>
          {!!games.length && <Button onClick={() => onSession(entry.id)}>Resumen de la sesión</Button>}
          {(games.length > 0 || active?.sessionId === entry.id) && <Button icon={Download} onClick={() => onExport(entry.id)}>Exportar sesión</Button>}
          {!active && <Button variant="primary" icon={Plus} onClick={() => onNew(entry.id)}>Nueva partida</Button>}
          {active?.sessionId === entry.id && <Button variant="primary" icon={ArrowRight} onClick={onOpen}>Continuar partida</Button>}
        </div>
        {!!games.length && <details className="drawer">
          <summary>Historial de la sesión · {games.length}</summary>
          <div className="records">{games.map(game => <button key={game.id} className="list-row" onClick={() => onHistory(game.id)}>
            <CalendarDays size={20} /><span><strong>{gameLabel(game)} · {game.script}</strong>
              <small>{game.seats.length} asientos · {statusLabel[game.status]}</small></span><ChevronRight size={18} />
          </button>)}</div>
        </details>}
      </section>;
    })}
  </section>;

  return <>
    <section className="hero">
      <div className="hero-content">
        <Ornament />
        <h1>App on the <span>Clocktower</span></h1>
        <p>{active ? `${gameLabel(active)} · ${active.status === 'setup' ? 'Preparación' : phaseLabel(active)} · ${active.seats.length} jugadores` :
          <>Grimorio para <em>Blood on the Clocktower</em></>}</p>
        <button className="start-game" onClick={active ? onOpen : () => onNew(selectedSession)}>
          <span>{active ? <ArrowRight /> : <Plus />}{active ? 'Continuar partida' : 'Nueva partida'}</span>
        </button>
        <button type="button" className="edition" aria-label="Biblioteca de guiones" onClick={() => navigate('scripts')}>
          <Cover art={active?.setup.art ?? selectedScript.art}/>
          <span>{active ? active.script : selectedScript.name}</span><ChevronRight size={17}/>
        </button>
      </div>
    </section>
    <div className="home-grid">
      <Shortcut title="Sesiones" description="Encuentros y resultados" art="pawns" onClick={() => navigate('sessions')} />
      <Shortcut title="Personajes" description="Consulta el catálogo" art="book" onClick={onGuide} />
      <Shortcut title="Historial" description="Revisa tus partidas" art="scroll" onClick={() => navigate('records')} />
    </div>
    <footer className="home-footer"><span className="flourish" aria-hidden="true">✦</span>
      <button type="button" className="install-link" onClick={openInstall}>
        {offline.waiting ? <><RefreshCw size={16} /> Actualización disponible</> :
          <><Download size={16} /> {offline.installed ? 'Uso sin conexión' : 'Instalar en este dispositivo'}</>}
      </button>
      <span><ShieldCheck size={16} /> Datos guardados en este dispositivo</span>
    </footer>
  </>;
}

function SavedValueField({ label, suggestionsLabel, value, onChange, options, maxLength }) {
  const id = useId();
  const input = useRef(null);
  const [mode, setMode] = useState(null);
  const saved = new Map();
  for (const option of options) {
    if (!option?.trim()) continue;
    const key = normalize(option);
    if (!saved.has(key)) saved.set(key, option.trim());
  }
  const query = normalize(value);
  const suggestions = [...saved].filter(([key]) => mode === 'all' || key.includes(query));
  const expanded = !!mode && suggestions.length > 0;
  const listId = id + '-suggestions';

  return <div className="field saved-value" onBlur={e => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMode(null);
  }} onKeyDown={e => {
    if (e.key !== 'Escape' || !expanded) return;
    e.preventDefault();
    input.current.focus();
    setMode(null);
  }}>
    <label htmlFor={id}>{label}</label>
    <div className="saved-value-input">
      <input ref={input} id={id} autoComplete="off" maxLength={maxLength} value={value} onChange={e => {
        onChange(e.target.value);
        setMode('matching');
      }} />
      {saved.size > 0 && <button type="button" className="icon-button" title={suggestionsLabel} aria-label={suggestionsLabel}
        aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        onClick={() => setMode(expanded && mode === 'all' ? null : 'all')}>
        <ChevronDown size={18} aria-hidden="true" />
      </button>}
    </div>
    {expanded && <div className="saved-value-options" id={listId} role="group" aria-label={suggestionsLabel}>
      {suggestions.map(([key, option]) => <button key={key} type="button" className="list-row" onClick={() => {
        onChange(option);
        input.current.focus();
        setMode(null);
      }}>
        <span>{option}</span>{key === query && <Check size={16} aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}

export function RosterDialog({ book, sessionId, onClose, save, start, repeat, busy }) {
  const session = book.sessions.find(entry => entry.id === sessionId);
  function lineup(group) {
    if (!group) return [];
    if (!start) return group.people;
    const previous = lastLineup(book, group);
    return previous.length ? previous : group.people;
  }
  const last = book.games.findLast(game => game.sessionId === sessionId);
  const [scriptId, setScriptId] = useState(getScript(book, repeat ? last?.scriptId : undefined).id);
  const [chosen, setChosen] = useState(sessionId ?? "");
  const [location, setLocation] = useState(session?.location ?? '');
  const [storyteller, setStoryteller] = useState(last?.storyteller ?? book.games.at(-1)?.storyteller ?? '');
  const [recordNominationVotes, setRecordNominationVotes] = useState(session?.recordNominationVotes !== false);
  const [date, setDate] = useState(session?.date ?? today());
  const [selected, setSelected] = useState(() => lineup(session));
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [people, setPeople] = useState(book.people);
  const [group, setGroup] = useState('');
  const [batch, setBatch] = useState(false);
  const groupNames = group.split(/[\n\r,;]+/).map(name => name.trim()).filter(Boolean);
  const byName = value => value.trim().toLocaleLowerCase('es');
  const additions = groupNames.filter(value => !namesAlreadySelected(value));
  function namesAlreadySelected(value) {
    return people.some(p => selected.includes(p.id) && byName(p.name) === byName(value));
  }
  const batchWarnings = [
    groupNames.some(name => name.length > 60) && 'Usa un máximo de 60 caracteres por nombre.',
    new Set(groupNames.map(byName)).size !== groupNames.length && 'La lista repite un nombre. Usa apodos para distinguirlos.',
    start && selected.length + additions.length > 15 && 'Elige hasta 15 residentes. Puedes añadir viajeros durante la partida.',
  ].filter(Boolean);
  function addBatch(e) {
    e.preventDefault();
    if (batchWarnings.length || !additions.length) return;
    const records = additions.map(name => people.find(p => byName(p.name) === byName(name)) ??
      { id: newId(), name, notes: '' });
    setPeople([...people, ...records.filter(p => !people.includes(p))]);
    setSelected([...selected, ...records.map(p => p.id)]);
    setGroup('');
    setBatch(false);
    requestAnimationFrame(() => list.current?.scrollTo(0, list.current.scrollHeight));
  }
  const [editing, setEditing] = useState(null);

  const nameInput = useRef(null);
  const list = useRef(null);
  const names = selected.map(id => people.find(person => person.id === id).name.toLocaleLowerCase('es'));
  const warnings = [
    new Set(names).size < names.length && 'Hay nombres repetidos. Usa apodos para distinguir los asientos.',
    start && selected.length > 0 && (selected.length < 5 || selected.length > 15) && 'Para preparar la bolsa necesitas entre 5 y 15 jugadores.',
  ].filter(Boolean);

  function resetForm() {
    setName('');
    setNotes('');
    setEditing(null);
    nameInput.current.focus();
  }

  function add(e) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const known = !editing && people.find(person => byName(person.name) === byName(trimmed));
    if (known) {
      setSelected(current => [...new Set([...current, known.id])]);
      resetForm();
      return;
    }
    const person = { id: editing ?? newId(), name: trimmed, notes: notes.trim() };
    setPeople(current => editing ? current.map(p => p.id === editing ? person : p) : [...current, person]);
    if (!editing) setSelected(current => [...current, person.id]);
    resetForm();
    if (!editing) requestAnimationFrame(() => list.current?.scrollTo(0, list.current.scrollHeight));
  }

  const groupSession = book.sessions.find(entry => entry.id === chosen);
  const previous = start && groupSession ? lastLineup(book, groupSession) : [];
  const order = [...new Set([...previous, ...(groupSession?.people ?? [])])];
  const byId = new Map(people.map(person => [person.id, person]));
  const recent = [...book.games].reverse().flatMap(game => game.seats.map(p => p.id));
  const sorted = [...new Set([...order, ...recent, ...people.map(p => p.id)])]
    .map(id => byId.get(id)).filter(person => person && (editing || normalize(person.name).includes(normalize(name))));
  const roster = <>
    <div className="section-label"><Users size={16} /> {selected.length} {selected.length === 1 ? 'JUGADOR' : 'JUGADORES'}</div>
    {!people.length && <p>Agrega a los jugadores en sentido horario. Puedes ajustar los asientos después.</p>}
    {people.length > 0 && <div className="roster-list" ref={list}>
      {sorted.map(person => <div className="roster-row" key={person.id}>
        <label><input type="checkbox" checked={selected.includes(person.id)} onChange={e => {
          if (!editing) setName('');
          setSelected(current => e.target.checked ? [...current, person.id] : current.filter(id => id !== person.id));
        }} /><span>{person.name}</span></label>
        <Button onClick={() => { setName(person.name); setNotes(person.notes ?? ''); setEditing(person.id); setBatch(false); requestAnimationFrame(() => nameInput.current?.focus()); }} aria-label={`Editar a ${person.name}`}>Editar</Button>
      </div>)}
    </div>}
  </>;
  return <Modal title={start ? 'Nueva partida' : session ? 'Editar sesión' : 'Nueva sesión'} onClose={onClose}>
    {start && <div className="roster-script"><Cover art={getScript(book, scriptId).art} />
      <ScriptSelect book={book} value={scriptId} onChange={setScriptId}/></div>}
    {start && book.sessions.length > 0 && <Field label="Sesión">
      <select value={chosen} onChange={e => {
        const next = book.sessions.find(entry => entry.id === e.target.value);
        setChosen(e.target.value);
        setDate(next?.date ?? today());
        setLocation(next?.location ?? '');
        setRecordNominationVotes(next?.recordNominationVotes !== false);
        if (next) {
          setSelected(lineup(next));
          setStoryteller(book.games.findLast(g => g.sessionId === next.id)?.storyteller ?? storyteller);
        }
      }}>
        <option value="">Nueva sesión</option>
        {[...book.sessions].reverse().map(entry => <option key={entry.id} value={entry.id}>
          {formatDate(entry.date)} · {entry.location || 'Lugar sin registrar'}
        </option>)}
      </select>
    </Field>}
    {(!start || !chosen) && <SavedValueField label="Lugar" suggestionsLabel="Lugares guardados" maxLength={100}
      value={location} onChange={setLocation} options={book.sessions.map(s => s.location).reverse()} />}
    {start && <SavedValueField label="Narrador" suggestionsLabel="Sugerencias de narrador" maxLength={60}
      value={storyteller} onChange={setStoryteller} options={book.games.map(g => g.storyteller).reverse()} />}
    {start && !chosen && !!book.games.length && <Button icon={Users} onClick={() => setSelected(lastLineup(book, book.sessions.find(s => s.id === book.games.at(-1).sessionId)))}>Usar última mesa</Button>}
    {!!previous.length && <div className="form-stack">
      <p>Partida {book.games.filter(game => game.sessionId === chosen).length + 1} · Marca quién juega. Podrás mover los asientos en el siguiente paso.</p>
      {previous.length !== groupSession.people.length && <div className="actions">
        <Button onClick={() => setSelected(previous)}>Última mesa · {previous.length}</Button>
        <Button onClick={() => setSelected(groupSession.people)}>Todo el grupo · {groupSession.people.length}</Button>
      </div>}
    </div>}
    {(!start || !chosen) && <Field label="Fecha"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>}
    <label className="check-line day-recording">
      <input type="checkbox" checked={!recordNominationVotes} onChange={e => setRecordNominationVotes(!e.target.checked)} />
      <span>Solo registrar nominaciones <small>Toda la sesión</small></span>
    </label>
    {start && <>
    {!editing && <div className="step-tabs" role="group" aria-label="Agregar jugadores">
      <button type="button" aria-pressed={!batch} onClick={() => setBatch(false)}>Uno a uno</button>
      <button type="button" aria-pressed={batch} onClick={() => setBatch(true)}>Pegar lista</button>
    </div>}
    {batch ? <form className="form-stack" onSubmit={addBatch}>
      <Field label="Nombres en orden de asiento" hint="Uno por línea o separados por comas. Se reutilizarán las personas que ya conoces.">
        <textarea maxLength={2400} rows={4} placeholder="Ana, Bruno, Carla…" value={group} onChange={e => setGroup(e.target.value)} />
      </Field>
      <Warnings items={batchWarnings} />
      {groupNames.length > additions.length && <p className="inline-note">Se omitirán los nombres que ya están en la mesa.</p>}
      <Button type="submit" icon={Users} disabled={!additions.length || !!batchWarnings.length}>Agregar lista · {additions.length}</Button>
    </form> : <form className="roster-form" onSubmit={add}>
      <Field label="Nombre"><input ref={nameInput} autoComplete="off" enterKeyHint="done" value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="Buscar o agregar…" /></Field>
      <Field label="Nota del jugador"><input value={notes} onChange={e => setNotes(e.target.value)} maxLength={250} placeholder="Opcional" /></Field>
      {editing && <Button onClick={resetForm}>Cancelar edición</Button>}
      <Button variant="secondary" icon={editing ? Check : Plus} type="submit" disabled={!name.trim()}>{editing ? 'Aplicar edición' : 'Agregar persona'}</Button>
    </form>}
    {roster}</>}
    <Warnings items={warnings} />
    <div className="actions"><Button onClick={onClose}>Cancelar</Button>
      <Button variant="primary" disabled={busy || !date || (batch ? !!group.trim() : !!name.trim()) || !!editing || (start && !selected.length)} onClick={() => save({
        scriptId, sessionId: chosen || null, people, date, location: location.trim(), storyteller: storyteller.trim(),
        recordNominationVotes, selected,
      }, start)}>
        {start ? 'Crear partida' : 'Guardar sesión'}
      </Button>
    </div>
  </Modal>;
}
