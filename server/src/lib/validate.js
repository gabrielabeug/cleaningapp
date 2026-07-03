import { badRequest } from "./httpError.js";
import { uid } from "./ids.js";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const SEVERITIES = new Set(["info", "attn", "urgent"]);
const PHASES = new Set(["before", "after"]);
const STATUSES = new Set(["draft", "complete"]);

const str = (v, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");
const bool = (v) => v === true;

/* Photos arrive as small compressed JPEG data URLs produced by the client.
   Accept data: URLs (and plain https URLs for future object-storage use). */
const photoSrc = (v) => {
  if (typeof v !== "string") return "";
  if (v.startsWith("data:image/") || /^https:\/\//.test(v)) return v.slice(0, 2_000_000);
  return "";
};

function sanitizeTask(t) {
  return { id: str(t?.id, 64) || uid("t"), label: str(t?.label, 200), done: bool(t?.done) };
}

function sanitizePhoto(p) {
  return {
    id: str(p?.id, 64) || uid("p"),
    phase: PHASES.has(p?.phase) ? p.phase : "after",
    src: photoSrc(p?.src),
    caption: str(p?.caption, 300),
  };
}

function sanitizeRoom(r) {
  return {
    id: str(r?.id, 64) || uid("rm"),
    key: str(r?.key, 40) || "other",
    name: str(r?.name, 120),
    emoji: str(r?.emoji, 8),
    tasks: Array.isArray(r?.tasks) ? r.tasks.slice(0, 100).map(sanitizeTask) : [],
    photos: Array.isArray(r?.photos) ? r.photos.slice(0, 100).map(sanitizePhoto) : [],
  };
}

function sanitizeIssue(i) {
  return {
    id: str(i?.id, 64) || uid("i"),
    type: str(i?.type, 80),
    severity: SEVERITIES.has(i?.severity) ? i.severity : "info",
    room: str(i?.room, 120),
    description: str(i?.description, 2000),
    photo: photoSrc(i?.photo),
  };
}

/* Validates and normalizes the report document the frontend wizard produces.
   Server-owned fields (id, publicId, createdAt, ownership) are NOT taken
   from the body — the route layer controls those. */
export function sanitizeReport(body) {
  if (!body || typeof body !== "object") throw badRequest("invalid_body", "Report body must be a JSON object");
  const p = body.property || {};
  const report = {
    status: STATUSES.has(body.status) ? body.status : "complete",
    property: {
      name: str(p.name, 200),
      client: str(p.client, 200),
      cleaner: str(p.cleaner, 120),
      company: str(p.company, 120),
      logo: photoSrc(p.logo),
      date: /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : "",
      start: /^\d{2}:\d{2}$/.test(p.start) ? p.start : "",
      finish: /^\d{2}:\d{2}$/.test(p.finish) ? p.finish : "",
      type: str(p.type, 60) || "Regular cleaning",
      customType: str(p.customType, 120),
    },
    rooms: Array.isArray(body.rooms) ? body.rooms.slice(0, 50).map(sanitizeRoom) : [],
    issues: Array.isArray(body.issues) ? body.issues.slice(0, 100).map(sanitizeIssue) : [],
    comments: str(body.comments, 4000),
    confirmName: str(body.confirmName, 120),
    signature: photoSrc(body.signature),
  };
  if (!report.property.name.trim()) throw badRequest("property_name_required", "Property name is required");
  if (!report.property.date) throw badRequest("date_required", "A valid cleaning date (YYYY-MM-DD) is required");
  return report;
}

/* Saved property templates (Professional feature). */
export function sanitizeProperty(body) {
  if (!body || typeof body !== "object") throw badRequest("invalid_body", "Property body must be a JSON object");
  const prop = {
    name: str(body.name, 200),
    client: str(body.client, 200),
    type: str(body.type, 60),
    defaultRooms: Array.isArray(body.defaultRooms) ? body.defaultRooms.slice(0, 50).map(sanitizeRoom) : [],
  };
  if (!prop.name.trim()) throw badRequest("property_name_required", "Property name is required");
  return prop;
}
