const { supabase, verifyToken, readJson, sendJson } = require("./_supabase.js");

module.exports = async function handler(req, res) {
  const user = verifyToken(req);
  if (!user) return sendJson(res, 401, { error: "Please log in to submit feedback." });

  try {
    if (req.method === "GET") {
      let query = supabase.from("feedback").select("*, detection_logs(model_title, file_name)").order("created_at", { ascending: false }).limit(100);
      if (user.role !== "admin") query = query.eq("user_id", user.id);
      const { data, error } = await query;
      if (error) return sendJson(res, 500, { error: error.message });
      return sendJson(res, 200, { feedback: data || [] });
    }

    if (req.method === "POST") {
      const { detection_id, issue_type, comments } = await readJson(req);
      if (!detection_id || !issue_type) return sendJson(res, 400, { error: "Detection ID and issue type are required." });

      const { data, error } = await supabase
        .from("feedback")
        .insert([{ detection_id, user_id: user.id, issue_type, comments: comments || "" }])
        .select("*")
        .single();
      if (error) return sendJson(res, 400, { error: error.message });
      return sendJson(res, 201, { item: data });
    }

    return sendJson(res, 405, { error: "Method not allowed" });
  } catch (err) {
    return sendJson(res, 500, { error: err.message });
  }
};
