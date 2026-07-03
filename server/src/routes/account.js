import { Router } from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { badRequest, forbidden } from "../lib/httpError.js";
import { HEX_COLOR_RE } from "../lib/validate.js";

const router = Router();
router.use(requireAuth);

/* GET /api/me */
router.get("/", (req, res) => {
  res.json({ user: req.user });
});

/* PATCH /api/me — { name?, company?, accent? }
   Custom report colours are a Professional feature. */
router.patch("/", (req, res, next) => {
  try {
    const { name, company, accent } = req.body || {};
    const updates = { ...req.user };

    if (name !== undefined) updates.name = String(name).slice(0, 120).trim();
    if (company !== undefined) updates.company = String(company).slice(0, 120).trim();
    if (accent !== undefined) {
      if (req.user.plan !== "pro") throw forbidden("pro_required", "Custom report colours require the Professional plan");
      if (!HEX_COLOR_RE.test(accent)) throw badRequest("invalid_accent", "Accent must be a hex colour like #0b7a75");
      updates.accent = accent.toLowerCase();
    }

    db.prepare("UPDATE users SET name = ?, company = ?, accent = ? WHERE id = ?")
      .run(updates.name, updates.company, updates.accent, req.user.id);
    res.json({ user: { ...req.user, name: updates.name, company: updates.company, accent: updates.accent } });
  } catch (err) {
    next(err);
  }
});

/* DELETE /api/me — permanently removes the account and all its data
   (reports, saved properties, reset tokens cascade via foreign keys). */
router.delete("/", (req, res) => {
  db.prepare("DELETE FROM users WHERE id = ?").run(req.user.id);
  res.json({ ok: true });
});

export default router;
