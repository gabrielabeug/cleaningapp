import { Router } from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/auth.js";

/* Billing — placeholder implementation.
 *
 * In production this should be replaced with Stripe:
 *   POST /api/billing/checkout  -> stripe.checkout.sessions.create({ mode: "subscription", ... })
 *   POST /api/billing/portal    -> stripe.billingPortal.sessions.create(...)
 *   POST /api/billing/webhook   -> verify signature, set plan on
 *                                  customer.subscription.created/updated/deleted
 *
 * Until Stripe keys are configured, these endpoints toggle the plan directly
 * so the full Professional flow can be exercised end to end.
 */
const router = Router();
router.use(requireAuth);

function setPlan(userId, plan) {
  db.prepare("UPDATE users SET plan = ? WHERE id = ?").run(plan, userId);
}

/* POST /api/billing/upgrade */
router.post("/upgrade", (req, res) => {
  setPlan(req.user.id, "pro");
  res.json({ user: { ...req.user, plan: "pro" }, note: "Stub upgrade — wire up Stripe Checkout before launch." });
});

/* POST /api/billing/downgrade */
router.post("/downgrade", (req, res) => {
  setPlan(req.user.id, "free");
  res.json({ user: { ...req.user, plan: "free" } });
});

export default router;
