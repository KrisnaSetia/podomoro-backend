import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pgClient } from "./config/db";
import { corsOrigins } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { AppError } from "./utils/appError";
import { sendSuccess } from "./utils/response";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(
          new AppError(
            403,
            "FORBIDDEN",
            "Origin is not permitted by the CORS policy",
          ),
        );
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Device-Token"],
    }),
  );

  app.use(express.json({ limit: "1mb" }));

  app.get("/api/v1/health", async (_req, res) => {
    await pgClient`SELECT 1`;
    sendSuccess(res, {
      status: "ok",
      db: "connected",
      timestamp: new Date().toISOString(),
    });
  });

  /*
   ROUTE FOR EACH FEATURE WILL BE LIST IN HERE
  */

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
