import { Router } from "express";
import db from "../db.js";
import { notFound } from "../lib/httpError.js";
import { toClientReport } from "./reports.js";

/* Unauthenticated view-only access for shared report links
   (https://cleanproof.app/r/<publicId> fetches this). */
const router = Router();

/* GET /api/public/reports/:publicId */
router.get("/reports/:publicId", (req, res, next) => {
  try {
    const row = db.prepare("SELECT * FROM reports WHERE public_id = ?").get(req.params.publicId);
    if (!row || !row.public_enabled) throw notFound("This report is not available");

    const owner = db.prepare("SELECT plan, accent FROM users WHERE id = ?").get(row.user_id);
    const report = toClientReport(row);
    // The share page needs the owner's branding, but never their identity.
    res.json({ report, branding: { plan: owner?.plan || "free", accent: owner?.accent || "#0b7a75" } });
  } catch (err) {
    next(err);
  }
});

export default router;
