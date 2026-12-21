import { PasswordForm } from '../components/ui/PasswordForm.jsx';
import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Lock, ShieldCheck, Terminal } from 'lucide-react';
import { authApi } from '../lib/api-client.js';
export function LoginPage({
  searchParams,
  returnTo = '/',
  sessionNotice = null,
  onClearSessionNotice,
  onDevLoginSuccess,
}) {
  const [authConfig, setAuthConfig] = useState(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(true);
  const [customDevEmail, setCustomDevEmail] = useState('');
  const [isSubmittingDev, setIsSubmittingDev] = useState(false);
  const [loginError, setLoginError] = useState(null);

  const messages = {
    UNINVITED_ACCOUNT: 'Ask an admin to invite your work email.',
    INACTIVE_ACCOUNT: 'Your workspace account is inactive. Contact an admin.',
    HOSTED_DOMAIN_DENIED: 'Use an invited work email.',
    IDENTITY_MISMATCH: 'Contact an admin to confirm your linked work account.',
  };
  const code = searchParams?.get('authError');
  const oauthErrorCode = Object.hasOwn(messages, code) ? code : null;
  const oauthErrorMessage = code ? messages[oauthErrorCode] || 'Sign-in failed. Please try again.' : null;

  useEffect(() => {
    let cancelled = false;
    setIsLoadingConfig(true);
    authApi
      .getConfig()
      .then((cfg) => {
        if (!cancelled) {
          setAuthConfig(cfg);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoginError(err.message || 'Unable to reach workspace authentication service.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingConfig(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleGoogleLogin = () => {
    const target = `/auth/google/login?returnTo=${encodeURIComponent(returnTo || '/')}`;
    window.location.assign(target);
  };

  const handleDevSignIn = async (email) => {
    if (!email) return;
    setIsSubmittingDev(true);
    setLoginError(null);
    if (typeof onClearSessionNotice === 'function') {
      onClearSessionNotice();
    }
    try {
      await onDevLoginSuccess(email);
    } catch (err) {
      setLoginError(err.message || 'Sign-in denied.');
    } finally {
      setIsSubmittingDev(false);
    }
  };

  const bannerMessage = loginError || oauthErrorMessage || sessionNotice;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">
        {/* Brand Identity */}
        <div className="text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold tracking-tight text-white shadow-md">
            SL
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-900">
            SLDM Kanban
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Private work board for Websites, Marketing, and in-house SEO
          </p>
        </div>

        {/* Main Sign-In Card */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          {bannerMessage ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-950"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                {oauthErrorCode ? (
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-700">
                    {oauthErrorCode}
                  </p>
                ) : null}
                <p className="mt-0.5 leading-relaxed">{bannerMessage}</p>
              </div>
            </div>
          ) : null}

          {isLoadingConfig ? (
            <div className="space-y-3 py-3">
              <div className="h-10 w-full animate-pulse rounded-lg bg-slate-100" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
            </div>
          ) : authConfig?.passwordMode ? (
            <PasswordForm firstAdmin={authConfig.firstAdmin} />
          ) : authConfig?.googleConfigured ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <ShieldCheck className="h-4 w-4" />
                Continue with Google Workspace
              </button>

              <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>
                  Access requires an active SLDM workspace invitation
                  {authConfig?.allowedHostedDomain
                    ? ` and a verified @${authConfig.allowedHostedDomain} work account`
                    : ''}
                  . First-time sign-in claims your pending invitation automatically.
                </span>
              </div>
            </div>
          ) : authConfig?.devAuthEnabled ? null : (
            <p className="text-sm text-slate-700">
              Sign-in is unavailable. Check that the Kanban server is running and reload the page.
            </p>
          )}
        </div>

        {/* Local Development Only Sign-In Helper (Never rendered in staging/production) */}
        {authConfig?.devAuthEnabled ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Terminal className="h-4 w-4 text-blue-600" />
              Test Sign-In
              <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-700">
                ENVIRONMENT=test
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Exercises the real server-side invitation binding, HttpOnly session digest cookie,
              and deactivated/uninvited rejection logic locally.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDevSignIn(customDevEmail.trim());
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="email"
                value={customDevEmail}
                onChange={(e) => setCustomDevEmail(e.target.value)}
                placeholder="Test account email"
                aria-label="Local development sign-in email"
                className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={isSubmittingDev || !customDevEmail.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                Sign in
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
