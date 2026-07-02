import { Router } from "express";
import db from "../db.js";
import config from "../config.js";
import { requireAuth } from "../middleware/auth.js";
import { badRequest, forbidden, notFound } from "../lib/httpError.js";
import { uid, publicId } from "../lib/ids.js";
import { sanitizeReport } from "../lib/validate.js";

const router = Router();
router.use(requireAuth);

/* Rebuild the document shape the frontend uses from a DB row. */
export function toClientReport(row) {
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status: row.status,
    publicEnabled: !!row.public_enabled,
    publicId: row.public_id,
    ...JSON.parse(row.data),
  };
}

function getOwnedReport(userId, id) {
  const row = db.prepare("SELECT * FROM reports WHERE id = ? AND user_id = ?").get(id, userId);
  if (!row) throw notFound("Report not found");
  return row;
}

function reportsThisMonth(userId) {
  const now = new Date();
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  return db.prepare("SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND created_at >= ?").get(userId, monthStart).n;
}

/* GET /api/reports — newest first. Pass ?summary=1 to omit the heavy
   photo/room payload (handy for list screens). */
router.get("/", (req, res) => {
  const rows = db.prepare("SELECT * FROM reports WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
  let reports = rows.map(toClientReport);
  if (req.query.summary === "1") {
    reports = reports.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      status: r.status,
      publicEnabled: r.publicEnabled,
      publicId: r.publicId,
      property: { ...r.property, logo: r.property.logo ? true : "" },
      roomCount: r.rooms.length,
      taskCount: r.rooms.reduce((n, rm) => n + rm.tasks.filter((t) => t.done).length, 0),
      issueCount: r.issues.length,
      hasUrgentIssue: r.issues.some((i) => i.severity === "urgent"),
    }));
  }
  res.json({ reports, usage: { reportsThisMonth: reportsThisMonth(req.user.id), limit: req.user.plan === "free" ? config.freeReportsPerMonth : null } });
});

/* POST /api/reports — create from the wizard document.
   Enforces the Free plan limit server-side. */
router.post("/", (req, res, next) => {
  try {
    if (req.user.plan === "free" && reportsThisMonth(req.user.id) >= config.freeReportsPerMonth) {
      throw forbidden("report_limit", `Free plan allows ${config.freeReportsPerMonth} reports per month. Upgrade to Professional for unlimited reports.`);
    }
    const doc = sanitizeReport(req.body);
    const now = Date.now();
    const row = {
      id: uid("rep"),
      user_id: req.user.id,
      public_id: publicId(),
      public_enabled: req.body?.publicEnabled === true ? 1 : 0,
      status: doc.status,
      created_at: now,
      updated_at: now,
    };
    const { status, ...data } = doc;
    db.prepare(
      "INSERT INTO reports (id, user_id, public_id, public_enabled, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(row.id, row.user_id, row.public_id, row.public_enabled, row.status, JSON.stringify(data), row.created_at, row.updated_at);

    res.status(201).json({ report: toClientReport({ ...row, data: JSON.stringify(data) }) });
  } catch (err) {
    next(err);
  }
});

/* GET /api/reports/:id */
router.get("/:id", (req, res, next) => {
  try {
    res.json({ report: toClientReport(getOwnedReport(req.user.id, req.params.id)) });
  } catch (err) {
    next(err);
  }
});

/* PUT /api/reports/:id — full update of the report document. */
router.put("/:id", (req, res, next) => {
  try {
    const row = getOwnedReport(req.user.id, req.params.id);
    const doc = sanitizeReport(req.body);
    const publicEnabled = req.body?.publicEnabled === undefined ? row.public_enabled : req.body.publicEnabled === true ? 1 : 0;
    const { status, ...data } = doc;
    const updated_at = Date.now();
    db.prepare("UPDATE reports SET public_enabled = ?, status = ?, data = ?, updated_at = ? WHERE id = ?")
      .run(publicEnabled, status, JSON.stringify(data), updated_at, row.id);
    res.json({ report: toClientReport({ ...row, public_enabled: publicEnabled, status, data: JSON.stringify(data), updated_at }) });
  } catch (err) {
    next(err);
  }
});

/* PATCH /api/reports/:id/sharing — { enabled } toggles the public link
   without resending the whole document. */
router.patch("/:id/sharing", (req, res, next) => {
  try {
    const row = getOwnedReport(req.user.id, req.params.id);
    if (typeof req.body?.enabled !== "boolean") throw badRequest("invalid_body", "Body must include { enabled: boolean }");
    const enabled = req.body.enabled ? 1 : 0;
    db.prepare("UPDATE reports SET public_enabled = ?, updated_at = ? WHERE id = ?").run(enabled, Date.now(), row.id);
    res.json({ publicEnabled: !!enabled, publicId: row.public_id });
  } catch (err) {
    next(err);
  }
});

/* DELETE /api/reports/:id */
router.delete("/:id", (req, res, next) => {
  try {
    const row = getOwnedReport(req.user.id, req.params.id);
    db.prepare("DELETE FROM reports WHERE id = ?").run(row.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
