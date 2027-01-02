import { useEffect, useRef, useState } from 'react';
import { Archive, ArrowLeft, BookOpen, BookPlus, Check, ChevronRight, CopyPlus, Download, FileUp, Feather, LibraryBig, Plus, Search, Trash2 } from 'lucide-react';
import { catalogIds, GROUPS, ROLES, roleName, TYPES } from './content.js';
import { interactions } from './jinxes.js';
import { copyName, countGroups, editions, exportScript, getScript, matchesRole, parseScript, removeScript, residentsOf, saveScript, scriptErrors, scriptsOf } from './scripts.js';
import { Button, Field, Modal, RoleIcon, Warnings } from './ui.jsx';

const draftKey = 'vigilia/script-draft';
const blank = { name: '', author: '', description: '', roles: [], art: 'custom' };
const origins = { tb: 'Trouble Brewing', bmr: 'Bad Moon Rising', snv: 'Sects & Violets', carousel: 'Experimentales' };

export function Cover({ art = 'custom' }) {
  return <span className={`cover-art art-${art}`} aria-hidden="true" />;
}

export function ScriptSelect({ book, value, onChange, label = 'Guion' }) {
  return <Field label={label}>
    <select value={value} onChange={e => onChange(e.target.value)}>
      {scriptsOf(book).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  </Field>;
}

export function PairNotes({ roles }) {
  const pairs = interactions(roles);
  if (!pairs.length) return null;
  return <details className="pair-notes drawer">
    <summary>Reglas especiales · {pairs.length}</summary>
    {pairs.map(({ a, b, rule }) => <div key={a + b}><strong>{roleName(a)} + {roleName(b)}</strong>
      <p>{rule ?? 'Elige solo uno de los dos para la bolsa.'}</p></div>)}
  </details>;
}

function download(script) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportScript(script)], { type: 'application/json' }));
  a.download = (script.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 70) || 'guion') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function ScriptCard({ script, selected, choose, preview, edit, bags, remove }) {
  return <article className={`script-card panel${selected ? ' current' : ''}`}>
    <button className="script-preview" onClick={preview} aria-label={`Ver ${script.name}`}>
      <Cover art={script.art} />
      <span className="script-card-body">
        <span className="section-label">{script.level ?? 'Personalizado'} · {residentsOf(script).length} residentes</span>
        <strong>{script.name}</strong>
        <span>{script.description || script.author || 'Consulta los personajes y el orden nocturno.'}</span>
      </span>
      <span className="preview-icon"><BookOpen size={18}/></span>
    </button>
    <div className="script-tools">
      <Button icon={selected ? Check : ChevronRight} aria-pressed={selected} variant={selected ? 'secondary' : 'primary'} onClick={choose}>
        {selected ? 'Elegido' : 'Elegir'}
      </Button>
      <button type="button" className="icon-button" aria-label={`Modificar copia de ${script.name}`} title="Modificar copia" onClick={edit}><CopyPlus size={19}/></button>
      <Button icon={Archive} aria-label={`Bolsas de ${script.name}`} onClick={bags}>Bolsas</Button>
      <button type="button" className="icon-button" aria-label={`Exportar ${script.name}`} title="Exportar JSON" onClick={() => download(script)}><Download size={19}/></button>
      {!script.official && <button type="button" className="icon-button" aria-label={`Eliminar ${script.name}`} title="Eliminar" onClick={remove}><Trash2 size={18}/></button>}
    </div>
  </article>;
}

function readDraft() {
  try {
    const value = JSON.parse(localStorage.getItem(draftKey));
    if (value && Array.isArray(value.roles) && value.roles.every(role => catalogIds.includes(role)) &&
        ['name', 'description', 'author'].every(key => typeof value[key] === 'string')) return value;
  } catch { /* Saved scripts are separate from this optional draft. */ }
  return null;
}

export function ScriptLibrary({ book, save, busy, navigate, onGuide, onBags }) {
  const [editing, setEditing] = useState(null);
  const [pending, setPending] = useState(readDraft);
  const [removing, setRemoving] = useState(null);
  const [replace, setReplace] = useState(null);
  const [error, setError] = useState('');
  const upload = useRef(null);
  const current = getScript(book);
  function discard() {
    try { localStorage.removeItem(draftKey); } catch { /* Best effort */ }
    setPending(null);
  }
  function begin(draft) {
    setError('');
    if (pending && draft !== pending) return setReplace(draft);
    setEditing(draft);
    window.scrollTo(0, 0);
  }
  async function importFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 256000) throw new Error('Elige un guion de hasta 256 kB.');
      const value = parseScript(await file.text());
      if (scriptsOf(book).some(s => s.name === value.name)) value.name = copyName(book, value.name);
      begin(value);
    } catch (problem) { setError(problem.message); }
  }
  async function choose(id) {
    if (id === current.id || (await save(data => { data.preferredScript = id; })).ok) navigate('home');
  }
  if (editing) return <Editor book={book} initial={editing} busy={busy}
    back={() => { setPending(readDraft()); setEditing(null); window.scrollTo(0, 0); }}
    save={async value => {
      const result = await save(data => { data.preferredScript = saveScript(data, value); });
      if (result.ok) { discard(); setEditing(null); window.scrollTo(0, 0); }
    }} />;

  function card(script) {
    return <ScriptCard key={script.id} script={script} selected={script.id === current.id}
      choose={() => choose(script.id)} preview={() => onGuide(script)}
      bags={() => onBags(script.id)}
      edit={() => begin({ ...blank, roles: script.roles, name: copyName(book, script.name),
        base: script.name, art: script.art, description: script.official ? '' : script.description, author: script.author ?? '' })}
      remove={() => setRemoving(script)} />;
  }

  return <section className="page-block library">
    <div className="page-title"><div><h1>Guiones</h1><p>Elige uno para la próxima partida o modifica una copia.</p></div>
      <div className="actions">
        <Button icon={FileUp} onClick={() => upload.current.click()}>Importar JSON</Button>
        <input ref={upload} hidden type="file" accept=".json,application/json" onChange={importFile} aria-label="Archivo de guion"/>
        <Button variant="primary" icon={BookPlus} onClick={() => begin(blank)}>Crear guion</Button>
      </div>
    </div>
    <Warnings items={error ? [error] : []}/>
    {pending && <div className="panel pending-script"><span>Borrador · {pending.name || 'Sin nombre'}</span>
      <Button onClick={() => begin(pending)}>Continuar edición</Button>
      <Button onClick={discard}>Descartar</Button></div>}
    {!!book.scripts?.length && <><h2>Mis guiones</h2><div className="script-shelf">{[...book.scripts].reverse().map(card)}</div></>}
    <h2>Ediciones base</h2>
    <div className="script-shelf">{editions.map(card)}</div>
    <p className="library-note">El libro abre el guion. <CopyPlus size={16} /> crea una copia editable. Los archivos JSON contienen el guion, sin datos de las partidas.</p>
    {removing && <Modal title="Eliminar guion" onClose={() => setRemoving(null)}>
      <p>Se eliminará «{removing.name}» de la biblioteca. Cada partida conserva su propia copia.</p>
      <div className="actions"><Button onClick={() => setRemoving(null)}>Cancelar</Button>
        <Button variant="primary" disabled={busy} onClick={async () => {
          if ((await save(data => removeScript(data, removing.id))).ok) setRemoving(null);
        }}>Eliminar guion</Button></div>
    </Modal>}
    {replace && <Modal title="Reemplazar borrador" onClose={() => setReplace(null)}>
      <p>Se descartarán los cambios de «{pending.name || 'Sin nombre'}».</p>
      <div className="actions"><Button onClick={() => setReplace(null)}>Cancelar</Button>
        <Button variant="primary" onClick={() => { discard(); setEditing(replace); setReplace(null); }}>Reemplazar</Button></div>
    </Modal>}
  </section>;
}

function Editor({ book, initial, back, save, busy }) {
  const [draft, setDraft] = useState(initial);
  const [query, setQuery] = useState('');
  const [origin, setOrigin] = useState('');
  const [type, setType] = useState('townsfolk');
  const [selected, setSelected] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [description, setDescription] = useState(false);
  const update = fields => setDraft(value => ({ ...value, ...fields }));
  const counts = countGroups(draft.roles);
  const errors = scriptErrors(book, draft);
  const warnings = [
    !counts.demon && !draft.roles.includes('atheist') && 'Falta un demonio para la distribución habitual.',
    !counts.minion && !draft.roles.includes('atheist') && 'Incluye al menos un esbirro para una partida estándar.',
    counts.townsfolk < 3 && 'Con menos de tres aldeanos habrá pocas distribuciones posibles.',
  ].filter(Boolean);
  const shown = catalogIds.filter(id =>
    (!selected || draft.roles.includes(id)) && (!type || ROLES[id].type === type) &&
    (!origin || ROLES[id].edition === origin) && matchesRole(id, query));
  useEffect(() => {
    if (draft === blank) return;
    try { localStorage.setItem(draftKey, JSON.stringify(draft)); }
    catch { setDraftError('No se pudo conservar el borrador. Guarda el guion antes de salir.'); }
  }, [draft]);
  function toggle(id) {
    update({ roles: draft.roles.includes(id) ? draft.roles.filter(role => role !== id) : [...draft.roles, id] });
  }
  return <section className="page-block script-editor">
    <div className="page-title">
      <div><button type="button" className="text-back" onClick={back}><ArrowLeft size={16}/> Guiones</button>
        <h1>{draft.base ? 'Modificar copia' : 'Crear guion'}</h1></div>
      <div className="actions">
        <Button icon={Check} variant="primary" disabled={busy || !!errors.length} onClick={() => save(draft)}>Guardar como nuevo</Button>
      </div>
    </div>
    <div className="editor-layout">
      <aside className="panel content-panel editor-sheet">
        {draft.base && <p>Basado en <strong>{draft.base}</strong>. El original se conserva.</p>}
        <Field label="Nombre del guion"><input value={draft.name} placeholder="Ej. La última campanada" maxLength={70} onChange={e => update({ name: e.target.value })} /></Field>
        <details className="drawer">
          <summary>Portada, autor y descripción</summary>
          <div className="art-choices">{[...editions, { id: 'custom', name: 'Grimorio' }].map(({ id, name }) =>
            <button key={id} aria-label={name} aria-pressed={draft.art === id} onClick={() => update({ art: id })}><Cover art={id}/></button>)}</div>
          <Field label="Autor"><input value={draft.author} maxLength={70} onChange={e => update({ author: e.target.value })} /></Field>
          <Field label="Descripción"><textarea value={draft.description} maxLength={350} onChange={e => update({ description: e.target.value })} /></Field>
        </details>
        <div className="split-heading"><h2 className="selected-count" aria-live="polite">{draft.roles.length} seleccionados</h2>
          <button className="text-toggle" aria-pressed={selected} onClick={() => {
            setSelected(!selected); setQuery(''); setOrigin(''); setType('');
          }}>{selected ? 'Ver catálogo' : 'Ver selección'}</button></div>
        <div className="group-counts">{Object.entries(GROUPS).map(([id, title]) => (TYPES[id] || !!counts[id]) &&
          <span key={id} className={id}>{title} <strong>{counts[id]}</strong></span>)}</div>
        {!!errors.length && <p aria-live="polite">{errors[0]}</p>}
        <Warnings items={[draftError, ...(draft.roles.length ? warnings : [])].filter(Boolean)} />
        <PairNotes roles={draft.roles} />
      </aside>
      <div className="catalog-select">
        <div className="catalog-filters panel">
          <label className="search"><Search size={18}/><input type="search" aria-label="Buscar personaje" value={query}
            placeholder="Buscar en español o inglés" onChange={e => { setQuery(e.target.value); if (e.target.value) setType(''); }}/></label>
          <select value={type} onChange={e => setType(e.target.value)} aria-label="Tipo de personaje">
            <option value="">Tipo</option>
            {Object.entries(GROUPS).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
          <select value={origin} onChange={e => setOrigin(e.target.value)} aria-label="Edición">
            <option value="">Edición</option>
            {Object.entries(origins).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
        </div>
        <div className="split-heading">
          <span className="section-label">{selected ? 'En el guion' : 'Catálogo'} · {shown.length}</span>
          <button type="button" className="text-toggle" aria-pressed={description} onClick={() => setDescription(!description)}>
            {description ? 'Ocultar habilidades' : 'Ver habilidades'}
          </button>
        </div>
        {!shown.length && <div className="panel empty"><LibraryBig size={32}/><h2>Sin resultados</h2>
          <Button onClick={() => { setSelected(false); setType(''); setQuery(''); setOrigin(''); }}>Ver todo</Button></div>}
        {Object.entries(GROUPS).map(([group, title]) => {
          const groupRoles = shown.filter(id => ROLES[id].type === group);
          if (!groupRoles.length) return null;
          return <section className={`catalog-group ${group}`} key={group}>
            <h3>{title}</h3>
            <div className="catalog-grid">{groupRoles.map(id => {
              const role = ROLES[id];
              const chosen = draft.roles.includes(id);
              return <button key={id} className="catalog-role" aria-pressed={chosen} onClick={() => toggle(id)} aria-label={role.name}>
                <RoleIcon role={id} size={22} /><span><strong>{role.name}</strong><small>{role.english}</small></span>
                {chosen ? <Check size={18}/> : <Plus size={17}/>}
                {description && <p>{role.prompt}</p>}
              </button>;
            })}</div>
          </section>;
        })}
      </div>
    </div>
    <div className="editor-save">
      <span><Feather size={16}/> {draft.roles.length} elegidos</span>
      <Button variant="primary" icon={Check} disabled={!!errors.length || busy} onClick={() => save(draft)}>Guardar copia</Button>
    </div>
  </section>;
}
