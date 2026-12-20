import {
  ADMIN_EMAIL, checkAdminCredentials, createSessionToken, isSameOrigin,
  sendJson, setAdminCookie
} from "../../lib/admin.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed." });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: "Request origin not allowed." });

  const { email, password } = req.body || {};
  if (!process.env.ADMIN_PASSWORD || !process.env.ADMIN_SESSION_SECRET) {
    return sendJson(res, 503, { error: "Admin login is not configured in Vercel yet." });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY ||
      !(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)) {
    return sendJson(res, 503, { error: "Admin database access is not configured in Vercel yet." });
  }
  if (!checkAdminCredentials(email, password)) {
    return sendJson(res, 401, { error: "Haha! Nice try!" });
  }

  try {
    const token = createSessionToken(ADMIN_EMAIL);
    setAdminCookie(res, token);
    return sendJson(res, 200, { success: true, email: ADMIN_EMAIL });
  } catch {
    return sendJson(res, 500, { error: "Could not create an admin session." });
  }
}
