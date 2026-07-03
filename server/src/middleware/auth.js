import jwt from "jsonwebtoken";
import config from "../config.js";
import db from "../db.js";
import { unauthorized } from "../lib/httpError.js";

export function signToken(user) {
  return jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

/* Attaches req.user (full DB row, minus password hash) or 401s. */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return next(unauthorized());

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return next(unauthorized("Invalid or expired token"));
  }

  const user = db.prepare("SELECT id, email, name, company, plan, accent, created_at FROM users WHERE id = ?").get(payload.sub);
  if (!user) return next(unauthorized("Account no longer exists"));

  req.user = user;
  next();
}
