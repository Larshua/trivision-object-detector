const { supabase, verifyToken, readJson, sendJson } = require("./_supabase.js");

module.exports = async function handler(req, res) {
  const user = verifyToken(req);
  if (!user) return sendJson(res, 401, { error: "Please log in to access detection history." });

  try {
    if (req.method === "GET") {
      const urlObj = new URL(req.url, "http://localhost");
      const model = urlObj.searchParams.get("model") || "";
      const q = (urlObj.searchParams.get("q") || "").toLowerCase();
      const date = urlObj.searchParams.get("date") || "";

      let query = supabase.from("detection_logs").select("*").order("created_at", { ascending: false }).limit(200);
      if (user.role !== "admin") query = query.eq("user_id", user.id);
      if (model && model !== "all") query = query.eq("model_id", model);

      const { data, error } = await query;
      if (error) return sendJson(res, 500, { error: error.message });

      let logs = data || [];
      if (date) logs = logs.filter(r => (r.created_at || "").startsWith(date));
      if (q) {
        logs = logs.filter(r =>
          (r.file_name || "").toLowerCase().includes(q) ||
          (r.model_title || "").toLowerCase().includes(q) ||
          JSON.stringify(r.detections || []).toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { logs });
    }

    if (req.method === "POST") {
      const body = await readJson(req);
      const record = {
        user_id: user.id,
        model_id: String(body.model_id || "unknown"),
        model_title: String(body.model_title || "Unknown"),
        input_type: String(body.input_type || "single"),
        file_name: String(body.file_name || "capture.jpg"),
        confidence_threshold: Number(body.confidence_threshold ?? 0.25),
        total_objects: Number(body.total_objects ?? 0),
        detections: Array.isArray(body.detections) ? body.detections : [],
        inference_ms: Number(body.inference_ms ?? 0)
      };

      const { data, error } = await supabase.from("detection_logs").insert([record]).select("*").single();
      if (error) return sendJson(res, 400, { error: error.message });
      return sendJson(res, 201, { log: data });
    }

    return sendJson(res, 405, { error: "Method not allowed" });
  } catch (err) {
    return sendJson(res, 500, { error: err.message });
  }
};
