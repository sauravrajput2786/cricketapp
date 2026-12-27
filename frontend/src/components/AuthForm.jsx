import { useState } from 'react';
import { api } from '../api.js';

function Field({ label, ...input }) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <input
        required
        className="rounded-xl border border-slate-400 px-3 py-2.5 text-base font-normal"
        {...input}
      />
    </label>
  );
}

export default function AuthForm({ onSignedIn, onCancel, loginOnly }) {
  const [isSignup, setIsSignup] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onSignedIn(await api(isSignup ? '/auth/signup' : '/auth/login', { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const title = isSignup ? 'Create account' : 'Sign in';
  return (
    <>
      <h2 id="auth-title" className="text-lg font-bold">
        {title}
      </h2>
      <form onSubmit={submit} className="mt-3 grid gap-3">
        {isSignup && <Field label="Name" name="name" autoComplete="name" maxLength={40} />}
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field
          label={isSignup ? 'Password (8 or more characters)' : 'Password'}
          name="password"
          type="password"
          minLength={isSignup ? 8 : undefined}
          autoComplete={isSignup ? 'new-password' : 'current-password'}
        />
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          disabled={busy}
          className="rounded-xl bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {busy ? 'Please wait…' : title}
        </button>
      </form>
      {!loginOnly && (
        <div className="mt-3 flex justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setIsSignup(!isSignup);
              setError('');
            }}
            className="min-h-11 text-sm text-brand-700 underline"
          >
            {isSignup ? 'I already have an account' : 'New here? Create an account'}
          </button>
          <button type="button" onClick={onCancel} className="min-h-11 px-2 text-sm">
            Cancel
          </button>
        </div>
      )}
    </>
  );
}
