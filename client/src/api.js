/* Thin client for the CleanProof API (see server/README.md).
   In dev, Vite proxies /api to http://localhost:4000; set VITE_API_URL to
   point a production build at a hosted API on another origin. */
const BASE = import.meta.env.VITE_API_URL || "";
const TOKEN_KEY = "cleanproof:token";

export const getToken = () => localStorage.getItem(TOKEN_KEY) || "";
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));
export const clearToken = () => setToken("");

export async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.code = data?.error?.code || "request_failed";
    err.status = res.status;
    throw err;
  }
  return data;
}
