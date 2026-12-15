/**
 * SLDM Kanban — Same-Origin HTTP API Client (Pure JavaScript)
 *
 * - Attaches `X-Requested-With` and per-session `X-CSRF-Token` on all mutating calls
 * - Parses structured server `{ error: { code, message, details } }` payloads
 * - Preserves `details.current` on `409 VERSION_CONFLICT` for non-destructive merge
 * - Emits a session-expired event on `401` or `403 INACTIVE_ACCOUNT` for instant lockout
 */

import { AUTH_CONSTANTS } from '../../shared/constants.js';
import { ERROR_CODES } from '../../shared/errors.js';

let activeCsrfToken = null;
const authFailureListeners = new Set();

export function setClientCsrfToken(token) {
  activeCsrfToken = typeof token === 'string' && token ? token : null;
}

export function getClientCsrfToken() {
  return activeCsrfToken;
}

/**
 * Registers a listener invoked whenever an API call fails due to a revoked,
 * expired, or deactivated session (`401` or `INACTIVE_ACCOUNT`).
 * @param {(err: ApiClientError) => void} listener
 * @returns {() => void}
 */
export function onSessionInvalidated(listener) {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

export class ApiClientError extends Error {
  constructor({ code, httpStatus, message, details = null, isNetworkError = false }) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code || ERROR_CODES.INTERNAL_ERROR;
    this.httpStatus = httpStatus || 0;
    this.details = details;
    this.isNetworkError = isNetworkError;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Core fetch wrapper communicating with `/api/*` and `/auth/*` on the same origin.
 * @param {string} path
 * @param {{
 *   method?: string,
 *   body?: any,
 *   query?: Record<string, any>,
 *   signal?: AbortSignal,
 *   suppressAuthRedirect?: boolean
 * }} [options]
 */
export async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(path, window.location.origin);

  if (options.query && typeof options.query === 'object') {
    for (const [key, val] of Object.entries(options.query)) {
      if (val !== undefined && val !== null && val !== '') {
        url.searchParams.set(key, String(val));
      }
    }
  }

  const headers = {
    Accept: 'application/json',
  };

  if (!SAFE_METHODS.has(method)) {
    headers[AUTH_CONSTANTS.REQUESTED_WITH_HEADER] = AUTH_CONSTANTS.REQUESTED_WITH_VALUE;
    if (activeCsrfToken) {
      headers[AUTH_CONSTANTS.CSRF_HEADER_NAME] = activeCsrfToken;
    }
  }

  let serializedBody;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    serializedBody = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(`${url.pathname}${url.search}`, {
      method,
      headers,
      body: serializedBody,
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (networkErr) {
    if (networkErr && networkErr.name === 'AbortError') {
      throw networkErr;
    }
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      httpStatus: 0,
      message: 'Connection interrupted. Your edits are still on screen — check your network and retry.',
      isNetworkError: true,
    });
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errObj = (payload && payload.error) || {};
    const apiErr = new ApiClientError({
      code: errObj.code || ERROR_CODES.INTERNAL_ERROR,
      httpStatus: response.status,
      message: errObj.message || `Request failed with status ${response.status}.`,
      details: errObj.details !== undefined ? errObj.details : null,
      isNetworkError: false,
    });

    if (
      !options.suppressAuthRedirect &&
      (response.status === 401 || apiErr.code === ERROR_CODES.INACTIVE_ACCOUNT)
    ) {
      setClientCsrfToken(null);
      for (const listener of authFailureListeners) {
        listener(apiErr);
      }
    }

    throw apiErr;
  }

  return payload;
}

export const authApi = Object.freeze({
  getConfig() {
    return apiRequest('/auth/config', { suppressAuthRedirect: true });
  },

  getMe() {
    return apiRequest('/api/me', { suppressAuthRedirect: true });
  },

  devLogin(email, displayName) {
    return apiRequest('/auth/dev-login', {
      method: 'POST',
      body: { email, ...(displayName ? { displayName } : {}) },
      suppressAuthRedirect: true,
    });
  },

  logout() {
    return apiRequest('/auth/logout', {
      method: 'POST',
      suppressAuthRedirect: true,
    });
  },
});

export const projectsApi = Object.freeze({
  list(includeArchived = true) {
    return apiRequest('/api/projects', {
      query: { includeArchived: includeArchived ? 'true' : 'false' },
    });
  },

  getById(projectId) {
    return apiRequest(`/api/projects/${encodeURIComponent(projectId)}`);
  },

  create(payload) {
    return apiRequest('/api/projects', {
      method: 'POST',
      body: payload,
    });
  },

  update(projectId, patch) {
    return apiRequest(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: patch,
    });
  },
});

export const peopleApi = Object.freeze({
  list() {
    return apiRequest('/api/people');
  },

  getOpenTasks(personId) {
    return apiRequest(`/api/people/${encodeURIComponent(personId)}/open-tasks`);
  },

  invite(payload) {
    return apiRequest('/api/people', {
      method: 'POST',
      body: payload,
    });
  },

  update(personId, patch) {
    return apiRequest(`/api/people/${encodeURIComponent(personId)}`, {
      method: 'PATCH',
      body: patch,
    });
  },
});

export const tasksApi = Object.freeze({
  listBoard(query, signal) {
    return apiRequest('/api/tasks', { query, signal });
  },

  getDetail(taskId, signal) {
    return apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, { signal });
  },

  create(payload) {
    return apiRequest('/api/tasks', {
      method: 'POST',
      body: payload,
    });
  },

  update(taskId, patch) {
    return apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: patch,
    });
  },
});
