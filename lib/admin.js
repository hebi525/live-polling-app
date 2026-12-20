import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const ADMIN_EMAIL = "geaferedf@codev.com";
export const ADMIN_COOKIE = "live_poll_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;

export function sendJson(res, status, payload) {
  res.setHeader("Cache-Control", "no-store, private");
  res.status(status).json(payload);
}

export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedHost = req.headers["x-forwarded-host"] || req.headers.host;
  if (!forwardedHost) return false;
  try {
    return new URL(origin).host === String(forwardedHost).split(",")[0].trim();
  } catch {
    return false;
  }
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

function getSessionSecret() {
  return process.env.ADMIN_SESSION_SECRET || "";
}

export function createSessionToken(email) {
  const secret = getSessionSecret();
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is not configured.");
  const payload = Buffer.from(JSON.stringify({
    email,
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
  })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}

function readCookie(req, name) {
  const cookies = String(req.headers.cookie || "").split(";");
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(cookie.slice(separator + 1).trim());
      } catch {
        return "";
      }
    }
  }
  return "";
}

export function getAdminSession(req) {
  const token = readCookie(req, ADMIN_COOKIE);
  const secret = getSessionSecret();
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const expected = createHmac("sha256", secret).update(parts[0]).digest("base64url");
  if (!safeEqual(parts[1], expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (payload.email !== ADMIN_EMAIL || !Number.isFinite(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function setAdminCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie",
    ADMIN_COOKIE + "=" + encodeURIComponent(token) +
    "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" + SESSION_SECONDS + secure
  );
}

export function clearAdminCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie",
    ADMIN_COOKIE + "=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0" + secure
  );
}

export function requireAdmin(req, res) {
  const session = getAdminSession(req);
  if (!session) {
    sendJson(res, 401, { error: "Your admin session has expired. Please sign in again." });
    return null;
  }
  return session;
}

export function getAdminSupabase() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("Server configuration is incomplete. Add the Supabase URL and service-role key to Vercel environment variables.");
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

export function checkAdminCredentials(email, password) {
  const configuredPassword = process.env.ADMIN_PASSWORD || "";
  return safeEqual(String(email || "").trim().toLowerCase(), ADMIN_EMAIL) &&
    configuredPassword.length > 0 &&
    safeEqual(password, configuredPassword);
}
