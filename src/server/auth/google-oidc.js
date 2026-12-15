/**
 * SLDM Kanban — Google Workspace OpenID Connect (OIDC) + PKCE Service
 *
 * Implements Blueprint Section 3 & Section 5:
 * - Server-generated & hashed OAuth `state` + PKCE S256 `code_verifier`
 * - Server-side token exchange and JWKS signature verification (`jose`)
 * - Strict verification of `email_verified === true`
 * - Server-side enforcement of Google Workspace `hd` (hosted domain) when configured
 */

import { createRemoteJWKSet, jwtVerify } from 'jose';
import { AUTH_CONSTANTS } from '../../shared/constants.js';
import { AppError, ERROR_CODES, Errors } from '../../shared/errors.js';
import { normalizeEmail } from '../../shared/validators.js';
import { utcNowIso } from '../db/client.js';
import { purgeExpiredAuthArtifacts } from '../db/repositories/sessions.repo.js';
import {
  generateOpaqueToken,
  pkceCodeChallengeS256,
  sha256Hex,
} from './crypto.js';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const googleJwks = createRemoteJWKSet(GOOGLE_JWKS_URL);

/**
 * Ensures post-login redirect paths remain strictly relative to our own origin
 * (prevents open-redirect attacks via //attacker.com or https://attacker.com).
 * @param {unknown} rawReturnTo
 * @returns {string}
 */
export function sanitizeReturnToPath(rawReturnTo) {
  if (typeof rawReturnTo !== 'string') return '/';
  const trimmed = rawReturnTo.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  if (trimmed.length > 500 || /[\r\n\t]/.test(trimmed)) return '/';
  const target = new URL(trimmed, 'https://workspace.invalid');
  if (!['/', '/people', '/projects'].includes(target.pathname)) return '/';
  return target.pathname + target.search;
}

/**
 * Initiates a Google OIDC login flow: persists hashed state + PKCE verifier
 * in `oauth_states` and returns the Google authorization redirect URL.
 * @param {object} db
 * @param {object} env
 * @param {string} [rawReturnTo='/']
 * @returns {Promise<string>}
 */
export async function createGoogleAuthorizationUrl(db, env, rawReturnTo = '/') {
  if (!env.googleConfigured) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      503,
      'Google Workspace OIDC credentials are not configured on this server.'
    );
  }

  await purgeExpiredAuthArtifacts(db);

  const rawState = generateOpaqueToken(32);
  const stateDigest = await sha256Hex(rawState);
  const codeVerifier = generateOpaqueToken(48); // 64 base64url chars (RFC 7636 valid)
  const codeChallenge = await pkceCodeChallengeS256(codeVerifier);
  const returnTo = sanitizeReturnToPath(rawReturnTo);

  const now = utcNowIso();
  const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS).toISOString();

  await db
    .prepare(
      `INSERT INTO oauth_states (state_digest, code_verifier, return_to, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(stateDigest, codeVerifier, returnTo, now, expiresAt)
    .run();

  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set('client_id', env.googleClientId);
  authUrl.searchParams.set('redirect_uri', env.googleRedirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', rawState);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  if (env.googleAllowedHd) {
    authUrl.searchParams.set('hd', env.googleAllowedHd);
  }

  return authUrl.toString();
}

/**
 * Consumes the one-time OAuth state, exchanges the authorization code with PKCE,
 * cryptographically validates the Google ID token, and enforces `email_verified` & `hd`.
 * @param {object} db
 * @param {object} env
 * @param {{ code?: string|null, state?: string|null, error?: string|null }} callbackParams
 */
export async function verifyGoogleCallback(db, env, callbackParams) {
  if (callbackParams.error) {
    throw Errors.oauthStateInvalid(`Google sign-in was cancelled or denied (${callbackParams.error}).`);
  }

  const { code, state } = callbackParams;
  if (!code || !state || typeof code !== 'string' || typeof state !== 'string') {
    throw Errors.oauthStateInvalid('Missing OAuth authorization code or state parameter.');
  }

  const stateDigest = await sha256Hex(state);
  const now = utcNowIso();

  const storedState = await db
    .prepare('DELETE FROM oauth_states WHERE state_digest = ? RETURNING code_verifier, return_to, expires_at')
    .bind(stateDigest)
    .first();

  if (!storedState || storedState.expires_at <= now) {
    throw Errors.oauthStateInvalid();
  }

  // Exchange authorization code + PKCE code_verifier at Google's token endpoint
  const tokenBody = new URLSearchParams({
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    code,
    code_verifier: storedState.code_verifier,
    grant_type: 'authorization_code',
    redirect_uri: env.googleRedirectUri,
  });

  const tokenResp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    },
    body: tokenBody.toString(),
    signal: AbortSignal.timeout(10000),
  });

  if (!tokenResp.ok) {
    throw Errors.oauthStateInvalid('Failed to exchange authorization code with Google.');
  }

  const tokenJson = await tokenResp.json();
  if (!tokenJson || typeof tokenJson.id_token !== 'string') {
    throw Errors.oauthStateInvalid('Google token response did not include an id_token.');
  }

  let verifiedPayload;
  try {
    const { payload } = await jwtVerify(tokenJson.id_token, googleJwks, {
      issuer: [...AUTH_CONSTANTS.GOOGLE_ISSUERS],
      audience: env.googleClientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub'],
    });
    verifiedPayload = payload;
  } catch {
    throw Errors.oauthStateInvalid('Google ID token signature or audience verification failed.');
  }

  if (!verifiedPayload.sub || typeof verifiedPayload.sub !== 'string') {
    throw Errors.oauthStateInvalid('Google ID token is missing subject identifier.');
  }

  if (verifiedPayload.email_verified !== true) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      'Your Google account email address is not verified.'
    );
  }

  const email = normalizeEmail(verifiedPayload.email);
  if (!email) {
    throw Errors.oauthStateInvalid('Google ID token did not contain a valid email claim.');
  }

  // Enforce hosted-domain claim server-side if configured (e.g. GOOGLE_ALLOWED_HD=sldm.co)
  if (env.googleAllowedHd) {
    const tokenHd = typeof verifiedPayload.hd === 'string' ? verifiedPayload.hd.toLowerCase() : '';
    if (tokenHd !== env.googleAllowedHd) {
      throw Errors.hostedDomainDenied(env.googleAllowedHd);
    }
  }

  const displayName =
    typeof verifiedPayload.name === 'string' && verifiedPayload.name.trim()
      ? verifiedPayload.name.trim().slice(0, 120)
      : email.split('@')[0];

  // Canonicalize Google's issuer string so `UNIQUE(provider_issuer, provider_subject)` stays uniform
  return {
    issuer: 'https://accounts.google.com',
    subject: verifiedPayload.sub,
    email,
    displayName,
    returnTo: sanitizeReturnToPath(storedState.return_to),
  };
}
