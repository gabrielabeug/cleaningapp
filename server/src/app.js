import express from "express";
import cors from "cors";
import config from "./config.js";
import { HttpError } from "./lib/httpError.js";
import authRoutes from "./routes/auth.js";
import accountRoutes from "./routes/account.js";
import reportRoutes from "./routes/reports.js";
import propertyRoutes from "./routes/properties.js";
import publicRoutes from "./routes/public.js";
import billingRoutes from "./routes/billing.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(cors({ origin: config.corsOrigin === "*" ? true : config.corsOrigin.split(",") }));
  app.use(express.json({ limit: config.jsonBodyLimit }));

  app.get("/health", (req, res) => res.json({ ok: true, service: "cleanproof-api" }));

  app.use("/api/auth", authRoutes);
  app.use("/api/me", accountRoutes);
  app.use("/api/reports", reportRoutes);
  app.use("/api/properties", propertyRoutes);
  app.use("/api/public", publicRoutes);
  app.use("/api/billing", billingRoutes);

  app.use((req, res) => res.status(404).json({ error: { code: "not_found", message: "Route not found" } }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: { code: "payload_too_large", message: `Request exceeds the ${config.jsonBodyLimit} limit` } });
    }
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: { code: "invalid_json", message: "Request body is not valid JSON" } });
    }
    console.error(err);
    res.status(500).json({ error: { code: "internal", message: "Something went wrong" } });
  });

  return app;
}
