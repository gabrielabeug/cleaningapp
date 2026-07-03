import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import db from "../db.js";
import config from "../config.js";
import { signToken } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { badRequest, unauthorized } from "../lib/httpError.js";
import { uid } from "../lib/ids.js";
import { EMAIL_RE } from "../lib/validate.js";

const router = Router();
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: config.env === "test" ? 10_000 : 30 }));

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, company: u.company, plan: u.plan, accent: u.accent });

/* POST /api/auth/signup — { name?, email, company?, password } */
router.post("/signup", async (req, res, next) => {
  try {
    const { name = "", email = "", company = "", password = "" } = req.body || {};
    if (!EMAIL_RE.test(email)) throw badRequest("invalid_email", "A valid email address is required");
    if (typeof password !== "string" || password.length < 8) {
      throw badRequest("weak_password", "Password must be at least 8 characters");
    }
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email.trim());
    if (existing) throw badRequest("email_taken", "An account with this email already exists");

    const user = {
      id: uid("usr"),
      email: email.trim(),
      name: String(name).slice(0, 120).trim() || email.split("@")[0],
      company: String(company).slice(0, 120).trim(),
      plan: "free",
      accent: "#0b7a75",
      created_at: Date.now(),
    };
    const password_hash = await bcrypt.hash(password, 10);
    db.prepare(
      "INSERT INTO users (id, email, password_hash, name, company, plan, accent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(user.id, user.email, password_hash, user.name, user.company, user.plan, user.accent, user.created_at);

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

/* POST /api/auth/login — { email, password } */
router.post("/login", async (req, res, next) => {
  try {
    const { email = "", password = "" } = req.body || {};
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(String(email).trim());
    const ok = user && (await bcrypt.compare(String(password), user.password_hash));
    if (!ok) throw unauthorized("Incorrect email or password");
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

/* POST /api/auth/forgot-password — { email }
   Always returns 200 so the endpoint can't be used to probe for accounts.
   There is no email service wired up yet, so the reset token is logged
   server-side (and returned in the body outside production for testing). */
router.post("/forgot-password", (req, res, next) => {
  try {
    const { email = "" } = req.body || {};
    if (!EMAIL_RE.test(email)) throw badRequest("invalid_email", "A valid email address is required");

    const user = db.prepare("SELECT id, email FROM users WHERE email = ?").get(email.trim());
    let debugToken;
    if (user) {
      const token = crypto.randomBytes(32).toString("base64url");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(user.id);
      db.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
        tokenHash, user.id, Date.now() + 60 * 60 * 1000
      );
      // TODO: send via a real email provider (Resend/Postmark/SES).
      console.log(`[auth] Password reset token for ${user.email}: ${token}`);
      if (config.env !== "production") debugToken = token;
    }
    res.json({ ok: true, message: "If that account exists, a reset link has been sent.", ...(debugToken ? { debugToken } : {}) });
  } catch (err) {
    next(err);
  }
});

/* POST /api/auth/reset-password — { token, password } */
router.post("/reset-password", async (req, res, next) => {
  try {
    const { token = "", password = "" } = req.body || {};
    if (typeof password !== "string" || password.length < 8) {
      throw badRequest("weak_password", "Password must be at least 8 characters");
    }
    const tokenHash = crypto.createHash("sha256").update(String(token)).digest("hex");
    const row = db.prepare("SELECT * FROM password_resets WHERE token_hash = ?").get(tokenHash);
    if (!row || row.expires_at < Date.now()) throw badRequest("invalid_token", "Reset link is invalid or has expired");

    const password_hash = await bcrypt.hash(password, 10);
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(password_hash, row.user_id);
    db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(row.user_id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
