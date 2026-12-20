import { getAdminSupabase, isSameOrigin, requireAdmin, sendJson } from "../../lib/admin.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  if (req.method !== "GET" && !isSameOrigin(req)) {
    return sendJson(res, 403, { error: "Request origin not allowed." });
  }

  try {
    const supabase = getAdminSupabase();

    if (req.method === "GET") {
      const participants = [];
      const voteRows = [];
      const pageSize = 1000;

      for (let offset = 0; ; offset += pageSize) {
        const query = await supabase.from("poll_participants")
          .select("id,full_name,email,is_verified,created_at")
          .order("created_at", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (query.error) throw query.error;
        participants.push(...(query.data || []));
        if (!query.data || query.data.length < pageSize) break;
      }

      for (let offset = 0; ; offset += pageSize) {
        const query = await supabase.from("votes")
          .select("participant_id,option_id")
          .range(offset, offset + pageSize - 1);
        if (query.error) throw query.error;
        voteRows.push(...(query.data || []));
        if (!query.data || query.data.length < pageSize) break;
      }

      const optionsQuery = await supabase.from("poll_options").select("id,label");
      if (optionsQuery.error) throw optionsQuery.error;

      const optionLabels = new Map((optionsQuery.data || []).map(option => [option.id, option.label]));
      const votesByParticipant = new Map();
      for (const vote of voteRows) {
        const list = votesByParticipant.get(vote.participant_id) || [];
        const label = optionLabels.get(vote.option_id);
        if (label) list.push(label);
        votesByParticipant.set(vote.participant_id, list);
      }
      const voters = participants.map(participant => ({
        ...participant,
        options: votesByParticipant.get(participant.id) || []
      }));
      return sendJson(res, 200, { voters });
    }

    const { id } = req.body || {};
    if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
      return sendJson(res, 400, { error: "A valid voter ID is required." });
    }

    if (req.method === "PATCH") {
      const { is_verified } = req.body || {};
      if (typeof is_verified !== "boolean") {
        return sendJson(res, 400, { error: "is_verified must be true or false." });
      }
      const { data, error } = await supabase.from("poll_participants")
        .update({ is_verified })
        .eq("id", id)
        .select("id,is_verified")
        .maybeSingle();
      if (error) throw error;
      if (!data) return sendJson(res, 404, { error: "Voter not found." });
      return sendJson(res, 200, { voter: data });
    }

    if (req.method === "DELETE") {
      const { data, error } = await supabase.from("poll_participants")
        .delete()
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) return sendJson(res, 404, { error: "Voter not found." });
      return sendJson(res, 200, { success: true });
    }

    return sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    return sendJson(res, 500, { error: error.message || "Could not manage voters." });
  }
}
