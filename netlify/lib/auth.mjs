import { timingSafeEqual } from "node:crypto";

// Single-user app: every private endpoint requires the passcode you set in
// the APP_PASSCODE environment variable, sent as the x-passcode header.
export function authed(req) {
  const expected = process.env.APP_PASSCODE || "";
  const given = req.headers.get("x-passcode") || "";
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unauthorized() {
  return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });
}

export function siteUrl() {
  return (process.env.SITE_URL || process.env.URL || "").replace(/\/$/, "");
}
