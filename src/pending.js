import { useState } from 'react';

export function usePending(key, initial) {
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return saved && Object.getPrototypeOf(saved) === Object.prototype ? { ...initial, ...saved } : initial;
    } catch { return initial; }
  }
  const [error, setError] = useState('');
  const [state, setState] = useState(() => ({ key, draft: read() }));
  // Moving to another night step changes the draft without remounting the table.
  const draft = state.key === key ? state.draft : read();
  if (state.key !== key) {
    setState({ key, draft });
    setError('');
  }
  function save(fields) {
    const value = { ...draft, ...fields };
    setState({ key, draft: value });
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      setError('No se pudo guardar el borrador pendiente en este dispositivo.');
      return false;
    }
  }
  function clear() {
    try { localStorage.removeItem(key); }
    catch { setError('No se pudo limpiar el borrador local.'); }
  }
  return [draft, save, clear, error];
}

export function clearGameDrafts(gameId) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      const [app, , id] = key.split('/');
      if (app === 'vigilia' && id === gameId) localStorage.removeItem(key);
    }
  } catch {
    // A browser may allow IndexedDB but deny local storage.
  }
}
