import { emptyBook } from './model.js';

// Keep the original database name so existing local games survive the rename.
const DB = 'la-vigilia';
const STORE = 'registro';
const KEY = 'grimorio';
let connection;

// Never suggest clearing site data. This device can hold the only copy.
export function storageMessage(error) {
  const messages = {
    QuotaExceededError: 'Falta espacio. Libera espacio en el dispositivo sin borrar los datos de App on the Clocktower y vuelve a intentarlo.',
    VersionError: 'El registro requiere una versión más reciente. Actualiza App on the Clocktower y vuelve a abrirla.',
    SecurityError: 'El navegador bloqueó el almacenamiento local. Permite los datos de este sitio y vuelve a intentarlo.',
    InvalidStateError: 'Se interrumpió la conexión con el registro local. Recarga los datos e inténtalo de nuevo.',
    AbortError: 'La operación se interrumpió. Revisa los datos guardados antes de continuar.',
    UnknownError: 'El dispositivo no pudo acceder al registro local. Revisa el espacio disponible e inténtalo de nuevo.',
  };
  return messages[error?.name] ?? error?.message ?? 'Vuelve a intentarlo.';
}

function openBook() {
  if (connection) return connection;
  const pending = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) throw new Error('Este navegador no tiene almacenamiento local disponible.');
    const request = indexedDB.open(DB, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      const reset = () => {
        if (connection === pending) connection = null;
        db.close();
      };
      db.onversionchange = reset;
      db.onclose = reset;
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Otra pestaña bloqueó el acceso al registro. Ciérrala y recarga los datos.'));
    };
  });
  connection = pending;
  pending.catch(() => { if (connection === pending) connection = null; });
  return pending;
}

async function transaction(mode) {
  const db = await openBook();
  try {
    if (mode === 'readwrite') {
      try { return db.transaction(STORE, mode, { durability: 'strict' }); }
      catch (error) { if (!(error instanceof TypeError)) throw error; }
    }
    return db.transaction(STORE, mode);
  } catch (error) {
    if (error.name === 'InvalidStateError') connection = null;
    throw error;
  }
}

export async function readBook() {
  const tx = await transaction('readonly');
  return new Promise((resolve, reject) => {
    const request = tx.objectStore(STORE).get(KEY);
    tx.oncomplete = () => {
      const book = request.result;
      if (book && (book.version !== 1 || !Array.isArray(book.games) || !Array.isArray(book.people) ||
        !Array.isArray(book.sessions) || !Number.isInteger(book.revision) ||
        (book.scripts != null && !Array.isArray(book.scripts)) ||
        (book.bagPresets != null && !Array.isArray(book.bagPresets)))) {
        reject(new Error('El registro local no se pudo interpretar.'));
      } else resolve(book ?? emptyBook());
    };
    tx.onabort = () => reject(tx.error ?? new Error('Se interrumpió la lectura del registro local.'));
  });
}

export async function writeBook(current, edit) {
  const tx = await transaction('readwrite');
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(STORE);
    const request = store.get(KEY);
    let book;
    let result;
    let error;
    request.onsuccess = () => {
      try {
        const revision = request.result?.revision ?? 0;
        if (revision !== current.revision) throw new Error('Otra pestaña actualizó el grimorio. Recarga los datos antes de continuar.');
        // A failed write must leave the visible state and its undo history intact.
        book = structuredClone(current);
        result = edit(book);
        book.revision++;
        const write = store.put(book, KEY);
        write.onerror = () => { error = write.error; };
      } catch (cause) {
        error = cause;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve({ book, result });
    tx.onabort = () => reject(error ?? tx.error ?? new Error('No se guardó el cambio.'));
  });
}
