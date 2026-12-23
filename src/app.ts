import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pgClient } from "./config/db";
import { corsOrigins } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { globalRateLimiter } from "./middlewares/rateLimiter";
import { authRouter } from "./modules/auth/auth.routes";
import { devicesRouter } from "./modules/devices/devices.routes";
import { posLocksRouter } from "./modules/pos/posLocks.routes";
import { AppError } from "./utils/appError";
import { sendSuccess } from "./utils/response";
import { requestLogger } from "./middlewares/requestLogger";
import {
  categoriesRouter,
  productsRouter,
} from "./modules/catalog/catalog.routes";
import {
  stockMovementsRouter,
  stocksRouter,
  stockTransfersRouter,
} from "./modules/inventory/inventory.routes";
import {
  customersRouter,
  supplierCompaniesRouter,
  suppliersRouter,
} from "./modules/partners/partners.routes";
import {
  branchesRouter,
  storeRouter,
  storesRouter,
} from "./modules/stores/stores.routes";
import { uploadsRouter } from "./modules/uploads/uploads.routes";
import { usersRouter } from "./modules/users/users.routes";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(requestLogger);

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
  app.use("/api/v1", globalRateLimiter);

  app.get("/api/v1/health", async (_req, res) => {
    await pgClient`SELECT 1`;
    sendSuccess(res, {
      status: "ok",
      db: "connected",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/devices", devicesRouter);
  app.use("/api/v1/pos", posLocksRouter);
  app.use("/api/v1/stores", storesRouter);
  app.use("/api/v1/store", storeRouter);
  app.use("/api/v1/branches", branchesRouter);
  app.use("/api/v1/users", usersRouter);
  app.use("/api/v1/uploads", uploadsRouter);
  app.use("/api/v1/supplier-companies", supplierCompaniesRouter);
  app.use("/api/v1/suppliers", suppliersRouter);
  app.use("/api/v1/customers", customersRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/products", productsRouter);
  app.use("/api/v1/stocks", stocksRouter);
  app.use("/api/v1/stock-movements", stockMovementsRouter);
  app.use("/api/v1/stock-transfers", stockTransfersRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
