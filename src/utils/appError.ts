export type ErrorCode =
  | "VALIDATION_ERROR"
  | "BUSINESS_RULE_VIOLATION"
  | "UNAUTHORIZED"
  | "INVALID_PIN"
  | "MFA_REQUIRED"
  | "DEVICE_REVOKED"
  | "ACCOUNT_DISABLED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "POS_BRANCH_LOCKED"
  | "OWNER_DEVICE_LIMIT_REACHED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
