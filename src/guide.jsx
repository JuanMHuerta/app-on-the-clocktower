import { useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { catalogIds, FIRST, GROUPS, LATER, ROLES, SCRIPT_FIRST, SCRIPT_LATER, SPECIAL } from './content.js';
import { matchesRole } from './scripts.js';
import { PairNotes } from './script-library.jsx';
import { Modal, RoleIcon } from './ui.jsx';

export function Guide({ onClose, script }) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState('roles');
  const matches = (view === 'all' ? catalogIds : script.roles).filter(id =>
    (view !== 'roles' || ROLES[id].team) && matchesRole(id, query)).map(id => ROLES[id]);
  const orders = script.id === 'tb' ? [FIRST, LATER] : [SCRIPT_FIRST, SCRIPT_LATER];
  return <Modal title="Personajes" onClose={onClose}>
    <div className="section-label"><BookOpen size={16} /> {script.name}</div>
    <select value={view} aria-label="Contenido de la guía" onChange={e => { setView(e.target.value); setQuery(''); }}>
      <option value="roles">Residentes del guion</option>
      <option value="extras">Guion completo y viajeros</option>
      <option value="order">Orden nocturno</option>
      <option value="all">Todo el catálogo · {catalogIds.length}</option>
    </select>
    {view === 'order' ? orders.map((order, i) => <section className="reference-order" key={i}>
      <h3>{i ? 'Otras noches' : 'Primera noche'}</h3>
      <ol>{order.filter(id => script.roles.includes(id) || ['minions', 'demon_info'].includes(id)).map(id =>
        <li key={id}>{ROLES[id]?.name ?? SPECIAL[id][0]}</li>)}</ol>
    </section>) : <>
      <label className="search"><Search size={18} /><input type="search" placeholder="Buscar personaje" aria-label="Buscar personaje"
        value={query} onChange={e => setQuery(e.target.value)} /></label>
      {view !== 'all' && !query && <PairNotes roles={script.roles}/>}
      {!matches.length && <p>Sin coincidencias. Prueba con otro nombre en español o inglés.</p>}
      {Object.entries(GROUPS).map(([type, title]) => {
        const group = matches.filter(role => role.type === type);
        return group.length > 0 && <section key={type} className={`guide-group ${type}`}>
          <h3>{title} · {group.length}</h3>
          {group.map(role => <div className="guide-row" key={role.id}>
            <RoleIcon role={role.id} />
            <div><strong>{role.name}</strong> <small>{role.english}</small><p>{role.prompt}</p></div>
          </div>)}
        </section>;
      })}
    </>}
  </Modal>;
}

export function Help({ onClose }) {
  return <Modal title="Guía del narrador" onClose={onClose}>
    <h3>Prepara la mesa</h3>
    <p>Agrega de 5 a 15 jugadores en sentido horario. Usa Girar mesa para alinear la vista. Para intercambiar dos asientos, toca ambos. En Insertar, toca a quien mueves y luego a quien quedará después.</p>
    <p>En la bolsa, elige la ficha del Borrachín y el personaje que será el señuelo de la Adivina cuando estén en juego. Marca las fichas en el círculo de reparto. La última se asigna sola.</p>
    <p>Antes de repartir puedes preparar la información de la Lavandera, la Bibliotecaria y el Investigador. Elige qué mostrar y a qué personajes señalar, o deja «Decidir de noche». Durante la noche revisa los nombres y los efectos antes de mostrar la respuesta.</p>
    <h3>Protege los secretos</h3>
    <p>Usa Mostrar para enseñar solo el mensaje de un jugador. Recupera el dispositivo antes de pulsar Volver al narrador. Ocultar vuelve a la mesa pública. Al amanecer, revisa las muertes antes de publicarlas.</p>
    <h3>Durante el día</h3>
    <p>El reloj comienza en cinco minutos. Suma o resta tiempo sin pausarlo. Pulsa Abrir nominaciones para pasar a la votación.</p>
    <p>Toca a quien nomina y luego a la persona nominada. La nominación se registra al tocar el segundo asiento. Puedes anotar el total sin identificar a los votantes. Solo se descuentan los votos fantasma que marques. Usa Omitir recuento para una votación o activa Solo registrar nominaciones para anotar varias seguidas.</p>
    <p>Usa Preparar ejecución para confirmar a quien está en el bloque. Si llevas el recuento fuera de la aplicación, usa Ejecución manual y elige a la persona ejecutada. En Vista privada puedes registrar habilidades y deshacer acciones. Pulsa Cerrar el día para pasar a la noche.</p>
    <h3>Juega sin conexión</h3>
    <p>Espera a ver «Disponible sin conexión» antes de desconectarte. Tus partidas se guardan en este navegador. Borrar sus datos también borra el historial.</p>
  </Modal>;
}
