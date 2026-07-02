import { test, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.DB_FILE = ":memory:";
process.env.JWT_SECRET = "test-secret";

const { createApp } = await import("../src/app.js");

let server, base;
before(async () => {
  const app = createApp();
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const api = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

const sampleReport = (name = "Marina Loft, 14 Passeig del Mar") => ({
  status: "complete",
  property: {
    name, client: "Coastal Stays", cleaner: "Ana Reyes", company: "SparkleShift",
    logo: "", date: "2026-07-02", start: "10:00", finish: "13:20", type: "Airbnb turnover", customType: "",
  },
  rooms: [{
    key: "kitchen", name: "Kitchen", emoji: "🍳",
    tasks: [{ label: "Surfaces cleaned", done: true }, { label: "Sink cleaned", done: false }],
    photos: [{ phase: "before", src: "data:image/jpeg;base64,abc", caption: "On arrival" }],
  }],
  issues: [{ type: "Low supplies", severity: "info", room: "Kitchen", description: "2 bin bags left", photo: "" }],
  comments: "All good", confirmName: "Ana Reyes", signature: "",
});

let ana = {};   // { token, user }
let bob = {};

test("health check", async () => {
  const r = await api("GET", "/health");
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
});

test("signup validates input and creates an account", async () => {
  let r = await api("POST", "/api/auth/signup", { body: { email: "not-an-email", password: "longenough" } });
  assert.equal(r.status, 400);
  r = await api("POST", "/api/auth/signup", { body: { email: "ana@example.com", password: "short" } });
  assert.equal(r.body.error.code, "weak_password");

  r = await api("POST", "/api/auth/signup", { body: { name: "Ana Reyes", email: "ana@example.com", company: "SparkleShift", password: "password123" } });
  assert.equal(r.status, 201);
  assert.ok(r.body.token);
  assert.equal(r.body.user.plan, "free");
  ana = r.body;

  r = await api("POST", "/api/auth/signup", { body: { email: "ANA@example.com", password: "password123" } });
  assert.equal(r.body.error.code, "email_taken");

  bob = (await api("POST", "/api/auth/signup", { body: { name: "Bob", email: "bob@example.com", password: "password123" } })).body;
});

test("login works and rejects bad credentials", async () => {
  let r = await api("POST", "/api/auth/login", { body: { email: "ana@example.com", password: "password123" } });
  assert.equal(r.status, 200);
  r = await api("POST", "/api/auth/login", { body: { email: "ana@example.com", password: "wrong-password" } });
  assert.equal(r.status, 401);
});

test("password reset round-trip", async () => {
  let r = await api("POST", "/api/auth/forgot-password", { body: { email: "ana@example.com" } });
  assert.equal(r.status, 200);
  const token = r.body.debugToken;
  assert.ok(token, "debug token returned outside production");

  r = await api("POST", "/api/auth/reset-password", { body: { token, password: "newpassword456" } });
  assert.equal(r.status, 200);
  r = await api("POST", "/api/auth/login", { body: { email: "ana@example.com", password: "newpassword456" } });
  assert.equal(r.status, 200);
  ana = r.body;

  // Unknown emails do not leak account existence.
  r = await api("POST", "/api/auth/forgot-password", { body: { email: "ghost@example.com" } });
  assert.equal(r.status, 200);
});

test("me: read, update, and pro-gated accent", async () => {
  let r = await api("GET", "/api/me", { token: ana.token });
  assert.equal(r.body.user.email, "ana@example.com");

  r = await api("PATCH", "/api/me", { token: ana.token, body: { company: "SparkleShift Cleaning" } });
  assert.equal(r.body.user.company, "SparkleShift Cleaning");

  r = await api("PATCH", "/api/me", { token: ana.token, body: { accent: "#1f6feb" } });
  assert.equal(r.body.error.code, "pro_required");

  r = await api("GET", "/api/me");
  assert.equal(r.status, 401);
});

let reportId, publicLinkId;

test("reports: create, list, read, update", async () => {
  let r = await api("POST", "/api/reports", { token: ana.token, body: sampleReport() });
  assert.equal(r.status, 201);
  reportId = r.body.report.id;
  publicLinkId = r.body.report.publicId;
  assert.equal(r.body.report.publicEnabled, false);
  assert.equal(r.body.report.rooms[0].tasks.length, 2);

  // Missing property name is rejected.
  r = await api("POST", "/api/reports", { token: ana.token, body: { ...sampleReport(""), property: { ...sampleReport().property, name: " " } } });
  assert.equal(r.body.error.code, "property_name_required");

  r = await api("GET", "/api/reports", { token: ana.token });
  assert.equal(r.body.reports.length, 1);
  assert.equal(r.body.usage.reportsThisMonth, 1);
  assert.equal(r.body.usage.limit, 3);

  r = await api("GET", "/api/reports?summary=1", { token: ana.token });
  assert.equal(r.body.reports[0].roomCount, 1);
  assert.equal(r.body.reports[0].rooms, undefined);

  r = await api("PUT", `/api/reports/${reportId}`, { token: ana.token, body: { ...sampleReport(), comments: "Updated comment" } });
  assert.equal(r.body.report.comments, "Updated comment");

  // Another user cannot see or touch it.
  r = await api("GET", `/api/reports/${reportId}`, { token: bob.token });
  assert.equal(r.status, 404);
  r = await api("DELETE", `/api/reports/${reportId}`, { token: bob.token });
  assert.equal(r.status, 404);
});

test("public sharing: gated by the toggle", async () => {
  let r = await api("GET", `/api/public/reports/${publicLinkId}`);
  assert.equal(r.status, 404, "disabled links are not readable");

  r = await api("PATCH", `/api/reports/${reportId}/sharing`, { token: ana.token, body: { enabled: true } });
  assert.equal(r.body.publicEnabled, true);

  r = await api("GET", `/api/public/reports/${publicLinkId}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.report.property.name, "Marina Loft, 14 Passeig del Mar");
  assert.ok(r.body.branding.accent);

  r = await api("PATCH", `/api/reports/${reportId}/sharing`, { token: ana.token, body: { enabled: false } });
  r = await api("GET", `/api/public/reports/${publicLinkId}`);
  assert.equal(r.status, 404, "toggle off revokes access");
});

test("free plan is limited to 3 reports per month", async () => {
  await api("POST", "/api/reports", { token: ana.token, body: sampleReport("Second flat") });
  await api("POST", "/api/reports", { token: ana.token, body: sampleReport("Third flat") });
  const r = await api("POST", "/api/reports", { token: ana.token, body: sampleReport("Fourth flat") });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, "report_limit");
});

test("billing stub upgrades the plan and unlocks pro features", async () => {
  let r = await api("GET", "/api/properties", { token: ana.token });
  assert.equal(r.body.error.code, "pro_required");

  r = await api("POST", "/api/billing/upgrade", { token: ana.token });
  assert.equal(r.body.user.plan, "pro");

  // Unlimited reports on pro.
  r = await api("POST", "/api/reports", { token: ana.token, body: sampleReport("Fourth flat") });
  assert.equal(r.status, 201);

  // Accent is now allowed.
  r = await api("PATCH", "/api/me", { token: ana.token, body: { accent: "#1F6FEB" } });
  assert.equal(r.body.user.accent, "#1f6feb");

  // Saved properties now work.
  r = await api("POST", "/api/properties", { token: ana.token, body: { name: "Marina Loft", client: "Coastal Stays", type: "Airbnb turnover" } });
  assert.equal(r.status, 201);
  const propId = r.body.property.id;
  r = await api("GET", "/api/properties", { token: ana.token });
  assert.equal(r.body.properties.length, 1);
  r = await api("DELETE", `/api/properties/${propId}`, { token: ana.token });
  assert.equal(r.body.ok, true);

  r = await api("POST", "/api/billing/downgrade", { token: ana.token });
  assert.equal(r.body.user.plan, "free");
  await api("POST", "/api/billing/upgrade", { token: ana.token });
});

test("delete account removes user and all data", async () => {
  let r = await api("DELETE", "/api/me", { token: bob.token });
  assert.equal(r.body.ok, true);
  r = await api("GET", "/api/me", { token: bob.token });
  assert.equal(r.status, 401);
});
