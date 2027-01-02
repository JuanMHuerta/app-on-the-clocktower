import { useRef, useState } from 'react';
import { Archive, ArrowLeft, Check, Download, FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { bagFileLimit, bagPresetGame, bagPresetsFor, exportBagPreset, parseBagPreset, saveBagPreset } from './bag-presets.js';
import { distribution } from './bag.js';
import { roleName } from './content.js';
import { normalize } from './scripts.js';
import { bagProblems, reconcileSetup } from './setup.js';
import { Bag } from './setup-view.jsx';
import { Button, Field, Modal, Warnings } from './ui.jsx';

function download(script, preset) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([exportBagPreset(script, preset)], { type: 'application/json' }));
  const name = preset.name.replace(/[^\p{L}\p{N}_-]+/gu, '-');
  link.href = url;
  link.download = `bolsa-${name}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function BagLibrary({ script, book, save, busy, back }) {
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState('');
  const upload = useRef(null);
  const presets = bagPresetsFor(book, script.id);
  if (editing) {
    return <BagPresetEditor script={script} preset={editing} presets={presets} busy={busy}
      back={() => setEditing(null)} save={async fields => {
        if ((await save(data => saveBagPreset(data, script.id, fields))).ok) setEditing(null);
      }} />;
  }
  async function importFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      if (file.size > bagFileLimit) throw new Error('El archivo supera 256 kB.');
      const preset = parseBagPreset(await file.text(), script);
      await save(data => saveBagPreset(data, script.id, preset));
    } catch (cause) {
      setError(cause.message);
    }
  }
  return <section className="page-block library">
    <div className="page-title">
      <div><button type="button" className="text-back" onClick={back}><ArrowLeft size={16} /> Guiones</button>
        <h1>Bolsas guardadas</h1><p>{script.name}</p></div>
      <div className="actions">
        <Button icon={FileUp} disabled={busy} onClick={() => upload.current.click()}>Importar bolsa JSON</Button>
        <input ref={upload} hidden type="file" accept=".json,application/json" onChange={importFile} aria-label="Archivo de bolsa" />
        <Button icon={Plus} variant="primary" onClick={() => { setError(''); setEditing({}); }}>Nueva bolsa</Button>
      </div>
    </div>
    <Warnings items={error ? [error] : []} />
    <div className="panel records">
      {presets.map(preset => <div className="list-row" key={preset.id}>
        <span className="grow"><strong>{preset.name}</strong><small>{preset.size} residentes · {preset.setup.bag.map(roleName).join(' · ')}</small></span>
        <div className="actions">
          <Button icon={Pencil} aria-label={`Editar ${preset.name}`} title="Editar"
            onClick={() => { setError(''); setEditing(preset); }} />
          <Button icon={Download} aria-label={`Exportar ${preset.name}`} title="Exportar bolsa JSON"
            onClick={() => download(script, preset)} />
          <Button icon={Trash2} aria-label={`Eliminar ${preset.name}`} title="Eliminar"
            onClick={() => setRemoving(preset)} />
        </div>
      </div>)}
      {!presets.length && <div className="empty"><Archive size={24} /><p>Aún no hay bolsas guardadas.</p></div>}
    </div>
    {removing && <Modal title="Eliminar bolsa" onClose={() => setRemoving(null)}>
      <p>¿Eliminar «{removing.name}» de las bolsas guardadas?</p>
      <div className="actions">
        <Button onClick={() => setRemoving(null)}>Cancelar</Button>
        <Button variant="primary" disabled={busy} onClick={async () => {
          if ((await save(data => {
            data.bagPresets = (data.bagPresets ?? []).filter(preset => preset.id !== removing.id);
          })).ok) setRemoving(null);
        }}>Eliminar bolsa</Button>
      </div>
    </Modal>}
  </section>;
}

function BagPresetEditor({ script, preset, presets, back, save, busy }) {
  const [game, setGame] = useState(() => {
    const draft = bagPresetGame(script, preset.size);
    Object.assign(draft.setup, structuredClone(preset.setup));
    reconcileSetup(draft);
    return draft;
  });
  const [name, setName] = useState(preset.name ?? '');
  const size = game.seats.length;
  const duplicate = presets.some(entry => entry.id !== preset.id && normalize(entry.name) === normalize(name));
  const ready = !bagProblems(game).length;
  function edit(_label, apply) {
    setGame(current => {
      const next = structuredClone(current);
      apply(next);
      reconcileSetup(next);
      return next;
    });
  }
  return <section className="page-block setup-flow">
    <div className="page-title">
      <div><button type="button" className="text-back" onClick={back}><ArrowLeft size={16} /> Bolsas guardadas</button>
        <h1>{preset.id ? 'Editar bolsa' : 'Nueva bolsa'}</h1><p>{script.name}</p></div>
    </div>
    <div className="panel content-panel">
      <div className="form-grid">
        <Field label="Nombre de la bolsa"><input value={name} maxLength={70} onChange={e => setName(e.target.value)} /></Field>
        <Field label="Cantidad de residentes"><select value={size} onChange={e => {
          const count = Number(e.target.value);
          edit('Cambió la cantidad de residentes', state => { state.seats = bagPresetGame(script, count).seats; });
        }}>
          {Array.from({ length: 11 }, (_, index) => index + 5).map(count => <option key={count}>{count}</option>)}
        </select></Field>
      </div>
      <Warnings items={duplicate ? ['Ya hay una bolsa con ese nombre en este guion.'] : []} />
    </div>
    <Bag game={game} counts={distribution(size, game.setup)} edit={edit} ready={ready} />
    <div className="panel bag-preset-save">
      <Button icon={Check} variant="primary" disabled={busy || !ready || !name.trim() || duplicate}
        onClick={() => save({ id: preset.id, name, size, setup: game.setup })}>Guardar bolsa</Button>
    </div>
  </section>;
}
