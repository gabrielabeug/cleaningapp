import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const config = {
  port: Number(process.env.PORT || 4000),
  // SQLite file lives in server/data/ by default; ":memory:" is used by tests.
  dbFile: process.env.DB_FILE || path.join(__dirname, "..", "data", "cleanproof.db"),
  jwtSecret: process.env.JWT_SECRET || "",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "30d",
  corsOrigin: process.env.CORS_ORIGIN || "*",
  // Reports embed compressed data-URL photos, so the JSON body limit is generous.
  jsonBodyLimit: process.env.JSON_BODY_LIMIT || "30mb",
  freeReportsPerMonth: Number(process.env.FREE_REPORTS_PER_MONTH || 3),
  env: process.env.NODE_ENV || "development",
};

if (!config.jwtSecret) {
  if (config.env === "production") {
    throw new Error("JWT_SECRET must be set in production");
  }
  config.jwtSecret = "cleanproof-dev-secret-do-not-use-in-production";
  if (config.env !== "test") {
    console.warn("[config] JWT_SECRET not set — using an insecure development secret.");
  }
}

export default config;
