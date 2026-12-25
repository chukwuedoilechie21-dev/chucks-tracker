import { getStore } from "@netlify/blobs";
import { siteUrl } from "../lib/auth.mjs";

export const config = { path: "/api/fitbit/callback" };

// Fitbit redirects here after you approve access.
// We trade the one-time code for an access token + refresh token and keep
// both on the server, so your phone never holds them.
export default async (req) => {
  const u = new URL(req.url);
  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state");

  const store = getStore("chucks");
  const saved = await store.get("oauth-state");
  if (!code || !state || !saved || state !== saved) {
    return new Response("Invalid or expired login attempt. Go back and try again.", { status: 400 });
  }
  await store.delete("oauth-state");

  const base = siteUrl();
  const id = process.env.FITBIT_CLIENT_ID;
  const secret = process.env.FITBIT_CLIENT_SECRET;
  if (!id || !secret) {
    return new Response("Fitbit credentials are not configured.", { status: 500 });
  }

  const res = await fetch("https://api.fitbit.com/oauth2/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: id,
      grant_type: "authorization_code",
      redirect_uri: `${base}/api/fitbit/callback`,
      code,
    }),
  });

  if (!res.ok) {
    return new Response("Fitbit rejected the login (" + res.status + "). Check the redirect URL and app type in your Fitbit app settings.", { status: 502 });
  }

  const t = await res.json();
  await store.setJSON("fitbit-tokens", {
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: Date.now() + t.expires_in * 1000,
  });

  return Response.redirect(`${base}/?fitbit=connected`, 302);
};
