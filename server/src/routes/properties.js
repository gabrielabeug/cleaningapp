import { Router } from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { forbidden, notFound } from "../lib/httpError.js";
import { uid } from "../lib/ids.js";
import { sanitizeProperty } from "../lib/validate.js";

/* Saved property templates — a Professional-plan feature. */
const router = Router();
router.use(requireAuth);
router.use((req, res, next) => {
  if (req.user.plan !== "pro") return next(forbidden("pro_required", "Saved properties require the Professional plan"));
  next();
});

const toClient = (row) => ({ id: row.id, createdAt: row.created_at, ...JSON.parse(row.data) });

/* GET /api/properties */
router.get("/", (req, res) => {
  const rows = db.prepare("SELECT * FROM properties WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
  res.json({ properties: rows.map(toClient) });
});

/* POST /api/properties — { name, client?, type?, defaultRooms? } */
router.post("/", (req, res, next) => {
  try {
    const data = sanitizeProperty(req.body);
    const row = { id: uid("prop"), user_id: req.user.id, data: JSON.stringify(data), created_at: Date.now() };
    db.prepare("INSERT INTO properties (id, user_id, data, created_at) VALUES (?, ?, ?, ?)")
      .run(row.id, row.user_id, row.data, row.created_at);
    res.status(201).json({ property: toClient(row) });
  } catch (err) {
    next(err);
  }
});

/* DELETE /api/properties/:id */
router.delete("/:id", (req, res, next) => {
  try {
    const row = db.prepare("SELECT id FROM properties WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
    if (!row) throw notFound("Property not found");
    db.prepare("DELETE FROM properties WHERE id = ?").run(row.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
