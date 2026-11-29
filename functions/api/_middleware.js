/* Auth guard for /api/* (except /api/login itself).
 * Verifies the session cookie / Bearer token and attaches the session
 * ({ user, role }) to context.data for the route handlers.
 */
import { verifySession, getSessionToken, err } from "../lib/auth.js";

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (url.pathname === "/api/login" || url.pathname === "/api/login/") {
    return context.next();
  }
  if (!env.ADMIN_SECRET) return err("ADMIN_SECRET is not configured on the server", 500);
  const session = await verifySession(env, getSessionToken(request));
  if (!session) return err("Not signed in", 401);
  context.data.session = session;
  return context.next();
}
