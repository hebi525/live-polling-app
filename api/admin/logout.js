import { clearAdminCookie, isSameOrigin, sendJson } from "../../lib/admin.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed." });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: "Request origin not allowed." });
  clearAdminCookie(res);
  return sendJson(res, 200, { success: true });
}
