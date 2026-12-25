# Chuck's Tracker

A personal calorie, macro, and fitness tracker built as a mobile-friendly web app with a small serverless backend. It logs food (including by barcode), pulls step data from Fitbit, and uses Claude to give nutrition and workout suggestions based on the day's actual data.

## Features

- **Food logging** with the [Open Food Facts](https://world.openfoodfacts.org/) API: text search and UPC barcode scanning with the phone camera ([QuaggaJS](https://github.com/serratus/quaggaJS)).
- **Macros and micronutrients:** calories, protein, carbs, fat, fiber, sodium, and sugar against daily goals, with meal sections and a browsable food history.
- **Fitbit integration** over OAuth 2.0: steps, calories burned, active minutes, and a 7-day history. Tokens are stored server-side and refresh automatically.
- **AI nutrition coach:** reads the day's food log and remaining targets and suggests what to eat next.
- **AI workout coach:** recommends a workout based on equipment, days per week, limitations, recent workouts, and step history.
- **Cloud sync:** diary, workouts, and settings are saved on the server so phone and laptop match.

## Architecture

```
Browser (public/index.html, vanilla JS)
   |  x-passcode header
   v
Netlify Functions (netlify/functions)
   |-- state.mjs            load/save user data         -> Netlify Blobs
   |-- fitbit-login.mjs     start Fitbit OAuth (CSRF state token)
   |-- fitbit-callback.mjs  exchange code for tokens    -> Netlify Blobs
   |-- fitbit-today.mjs     fetch activity data, refresh expired tokens
   |-- coach.mjs            build prompts, call the Anthropic API
   `-- lib/auth.mjs         passcode check
```

Why a backend: the Anthropic API key and the Fitbit client secret can't safely live in browser code, and Fitbit's refresh tokens rotate and need persistent storage. Moving those to serverless functions solved both.

## Tech stack

HTML/CSS/JavaScript, Netlify Functions (Node.js), Netlify Blobs, Open Food Facts API, Fitbit Web API (OAuth 2.0), Anthropic API, QuaggaJS.

## Security notes

- Secrets are read from environment variables and are never committed.
- Every private endpoint requires a passcode, compared with a constant-time check.
- The Fitbit OAuth flow uses a random `state` value to guard against CSRF.
- Request sizes are capped and inputs to the AI prompts are length-limited.
- **Known limitation:** there is no rate limiting or lockout on wrong passcodes, so the passcode needs to be long. This is a single-user app, not a multi-user product.

## Run your own copy

1. Fork or clone this repo and connect it to a new Netlify site (the included `netlify.toml` configures everything).
2. Create a Fitbit app at dev.fitbit.com with type **Server**, read-only access, and the redirect URL `https://YOUR-SITE.netlify.app/api/fitbit/callback`.
3. Create an Anthropic API key and set a monthly spend limit.
4. Add these environment variables in Netlify:

| Name | Purpose |
|---|---|
| `APP_PASSCODE` | passcode protecting the app (12+ characters) |
| `FITBIT_CLIENT_ID` | from your Fitbit app |
| `FITBIT_CLIENT_SECRET` | from your Fitbit app |
| `ANTHROPIC_API_KEY` | for the coaches |
| `ANTHROPIC_MODEL` | optional, to choose a different Claude model |
| `SITE_URL` | optional, if you use a custom domain |

5. Deploy, open the site, enter your passcode, and tap **Fitbit** to connect.

## Development notes

I built this iteratively with Claude as a coding assistant: v1 was a front-end-only app, and v2 added the backend described above. The coach prompts are tuned to my own goals, so they would need changing for other users.
