import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { Button, ErrorText } from '../ui.jsx';

/** Loads something for the panel, and again every `every` ms. */
export function useLoad(path, every = 0) {
  const [state, setState] = useState({ path: null, data: null, error: '' });
  const latest = useRef(0);
  const wanted = useRef(path);
  // Always loads what is on screen now, even when called by a form opened before the search changed.
  const reload = useCallback(async () => {
    const path = wanted.current;
    const request = (latest.current += 1);
    const isOld = () => request !== latest.current;
    try {
      const data = await api(path);
      if (!isOld()) setState({ path, data, error: '' });
    } catch (err) {
      if (!isOld()) setState((old) => ({ path, data: old.path === path ? old.data : null, error: err.message }));
    }
  }, []);
  useEffect(() => {
    wanted.current = path;
    reload();
    const timer = every ? setInterval(reload, every) : null;
    return () => {
      latest.current += 1;
      clearInterval(timer);
    };
  }, [path, reload, every]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : '', reload };
}

/** Runs one action at a time, and keeps its error message. */
export function useAction(after) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(path, method, body) {
    setBusy(true);
    setError('');
    let result = null;
    try {
      result = await api(path, { method, body });
    } catch (err) {
      setError(err.message);
    }
    await after?.();
    setBusy(false);
    return result;
  }
  return { busy, error, run };
}

export function Dialog({ title, onClose, children }) {
  const dialog = useRef(null);
  useEffect(() => dialog.current.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onClose={onClose}
      className="m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl p-5 text-navy-950 backdrop:bg-black/60"
    >
      <h2 id="dialog-title" className="mb-3 text-lg font-bold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** Asks before something that can't be undone. `ask` is { title, text, yes, act }, or null. */
export function Confirm({ ask, busy, onClose }) {
  if (!ask) return null;
  return (
    <Dialog title={ask.title} onClose={onClose}>
      <p className="mb-4">{ask.text}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button look="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button
          look="danger"
          disabled={busy}
          onClick={async () => {
            await ask.act();
            onClose();
          }}
        >
          {ask.yes}
        </Button>
      </div>
    </Dialog>
  );
}

export function Switch({ label, hint, on, disabled, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-center justify-between gap-4 rounded-xl border border-slate-300 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-60"
    >
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-slate-600">{hint}</span>}
      </span>
      <span aria-hidden="true" className={`flex h-7 w-12 shrink-0 rounded-full p-1 ${on ? 'justify-end bg-brand-600' : 'bg-slate-400'}`}>
        <span className="size-5 rounded-full bg-white" />
      </span>
    </button>
  );
}

export function Field({ label, children }) {
  return (
    <label className="grid gap-1 text-sm font-semibold">
      {label}
      {children}
    </label>
  );
}

export const fieldLook = 'min-h-11 w-full min-w-0 rounded-xl border border-slate-400 bg-white px-3 text-base font-normal';

export function FormButtons({ busy, error, save, onCancel }) {
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end gap-2">
        <Button look="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : save}
        </Button>
      </div>
    </>
  );
}
