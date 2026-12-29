import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env";
import { AppError } from "../utils/appError";
import { sendError } from "../utils/response";

export function notFoundHandler(_req: Request, res: Response): Response {
  return sendError(res, 404, "NOT_FOUND", "Endpoint tidak ditemukan.");
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): Response {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.map(String).join("."),
      message: issue.message,
    }));
    return sendError(res, 400, "VALIDATION_ERROR", "Invalid Input", details);
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    return sendError(
      res,
      400,
      "VALIDATION_ERROR",
      "Invalid JSON format on request body",
    );
  }

  // Driver errors can contain SQL, parameters and personal data.
  if (env.NODE_ENV === "production") {
    console.error("[UnhandledError]", { requestId: req.requestId });
  } else {
    console.error("[UnhandledError]", { requestId: req.requestId, err });
  }

  const devDetails =
    env.NODE_ENV !== "production" && err instanceof Error
      ? { message: err.message }
      : undefined;

  return sendError(
    res,
    500,
    "INTERNAL_ERROR",
    "Error occured on the server",
    devDetails,
  );
}
