/* GET    /api/users — list users (names and roles only, never hashes).
 * POST   /api/users — add a user (admin only). The password is stored
 *          only as SHA-256(password + ":" + user id); the plain password
 *          is never saved or returned.
 * DELETE /api/users?id=… — remove a user (admin only).
 */
import { getJsonFile, putFile } from "../lib/github.js";
import { json, err, sha256Hex } from "../lib/auth.js";

function publicUsers(data) {
  return (data.users || []).map((u) => ({ id: u.id, name: u.name, role: u.role }));
}

export async function onRequest(context) {
  const { request, env } = context;
  const session = context.data.session;

  if (request.method === "GET") {
    const f = await getJsonFile(env, "users.json");
    return json({ users: publicUsers(f?.data || { users: [] }) });
  }

  // All writes are admin-only.
  if (session.role !== "admin") return err("Only admins can manage users", 403);

  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return err("Invalid JSON", 400);
    }
    const name = (body.name || "").trim();
    const role = body.role === "admin" ? "admin" : "editor";
    if (!name) return err("Name is required", 400);
    if (typeof body.password !== "string" || body.password.length < 8) {
      return err("Password must be at least 8 characters", 400);
    }
    const f = await getJsonFile(env, "users.json");
    const data = f?.data || { users: [] };
    if (data.users.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
      return err("A user with this name already exists", 409);
    }
    const id = "u_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const passwordHash = await sha256Hex(body.password + ":" + id);
    data.users.push({ id, name, role, passwordHash });
    const commit = await putFile(
      env,
      "users.json",
      JSON.stringify(data, null, 2) + "\n",
      `Add user ${name} via admin`,
      f?.sha
    );
    return json({ ok: true, id, commit }, 201);
  }

  if (request.method === "DELETE") {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return err("id is required", 400);
    const f = await getJsonFile(env, "users.json");
    const data = f?.data || { users: [] };
    const before = data.users.length;
    data.users = data.users.filter((u) => u.id !== id);
    if (data.users.length === before) return err("User not found", 404);
    const commit = await putFile(
      env,
      "users.json",
      JSON.stringify(data, null, 2) + "\n",
      "Remove user via admin",
      f?.sha
    );
    return json({ ok: true, commit });
  }

  return err("Method not allowed", 405);
}
