/**
 * SLDM Kanban — Canonical Application Errors & Error Envelope Codes
 * Shared between API responses and React client error handling.
 */

export const ERROR_CODES = Object.freeze({
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  CSRF_INVALID: 'CSRF_INVALID',
  UNINVITED_ACCOUNT: 'UNINVITED_ACCOUNT',
  INACTIVE_ACCOUNT: 'INACTIVE_ACCOUNT',
  IDENTITY_MISMATCH: 'IDENTITY_MISMATCH',
  HOSTED_DOMAIN_DENIED: 'HOSTED_DOMAIN_DENIED',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  DUPLICATE_EMAIL: 'DUPLICATE_EMAIL',
  LAST_ADMIN_PROTECTED: 'LAST_ADMIN_PROTECTED',
  OPEN_TASKS_REQUIRE_TRIAGE: 'OPEN_TASKS_REQUIRE_TRIAGE',
  PROJECT_ARCHIVED: 'PROJECT_ARCHIVED',
  ASSIGNEE_REQUIRED: 'ASSIGNEE_REQUIRED',
  ASSIGNEE_INACTIVE: 'ASSIGNEE_INACTIVE',
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  IDEMPOTENCY_MISMATCH: 'IDEMPOTENCY_MISMATCH',
  OAUTH_STATE_INVALID: 'OAUTH_STATE_INVALID',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

export class AppError extends Error {
  /**
   * @param {string} code - Canonical error code from ERROR_CODES
   * @param {number} httpStatus - HTTP status code (400, 401, 403, 404, 409, 422, 500)
   * @param {string} message - Clear human-readable error message
   * @param {object|null} [details=null] - Structured metadata (e.g. current record on 409)
   */
  constructor(code, httpStatus, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details !== null ? { details: this.details } : {}),
      },
    };
  }
}

export const Errors = Object.freeze({
  unauthorized(message = 'Authentication required. Please sign in.') {
    return new AppError(ERROR_CODES.UNAUTHORIZED, 401, message);
  },

  forbidden(message = 'You do not have permission to perform this action.') {
    return new AppError(ERROR_CODES.FORBIDDEN, 403, message);
  },

  csrfInvalid(message = 'Security verification failed. Refresh the page and try again.') {
    return new AppError(ERROR_CODES.CSRF_INVALID, 403, message);
  },

  uninvitedAccount(email) {
    return new AppError(
      ERROR_CODES.UNINVITED_ACCOUNT,
      403,
      `No workspace invitation exists for ${email}. Ask an SLDM admin to add your work email.`,
      { email }
    );
  },

  inactiveAccount(email) {
    return new AppError(
      ERROR_CODES.INACTIVE_ACCOUNT,
      403,
      `Access for ${email} has been deactivated. Contact an SLDM admin if you need access restored.`,
      { email }
    );
  },

  hostedDomainDenied(domain) {
    return new AppError(
      ERROR_CODES.HOSTED_DOMAIN_DENIED,
      403,
      `Sign-in is restricted to verified @${domain} work accounts.`,
      { requiredDomain: domain }
    );
  },

  notFound(entity = 'Record') {
    return new AppError(ERROR_CODES.NOT_FOUND, 404, `${entity} was not found.`);
  },

  validation(message, fieldErrors = null) {
    return new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      422,
      message,
      fieldErrors ? { fields: fieldErrors } : null
    );
  },

  duplicateEmail(email) {
    return new AppError(
      ERROR_CODES.DUPLICATE_EMAIL,
      409,
      `A person with email ${email} already exists in this workspace.`,
      { email }
    );
  },

  lastAdminProtected() {
    return new AppError(
      ERROR_CODES.LAST_ADMIN_PROTECTED,
      409,
      'SLDM Kanban requires at least one active Admin at all times.'
    );
  },

  openTasksRequireTriage(openTasksSummary) {
    return new AppError(
      ERROR_CODES.OPEN_TASKS_REQUIRE_TRIAGE,
      409,
      'This teammate owns open tasks. Choose whether to reassign them or return In Progress tasks to Pending before deactivating.',
      openTasksSummary
    );
  },

  projectArchived(message = 'This project is archived and read-only. Restore it to make changes.') {
    return new AppError(ERROR_CODES.PROJECT_ARCHIVED, 409, message);
  },

  assigneeRequired() {
    return new AppError(
      ERROR_CODES.ASSIGNEE_REQUIRED,
      422,
      'Moving a task to In Progress requires an active assignee.'
    );
  },

  assigneeInactive() {
    return new AppError(
      ERROR_CODES.ASSIGNEE_INACTIVE,
      422,
      'Tasks can only be assigned to or worked on by an active workspace member.'
    );
  },

  versionConflict(currentTask) {
    return new AppError(
      ERROR_CODES.VERSION_CONFLICT,
      409,
      'Another teammate updated this card while you were editing. Review the latest version before reapplying your changes.',
      { current: currentTask }
    );
  },

  idempotencyMismatch(taskId) {
    return new AppError(
      ERROR_CODES.IDEMPOTENCY_MISMATCH,
      409,
      'A task with this client ID already exists with different field values.',
      { taskId }
    );
  },

  oauthStateInvalid(message = 'Sign-in session expired or state verification failed. Please try signing in again.') {
    return new AppError(ERROR_CODES.OAUTH_STATE_INVALID, 400, message);
  },
});
