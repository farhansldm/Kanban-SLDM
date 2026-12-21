import React, { useState } from 'react';
import { apiRequest } from '../../lib/api-client.js';

export function PasswordForm({ firstAdmin = false, change = false }) {
  const [setup, setSetup] = useState(firstAdmin);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const creating = setup || change;
  const field = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (creating && values.password !== values.confirm) {
      setError('Passwords do not match.');
      return;
    }
    delete values.confirm;
    setError('');
    setBusy(true);
    try {
      await apiRequest(change ? '/auth/password/change' : '/auth/password/sign-in', {
        body: values, method: 'POST', suppressAuthRedirect: true,
      });
      window.location.replace(change ? '/login' : window.location.pathname === '/login' ? '/' : window.location.href);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 text-sm font-medium text-slate-800">
      {firstAdmin && <h2 className="text-lg font-semibold">Create the first administrator</h2>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{error}</p>}
      {!change && <label className="block">Email
        <input className={field} name="email" type="email" autoComplete="username" required />
      </label>}
      {setup && <label className="block">Setup code
        <input className={field} autoComplete="one-time-code" name="code" required maxLength={256} />
      </label>}
      {change && <label className="block">Current password
        <input className={field} type="password" name="current" required autoComplete="current-password" />
      </label>}
      <label className="block">{creating ? 'New password' : 'Password'}
        <input className={field} name="password" type="password" required maxLength={256}
          minLength={creating ? 15 : 1} autoComplete={creating ? 'new-password' : 'current-password'} />
      </label>
      {creating && <>
        <p className="text-xs font-normal text-slate-600">Use at least 15 characters. Try a phrase with several words.</p>
        <label className="block">Confirm password
          <input className={field} type="password" name="confirm" autoComplete="new-password" required />
        </label>
      </>}
      <button className="w-full rounded-lg bg-slate-900 p-3 font-semibold text-white disabled:opacity-60" disabled={busy}>
        {busy ? 'Please wait…' : change ? 'Save and sign out' : setup ? 'Set password and sign in' : 'Sign in'}
      </button>
      {!firstAdmin && !change && <button type="button" disabled={busy}
        onClick={() => { setError(''); setSetup(!setup); }} className="w-full py-1 text-blue-700">
        {setup ? 'Back to sign in' : 'Use a setup or reset code'}
      </button>}
      <p className="text-xs font-normal text-slate-600">
        {firstAdmin ? 'Use the setup code supplied by the person running this server.' :
          change ? 'Changing your password signs you out on every device.' :
          'New here or forgot your password? Ask an administrator for a private one-time code.'}
      </p>
    </form>
  );
}
