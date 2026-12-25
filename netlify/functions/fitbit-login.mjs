import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";
import { authed, unauthorized, siteUrl } from "../lib/auth.mjs";

export const config = { path: "/api/fitbit/login" };

// Returns the Fitbit authorization URL. The browser then navigates to it.
export default async (req) => {
  if (!authed(req)) return unauthorized();

  const clientId = process.env.FITBIT_CLIENT_ID;
  if (!clientId) {
    return Response.json({ error: "FITBIT_CLIENT_ID not set" }, { status: 500 });
  }

  const state = randomUUID();
  await getStore("chucks").set("oauth-state", state);

  const url = new URL("https://www.fitbit.com/oauth2/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: `${siteUrl()}/api/fitbit/callback`,
    scope: "activity profile",
    state,
  }).toString();

  return Response.json({ url: url.toString() });
};
