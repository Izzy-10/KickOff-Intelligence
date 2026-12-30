// Reports which Vercel settings exist (yes or no only, never the values). Used by status.html.
const NAMES = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET", "FIREBASE_DB_URL", "FIREBASE_DB_SECRET", "FIREBASE_API_KEY", "ADMIN_NUMBERS", "SITE_URL", "HASH_SALT", "GROQ_API_KEY", "AI_API_KEY", "AI_MODEL"];

module.exports = (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const env = {};
  NAMES.forEach((n) => { env[n] = Boolean(process.env[n]); });
  res.status(200).json({ ok: true, env });
};
