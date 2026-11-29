/* POST /api/login — sign in.
 * GET  /api/login — return the current session (or 401).
 * DELETE /api/login — sign out (clears the session cookie).
 *
 * Two ways in:
 *  1. Named user: { username, password } matches a user in users.json
 *     whose passwordHash is SHA-256(password + ":" + user id). The session
 *     carries that user's role (editor or admin).
 *  2. Main admin: { password } equals the ADMIN_PASSWORD env var.
 *     The session role is admin. (A username may be given with it; the
 *     password is still the master key.)
 */
import {
  signSession,
  verifySession,
  getSessionToken,
  sha256Hex,
  json,
  err,
  sessionCookie,
  clearSessionCookie,
} from "../lib/auth.js";
import { getJsonFile } from "../lib/github.js";

const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

async function issue(env, user, role) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const token = await signSession(env, { u: user, r: role, exp });
  return json({ ok: true, user, role }, 200, { "Set-Cookie": sessionCookie(token) });
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method;

  if (method === "GET") {
    const session = env.ADMIN_SECRET ? await verifySession(env, getSessionToken(request)) : null;
    if (!session) return err("Not signed in", 401);
    return json({ user: session.user, role: session.role });
  }

  if (method === "DELETE") {
    return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
  }

  if (method !== "POST") return err("Method not allowed", 405);
  if (!env.ADMIN_PASSWORD || !env.ADMIN_SECRET) {
    return err("Admin login is not configured on the server", 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return err("Invalid JSON", 400);
  }
  const username = (body.username || "").trim();
  const password = body.password || "";
  if (!password) return err("Password is required", 400);

  // Named user login (users.json).
  if (username) {
    try {
      const usersFile = await getJsonFile(env, "users.json");
      const user = usersFile?.data?.users?.find((u) => u.name === username);
      if (user && user.passwordHash) {
        const hash = await sha256Hex(password + ":" + user.id);
        if (hash === user.passwordHash) return issue(env, user.name, user.role);
      }
    } catch (e) {
      // Fall through to the main admin password check; the failure is
      // logged without any credential material.
      console.error("user lookup failed: " + e.message);
    }
  }

  if (password === env.ADMIN_PASSWORD) {
    return issue(env, username || "admin", "admin");
  }
  return err("Wrong password", 401);
}
