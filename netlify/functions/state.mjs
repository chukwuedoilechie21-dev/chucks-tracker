import { getStore } from "@netlify/blobs";
import { authed, unauthorized } from "../lib/auth.mjs";

export const config = { path: "/api/state" };

// GET  /api/state -> returns your saved diary data
// PUT  /api/state -> saves it
export default async (req) => {
  if (!authed(req)) return unauthorized();
  const store = getStore("chucks");

  if (req.method === "GET") {
    const data = await store.get("state", { type: "json" });
    return Response.json(data || {});
  }

  if (req.method === "PUT") {
    const text = await req.text();
    if (text.length > 4_000_000) {
      return Response.json({ error: "too large" }, { status: 413 });
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return Response.json({ error: "bad json" }, { status: 400 });
    }
    await store.setJSON("state", body);
    return Response.json({ ok: true });
  }

  return new Response("Method not allowed", { status: 405 });
};
