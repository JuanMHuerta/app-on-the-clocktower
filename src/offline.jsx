import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { ArrowDownToLine, Check, CircleAlert, CloudOff, Download, RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';
import { Button, Modal } from './ui.jsx';

const standalone = () => !!navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
const supported = () => window.isSecureContext && 'serviceWorker' in navigator && import.meta.env.PROD;

export function useOffline() {
  const [online, setOnline] = useState(navigator.onLine);
  const [state, setState] = useState(supported() ? 'loading' : 'unsupported');
  const [install, setInstall] = useState(null);
  const [installed, setInstalled] = useState(standalone);
  const [waiting, setWaiting] = useState(false);
  const [failure, setFailure] = useState('');
  const updater = useRef(null);
  const reloading = useRef(false);
  useEffect(() => {
    const onControl = () => {
      if (reloading.current) {
        reloading.current = false;
        window.location.reload();
      } else controls();
    };
    const controls = () => {
      const worker = navigator.serviceWorker.controller;
      if (worker && worker.scriptURL === new URL('sw.js', document.baseURI).href) setState('ready');
    };
    const failed = () => setState(s => s === 'ready' ? s : 'error');
    if (supported()) {
      controls();
      navigator.serviceWorker.addEventListener('controllerchange', onControl);
      updater.current = registerSW({
        immediate: true,
        onRegisteredSW: (_, registration) => {
          if (!registration) return failed();
          if (registration.waiting) setWaiting(true);
          const worker = registration.installing;
          worker?.addEventListener('statechange', () => { if (worker.state === 'redundant') failed(); });
          navigator.serviceWorker.ready.then(controls, failed);
        },
        onOfflineReady: controls,
        onNeedRefresh: () => setWaiting(true),
        // Another tab can activate an update. Only the tab that requested it
        // should reload. An open storyteller view stays put.
        onNeedReload: () => setWaiting(true),
        onRegisterError: failed,
      });
    }
    const capture = e => { e.preventDefault(); setInstall(e); };
    const done = () => { setInstall(null); setInstalled(true); };
    const connectivity = () => setOnline(navigator.onLine);
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', done);
    window.addEventListener('online', connectivity);
    window.addEventListener('offline', connectivity);
    return () => {
      if (supported()) navigator.serviceWorker.removeEventListener('controllerchange', onControl);
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', done);
      window.removeEventListener('online', connectivity);
      window.removeEventListener('offline', connectivity);
    };
  }, []);

  async function requestInstall() {
    if (!install) return;
    try {
      setFailure('');
      await install.prompt();
      if ((await install.userChoice)?.outcome === 'accepted') setInstalled(true);
    } catch {
      setFailure('No se pudo abrir la instalación. Usa el menú de tu navegador.');
    } finally { setInstall(null); }
  }

  async function refresh() {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.waiting) return window.location.reload();
    reloading.current = true;
    try { await updater.current(); }
    catch { reloading.current = false; setFailure('No se pudo actualizar. Cierra las pestañas y abre App on the Clocktower otra vez.'); }
  }
  const ready = state === 'ready';
  const label = !online ? 'Sin conexión' : ready ? 'Disponible sin conexión' :
    state === 'loading' ? 'Preparando copia' : state === 'error' ? 'Copia pendiente' : 'Local';
  return { online, state, installed, ready, label, waiting, refresh, install: install && requestInstall, failure };
}

export function OfflineButton({ status, onClick }) {
  const { ready, online, label, waiting } = status;
  const Icon = waiting ? RefreshCw : ready ? online ? Check : WifiOff : ArrowDownToLine;
  return <button type="button" className={`offline-link ${ready ? 'ready' : ''}`}
    aria-label={'Instalación y modo sin conexión · ' + label} onClick={onClick}>
    <Icon size={16} aria-hidden="true" /><span>{waiting ? 'Actualización lista' : label}</span>
  </button>;
}

export function InstallDialog({ status, busy, active, close }) {
  const { ready, state, online, installed, waiting, refresh, install, failure } = status;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const [storage, setStorage] = useState(null);
  useEffect(() => {
    if (navigator.storage?.persisted && navigator.storage?.persist) navigator.storage.persisted().then(setStorage).catch(() => {});
  }, []);
  async function persist() {
    try { setStorage(await navigator.storage.persist() || 'denied'); }
    catch { setStorage('denied'); }
  }
  return <Modal title="Instalación y uso sin conexión" onClose={close}>
    <div className="install-intro">
      <img src={import.meta.env.BASE_URL + 'clock-192.png'} width="60" height="60" alt="" />
      <div><h3>App on the Clocktower</h3>
        <p>{installed ? 'Aplicación instalada' : 'Grimorio de mesa'} · {online ? 'En línea' : 'Sin conexión'}</p></div>
    </div>
    {ready ? <div className="connection-state"><Check size={19} /><div><strong>Disponible sin conexión</strong>
      <p>El grimorio, los guiones, las ilustraciones y las fuentes están en este dispositivo.</p></div></div> :
      <div className="notice warning"><CloudOff size={19} /><span>
        {state === 'loading' ? 'Guardando los archivos. Espera antes de desconectarte.' :
          state === 'error' ? 'No se completó la copia. Revisa la conexión y el espacio libre.' :
          !window.isSecureContext ? 'Para instalar o usar sin conexión, abre esta dirección con HTTPS o en localhost.' :
          import.meta.env.DEV ? 'La copia sin conexión está disponible en la versión de producción.' :
          'Este navegador no admite la copia sin conexión. Prueba con un navegador actualizado.'}
      </span></div>}
    {state === 'error' && <Button icon={RefreshCw} disabled={busy || !online} onClick={() => window.location.reload()}>Reintentar</Button>}
    {waiting && <div className="night-plan">
      <strong>Hay una actualización lista</strong>
      <p>{active ? 'Puedes seguir jugando. Actualiza cuando tengas la mesa en pausa.' : 'La aplicación se abrirá de nuevo y conservará tus datos.'}</p>
      <Button icon={RefreshCw} disabled={busy} onClick={refresh}>Actualizar ahora</Button>
    </div>}
    {!installed && <>
      <h3>Añadir a la pantalla de inicio</h3>
      {!!install && <Button variant="primary" icon={Download} onClick={install}>Instalar App on the Clocktower</Button>}
      <details className="install-tip" open={apple || undefined}>
        <summary>iPhone o iPad</summary>
        <p>En Safari, abre Compartir y elige «Añadir a pantalla de inicio». Activa «Abrir como app web» si aparece y toca Añadir.</p>
      </details>
      <details className="install-tip" open={!apple && !install || undefined}>
        <summary>Android y escritorio</summary>
        <p>En Chrome o Edge, busca «Instalar aplicación» o «Añadir a pantalla de inicio» en el menú del navegador.</p>
      </details>
      <p>Abre la app instalada una vez con internet y comprueba que diga «Disponible sin conexión» antes de jugar.</p>
    </>}
    <h3>Datos locales</h3>
    <p>Las sesiones se guardan en este navegador. Si borras sus datos perderás el historial. No se sincronizan entre dispositivos.</p>
    {storage === false && <Button icon={ShieldCheck} onClick={persist}>Solicitar almacenamiento persistente</Button>}
    {storage === true && <small>Almacenamiento persistente activo.</small>}
    {storage === 'denied' && <small>El navegador conserva el control del espacio disponible.</small>}
    {failure && <div className="notice warning" role="alert"><CircleAlert size={18}/>{failure}</div>}
  </Modal>;
}
