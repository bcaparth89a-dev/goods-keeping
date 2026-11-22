export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(message: string, statusCode: number = 500, code: string = "INTERNAL_SERVER_ERROR", details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = "Authentication required. Please sign in.") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class ForbiddenTenantError extends AppError {
  constructor(message: string = "Access denied: Unauthorized tenant boundary or insufficient permissions.") {
    super(message, 403, "FORBIDDEN_TENANT_ACCESS");
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = "Access forbidden. Insufficient permissions.") {
    super(message, 403, "FORBIDDEN");
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string = "Resource") {
    super(`${resource} not found.`, 404, "NOT_FOUND");
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 422, "VALIDATION_ERROR", details);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, "CONFLICT");
  }
}

