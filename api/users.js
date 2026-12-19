const { supabase, verifyToken, readJson, sendJson } = require("./_supabase.js");

module.exports = async function handler(req, res) {
  const actor = verifyToken(req);
  if (!actor) return sendJson(res, 401, { error: "Authentication required." });
  if (actor.role !== "admin") return sendJson(res, 403, { error: "Access denied. Admin privileges required." });

  try {
    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("users")
        .select("id, username, email, role, created_at")
        .order("created_at", { ascending: false });
      if (error) return sendJson(res, 500, { error: error.message });
      return sendJson(res, 200, { users: data });
    }

    if (req.method === "PATCH") {
      const { id, role } = await readJson(req);
      if (!id || !["user", "admin"].includes(role)) return sendJson(res, 400, { error: "Invalid user or role." });
      const { data, error } = await supabase.from("users").update({ role }).eq("id", id).select("id, username, email, role").single();
      if (error) return sendJson(res, 400, { error: error.message });
      return sendJson(res, 200, { user: data });
    }

    if (req.method === "DELETE") {
      const { id } = await readJson(req);
      if (!id) return sendJson(res, 400, { error: "User ID required." });
      if (id === actor.id) return sendJson(res, 400, { error: "Cannot delete your own active admin account." });
      const { error } = await supabase.from("users").delete().eq("id", id);
      if (error) return sendJson(res, 400, { error: error.message });
      return sendJson(res, 200, { deleted: true });
    }

    return sendJson(res, 405, { error: "Method not allowed" });
  } catch (err) {
    return sendJson(res, 500, { error: err.message });
  }
};

