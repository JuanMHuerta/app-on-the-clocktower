import { useState } from 'react';
import { Check, Eye, Footprints, LogOut, Plus } from 'lucide-react';
import { ROLES, roleName, TEAMS } from './content.js';
import { isTraveller, normalize, travellersFor } from './scripts.js';
import { isDemon } from './state.js';
import { canExile, exile, joinTraveller, leaveTraveller } from './travellers.js';
import { Button, Field, Modal, RoleIcon, SeatSelect } from './ui.jsx';

export function TravellerPanel({ game, change, reveal, day = false }) {
  const [dialog, setDialog] = useState(null);
  const people = game.seats.filter(isTraveller);
  const options = day ? [] : travellersFor(game).filter(id => !people.some(p => p.role === id));
  if (!people.length && !options.length) return null;
  const selected = people.find(p => p.id === dialog?.id);
  const close = () => setDialog(null);
  const open = (mode, p) => setDialog({ mode, id: p?.id });
  return <section className="panel content-panel">
    <div className="split-heading">
      <h2>Viajeros</h2>
      {!day && <Button icon={Plus} disabled={!options.length || game.seats.length >= 20} onClick={() => open('join')}>Agregar viajero</Button>}
    </div>
    {!people.length && <p>Pueden llegar y salir durante la partida. Ocupan un asiento sin cambiar la bolsa.</p>}
    {people.map(p => <div className="traveller-row" key={p.id}>
      <RoleIcon role={p.role} />
      <div><strong>{p.name}</strong>
        <small>{roleName(p.role)}{!day && ' · ' + TEAMS[p.team]}{!p.alive && ' · Muerto'}</small>
      </div>
      {day ? canExile(game, p) && <Button icon={Footprints} onClick={() => open('exile', p)}>Exilio</Button> :
        <div className="actions">
          <Button icon={Eye} onClick={() => reveal({
            title: TEAMS[p.team], lines: [roleName(p.role), ...p.team === 'evil' ?
              game.seats.filter(s => isDemon(s) && (s.alive || s.feignsDeath)).map(s => 'Demonio · ' + s.name) : []],
          })}>Mostrar</Button>
          <Button icon={LogOut} onClick={() => open('leave', p)}>Retirar</Button>
        </div>}
    </div>)}
    {dialog?.mode === 'join' && <JoinDialog game={game} options={options} change={change} onClose={close} />}
    {dialog?.mode === 'exile' && selected && <ExileDialog game={game} person={selected} change={change} onClose={close} />}
    {dialog?.mode === 'leave' && selected && <Modal title="Salida del viajero" onClose={close}>
      <p>{selected.name} saldrá de la mesa. Su historia se conserva y la salida no cuenta como muerte.</p>
      <div className="actions"><Button onClick={close}>Cancelar</Button>
        <Button icon={LogOut} variant="primary" onClick={async () => {
          if (await change('Retiró a ' + selected.name, state => leaveTraveller(state, selected.id))) close();
        }}>Confirmar salida</Button>
      </div>
    </Modal>}
  </section>;
}

function JoinDialog({ game, options, change, onClose }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState(options[0]);
  const [team, setTeam] = useState('good');
  const [after, setAfter] = useState(game.seats.at(-1).id);
  const duplicate = game.seats.some(p => normalize(p.name) === normalize(name));
  return <Modal title="Agregar viajero" onClose={onClose}>
    <p>El personaje será público. Comunica su alineación en privado.</p>
    <form className="form-stack" onSubmit={async e => {
      e.preventDefault();
      if (await change('Se incorporó ' + name.trim(), state => joinTraveller(state, { name, role, team, after }))) onClose();
    }}>
      <Field label="Nombre" hint={duplicate && 'Este nombre ya está en la mesa.'}>
        <input maxLength={32} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label="Viajero" hint={ROLES[role].prompt}>
        <select value={role} onChange={e => setRole(e.target.value)}>{options.map(id => <option key={id} value={id}>{roleName(id)}</option>)}</select>
      </Field>
      <Field label="Alineación">
        <select value={team} onChange={e => setTeam(e.target.value)}><option value="good">Bien</option><option value="evil">Mal</option></select>
      </Field>
      <Field label="Sentar después de" hint="En sentido horario.">
        <SeatSelect seats={game.seats} value={after} onChange={setAfter} />
      </Field>
      <div className="actions"><Button onClick={onClose}>Cancelar</Button>
        <Button type="submit" icon={Plus} variant="primary" disabled={!name.trim() || !after || duplicate}>Sentar viajero</Button></div>
    </form>
  </Modal>;
}

function ExileDialog({ game, person, change, onClose }) {
  const [votes, setVotes] = useState('');
  const [spared, setSpared] = useState(false);
  const needed = Math.ceil(game.seats.length / 2);
  return <Modal title={'Exilio de ' + person.name} onClose={onClose}>
    <p>Se necesitan {needed} apoyos. Cuentan vivos y muertos. No se gastan fichas fantasma ni cuenta como ejecución.</p>
    <form className="form-stack" onSubmit={async e => {
      e.preventDefault();
      if (await change('Registró el exilio', state => exile(state, person.id, Number(votes), spared))) onClose();
    }}>
      <Field label="Apoyos"><input type="number" min={0} max={game.seats.length} step={1} inputMode="numeric" value={votes} onChange={e => setVotes(e.target.value)} /></Field>
      {person.role === 'deviant' && <label className="check-line"><input type="checkbox" checked={spared} onChange={e => setSpared(e.target.checked)} />Hizo reír al grupo</label>}
      <div className="actions"><Button onClick={onClose}>Volver</Button>
        <Button type="submit" icon={Check} variant="primary" disabled={!votes}>Registrar apoyos</Button></div>
    </form>
  </Modal>;
}
