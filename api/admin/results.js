import { getAdminSupabase, requireAdmin, sendJson } from "../../lib/admin.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });
  if (!requireAdmin(req, res)) return;

  try {
    const supabase = getAdminSupabase();
    const [resultsQuery, votersQuery] = await Promise.all([
      supabase.from("poll_results").select("option_id,label,position,vote_count").order("position"),
      supabase.from("poll_participants").select("id", { count: "exact", head: true }).eq("is_verified", true)
    ]);
    if (resultsQuery.error) throw resultsQuery.error;
    if (votersQuery.error) throw votersQuery.error;
    const verifiedVoters = votersQuery.count || 0;
    const results = (resultsQuery.data || []).map((row) => {
      const voteCount = Number(row.vote_count || 0);
      return {
        option_id: row.option_id,
        label: row.label,
        position: row.position,
        vote_count: voteCount,
        percent: verifiedVoters ? Math.round(voteCount / verifiedVoters * 100) : 0
      };
    });
    return sendJson(res, 200, { verifiedVoters, results });
  } catch (error) {
    return sendJson(res, 500, { error: error.message || "Could not load poll results." });
  }
}
