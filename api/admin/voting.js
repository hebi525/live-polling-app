import { getAdminSupabase, isSameOrigin, requireAdmin, sendJson } from "../../lib/admin.js";

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  if (req.method !== "GET" && !isSameOrigin(req)) {
    return sendJson(res, 403, { error: "Request origin not allowed." });
  }

  try {
    const supabase = getAdminSupabase();

    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("poll_settings")
        .select("voting_open,updated_at")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error("Voting settings have not been initialized. Run the manual voting lock migration in Supabase.");
      }
      return sendJson(res, 200, data);
    }

    if (req.method === "PATCH") {
      const { voting_open } = req.body || {};
      if (typeof voting_open !== "boolean") {
        return sendJson(res, 400, { error: "voting_open must be true or false." });
      }

      const { data, error } = await supabase
        .from("poll_settings")
        .upsert({ id: 1, voting_open, updated_at: new Date().toISOString() }, { onConflict: "id" })
        .select("voting_open,updated_at")
        .single();

      if (error) throw error;
      return sendJson(res, 200, data);
    }

    return sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    return sendJson(res, 500, { error: error.message || "Could not read voting settings." });
  }
}
