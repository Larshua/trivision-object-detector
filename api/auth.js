const { supabase, hashPassword, signToken, verifyToken, readJson, sendJson } = require("./_supabase.js");

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const user = verifyToken(req);
      if (!user) return sendJson(res, 401, { error: "Not authenticated" });
      return sendJson(res, 200, { user });
    }
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });

    const body = await readJson(req);
    const action = body.action;

    if (action === "register") {
      const { username, email, password, role } = body;
      if (!username || !email || !password) return sendJson(res, 400, { error: "All fields are required." });
      if (password.length < 6) return sendJson(res, 400, { error: "Password must be at least 6 characters." });

      const userRole = role === "admin" ? "admin" : "user";
      const { data, error } = await supabase
        .from("users")
        .insert([{ username: username.trim(), email: email.trim().toLowerCase(), password_hash: hashPassword(password), role: userRole }])
        .select("id, username, email, role, created_at")
        .single();

      if (error) return sendJson(res, 400, { error: error.message });
      const token = signToken({ id: data.id, username: data.username, email: data.email, role: data.role });
      return sendJson(res, 201, { user: data, token });
    }

    if (action === "login") {
      const { email, password } = body;
      if (!email || !password) return sendJson(res, 400, { error: "Email and password required." });

      const { data, error } = await supabase
        .from("users")
        .select("id, username, email, role, password_hash")
        .eq("email", email.trim().toLowerCase())
        .single();

      if (error || !data || data.password_hash !== hashPassword(password)) {
        return sendJson(res, 401, { error: "Invalid email or password." });
      }
      const user = { id: data.id, username: data.username, email: data.email, role: data.role };
      const token = signToken(user);
      return sendJson(res, 200, { user, token });
    }

    return sendJson(res, 400, { error: "Invalid action." });
  } catch (err) {
    return sendJson(res, 500, { error: err.message });
  }
};
