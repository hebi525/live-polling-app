import { getAdminSession, sendJson } from "../../lib/admin.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });
  const admin = getAdminSession(req);
  if (!admin) return sendJson(res, 401, { authenticated: false });
  return sendJson(res, 200, { authenticated: true, email: admin.email });
}
