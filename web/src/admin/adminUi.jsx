import { useState } from 'react';
import { ApiError } from '../api/client.js';

export function Field({ label, children, id }) {
  return <div className="field" style={{ margin: 0 }}><label htmlFor={id}>{label}</label>{children}</div>;
}

export function ActionError({ error }) {
  if (!error) return null;
  const msg = error instanceof ApiError ? error.message : String(error.message || error);
  return <div className="error" role="alert" style={{ marginTop: 10 }}>{msg}</div>;
}

/** Runs an async admin action, tracks busy/error, and reports success through onDone. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn, onDone) => {
    setBusy(true); setError(null);
    try { const r = await fn(); onDone?.(r); return r; }
    catch (e) { setError(e); return null; }
    finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}
