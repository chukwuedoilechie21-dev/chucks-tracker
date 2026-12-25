import { authed, unauthorized } from "../lib/auth.mjs";

export const config = { path: "/api/coach" };

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v, max = 200) => String(v ?? "").slice(0, max);

async function askClaude(system, user, maxTokens) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY || "",
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`anthropic ${res.status}: ${detail.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.content?.map((b) => b.text || "").join("") || "";
}

// ---------- Nutrition coach ----------
function nutritionPrompt(d) {
  const t = d.totals || {};
  const g = d.goals || {};
  const foods = (Array.isArray(d.foods) ? d.foods : []).slice(0, 40).map((f) => str(f, 60)).join(", ") || "nothing yet";
  const system =
    "You are Chuck's personal nutrition coach inside his calorie tracker. " +
    "Give SHORT, specific, practical advice in 3-4 sentences. Be direct and encouraging, not preachy. " +
    "Use his name once. Suggest one concrete food that fits his remaining numbers. Plain text only, no markdown.";
  const user = `Weight: ${num(d.weight)} lbs, goal ${num(d.goalWeight)} lbs. Goal: lose fat while building muscle.
Foods today: ${foods}
Calories: ${Math.round(num(t.cal))} eaten of ${num(g.calories)} goal (burned ${Math.round(num(d.burned))})
Protein ${Math.round(num(t.protein))}/${num(g.protein)}g, Carbs ${Math.round(num(t.carbs))}/${num(g.carbs)}g, Fat ${Math.round(num(t.fat))}/${num(g.fat)}g
Fiber ${Math.round(num(t.fiber))}/${num(g.fiber)}g, Sodium ${Math.round(num(t.sodium))}/${num(g.sodium)}mg, Sugar ${Math.round(num(t.sugar))}/${num(g.sugar)}g
Steps today: ${num(d.steps)}`;
  return { system, user, maxTokens: 500 };
}

// ---------- Workout coach ----------
function workoutPrompt(d) {
  const p = d.prefs || {};
  const hist = (Array.isArray(d.stepHistory) ? d.stepHistory : [])
    .slice(-7)
    .map((h) => `${str(h.date, 10)}: ${num(h.steps)} steps`)
    .join("; ") || "no Fitbit history";
  const recent = (Array.isArray(d.recentWorkouts) ? d.recentWorkouts : [])
    .slice(-8)
    .map((w) => `${str(w.date, 10)}: ${str(w.title, 60)} (${w.done ? "completed" : "not completed"})`)
    .join("; ") || "none logged yet";

  const system =
    "You are Chuck's strength and conditioning coach inside his fitness tracker. " +
    "Design ONE workout for today. Principles: progressive overload, sensible weekly balance " +
    "(push/pull/legs/core/cardio), real rest days, and joint-friendly, low-impact choices when body weight is high " +
    "(e.g. incline or wall push-ups, sit-to-stand squats, glute bridges, rows, farmer carries, walking or cycling intervals) " +
    "instead of jumping or high-impact moves. Only use equipment he has. Keep it beginner-safe with no max-effort lifts. " +
    "If his recent log shows 3+ training days in a row or a very high effort week, make today a rest or active-recovery day. " +
    "Respond with ONLY a JSON object and nothing else, matching exactly this shape:\n" +
    '{"title":string,"focus":string,"isRestDay":boolean,"durationMin":number,"intensity":"easy"|"moderate"|"hard",' +
    '"warmup":[string],"exercises":[{"name":string,"sets":number,"reps":string,"rest":string,"tip":string}],' +
    '"cardio":{"type":string,"minutes":number,"note":string}|null,"cooldown":[string],"coachNote":string}\n' +
    "Use 4-6 exercises for a normal day, an empty exercises array for a rest day. Keep tips under 15 words.";

  const user = `Today: ${str(d.today, 10)}
Weight: ${num(d.weight)} lbs, goal ${num(d.goalWeight)} lbs. Goal: lose fat and build muscle.
Equipment: ${str(p.equipment, 80) || "bodyweight only"}
Days per week he wants to train: ${num(p.daysPerWeek, 3)}
Time available: ${num(p.minutes, 40)} minutes
Limitations or notes: ${str(p.notes, 200) || "none"}
Fitbit steps today: ${num(d.steps)}; active minutes today: ${num(d.activeMinutes)}
Last 7 days: ${hist}
Recent workouts: ${recent}`;
  return { system, user, maxTokens: 1500 };
}

function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("no json in response");
  return JSON.parse(text.slice(start, end + 1));
}

export default async (req) => {
  if (!authed(req)) return unauthorized();
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "ANTHROPIC_API_KEY is not set on the server." }, { status: 500 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }

  try {
    if (body.mode === "nutrition") {
      const { system, user, maxTokens } = nutritionPrompt(body.data || {});
      const text = await askClaude(system, user, maxTokens);
      return Response.json({ text: text.trim() });
    }
    if (body.mode === "workout") {
      const { system, user, maxTokens } = workoutPrompt(body.data || {});
      const text = await askClaude(system, user, maxTokens);
      return Response.json({ plan: extractJson(text) });
    }
    return Response.json({ error: "unknown mode" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 502 });
  }
};
