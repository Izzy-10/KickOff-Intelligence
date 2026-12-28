// Prediction proxy for KickOff Intelligence (KickOff-Intelligence/KickOff-Intelligence/index.html).
// Keeps the Groq key on the server. Needs GROQ_API_KEY in Vercel. GROQ_MODEL is optional.
const COMPETITIONS = ["PSL", "Premier League", "Champions League", "La Liga", "AFCON", "World Cup", "Friendly"];
const STAGES = ["Regular Season", "Knockout", "Derby", "Final", "Relegation"];
const clean = (v, n) => String(v == null ? "" : v).replace(/[\r\n<>{}"`\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const b = req.body || {};
  const home = clean(b.home, 40), away = clean(b.away, 40);
  if (!home || !away) return res.status(400).json({ error: "Enter both team names." });
  if (!COMPETITIONS.includes(b.competition) || !STAGES.includes(b.stage)) return res.status(400).json({ error: "Choose a competition and match stage from the lists." });
  if (!process.env.GROQ_API_KEY) return res.status(500).json({ error: "The prediction service is not set up yet." });
  const { competition, stage } = b;

  const prompt = `You are an elite football analyst with deep knowledge of tactics, team form, and match psychology.

Analyse this upcoming match and predict the outcome with reasoning:

HOME TEAM: ${home}
AWAY TEAM: ${away}
COMPETITION: ${competition}
STAGE: ${stage}

Respond ONLY with valid JSON in this exact format, no extra text, no markdown:
{
  "winner": "team name or DRAW",
  "home_win_probability": number between 0 and 100,
  "draw_probability": number between 0 and 100,
  "away_win_probability": number between 0 and 100,
  "confidence": "HIGH" or "MEDIUM" or "LOW",
  "predicted_score": "e.g. 2-1",
  "key_factor": "single most decisive factor in 6 words or less",
  "home_strength": "one short phrase",
  "away_strength": "one short phrase",
  "reasoning": "3-4 sentence tactical reasoning explaining why this outcome is likely. Be specific about playing styles, form, and match context."
}`;

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
        max_tokens: 700,
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      console.error("Groq error", response.status, JSON.stringify(data));
      return res.status(502).json({ error: "The AI service is busy. Try again in a moment." });
    }
    const raw = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "";
    const found = raw.match(/\{[\s\S]*\}/);
    return res.status(200).json(JSON.parse(found ? found[0] : raw));
  } catch (err) {
    console.error("Prediction error", err);
    return res.status(500).json({ error: "Could not read the AI reply. Try again." });
  }
};
