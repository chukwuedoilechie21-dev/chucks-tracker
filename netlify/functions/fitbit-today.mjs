import { getStore } from "@netlify/blobs";
import { authed, unauthorized } from "../lib/auth.mjs";

export const config = { path: "/api/fitbit/today" };

const TOKEN_URL = "https://api.fitbit.com/oauth2/token";

// Returns a valid access token, refreshing it automatically when it has
// expired. Fitbit rotates refresh tokens, so the new pair is saved each time.
async function getAccessToken(store) {
  const t = await store.get("fitbit-tokens", { type: "json" });
  if (!t) return null;
  if (Date.now() < t.expires_at - 60_000) return t.access_token;

  const id = process.env.FITBIT_CLIENT_ID;
  const secret = process.env.FITBIT_CLIENT_SECRET;
  if (!id || !secret) return null;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: t.refresh_token,
    }),
  });

  if (!res.ok) {
    // Refresh token is dead (revoked or expired) -> user must reconnect.
    if (res.status === 400 || res.status === 401) await store.delete("fitbit-tokens");
    return null;
  }

  const n = await res.json();
  await store.setJSON("fitbit-tokens", {
    access_token: n.access_token,
    refresh_token: n.refresh_token,
    expires_at: Date.now() + n.expires_in * 1000,
  });
  return n.access_token;
}

// GET /api/fitbit/today?date=YYYY-MM-DD  (date optional, defaults to today)
export default async (req) => {
  if (!authed(req)) return unauthorized();

  const date = new URL(req.url).searchParams.get("date") || "today";
  if (date !== "today" && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "bad date" }, { status: 400 });
  }

  const store = getStore("chucks");
  const token = await getAccessToken(store);
  if (!token) return Response.json({ connected: false });

  const headers = { Authorization: `Bearer ${token}` };
  const [dayRes, histRes] = await Promise.all([
    fetch(`https://api.fitbit.com/1/user/-/activities/date/${date}.json`, { headers }),
    fetch(`https://api.fitbit.com/1/user/-/activities/steps/date/${date}/7d.json`, { headers }),
  ]);

  if (dayRes.status === 401) return Response.json({ connected: false });
  if (!dayRes.ok) {
    return Response.json({ connected: true, error: `fitbit ${dayRes.status}` }, { status: 502 });
  }

  const day = await dayRes.json();
  const s = day.summary || {};
  const hist = histRes.ok ? (await histRes.json())["activities-steps"] || [] : [];

  return Response.json({
    connected: true,
    steps: s.steps || 0,
    caloriesOut: s.caloriesOut || 0, // total for the day (includes resting burn)
    activityCalories: s.activityCalories || 0, // calories from activity only
    activeMinutes: (s.fairlyActiveMinutes || 0) + (s.veryActiveMinutes || 0),
    distance: (s.distances || []).find((d) => d.activity === "total")?.distance || 0,
    history: hist.map((h) => ({ date: h.dateTime, steps: Number(h.value) || 0 })),
  });
};
