import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { downloadExport } from './data-export.js';
import { readBook } from './storage.js';
import { Button, Modal } from './ui.jsx';

export function ExportDialog({ gameId, sessionId, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function download() {
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError('');
    try {
      const book = await readBook();
      if (request.signal.aborted) return;
      downloadExport(book, gameId, sessionId);
      onClose();
    } catch (cause) {
      if (request.signal.aborted) return;
      setError(`No se pudo preparar la descarga. ${cause.message}`);
      setBusy(false);
    }
  }

  return <Modal title={gameId ? 'Exportar partida' : sessionId ? 'Exportar sesión' : 'Exportar todos los datos'} onClose={onClose}>
    <p>{gameId ? 'Descarga el registro de esta partida en JSON y CSV.' :
      sessionId ? 'Descarga el grupo, las partidas y los borradores de esta sesión en un archivo ZIP con JSON y CSV.' :
      'Descarga tus partidas, sesiones, jugadores, guiones personalizados y borradores en un archivo ZIP con JSON y CSV.'}</p>
    <p>El archivo incluye datos privados del grimorio, nombres y notas.</p>
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <Button onClick={onClose}>Cancelar</Button>
      <Button icon={Download} variant="primary" onClick={download} disabled={busy}>Descargar ZIP</Button>
    </div>
  </Modal>;
}
