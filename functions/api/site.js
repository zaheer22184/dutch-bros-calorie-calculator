/* GET /api/site — read content/site.json.
 * PUT /api/site — validate and save it (commits to GitHub).
 */
import { getJsonFile, putFile } from "../lib/github.js";
import { json, err } from "../lib/auth.js";

export async function onRequest(context) {
  const { request, env } = context;
  const session = context.data.session;

  if (request.method === "GET") {
    const f = await getJsonFile(env, "content/site.json");
    if (!f) return err("site.json not found", 404);
    return json(f.data);
  }

  if (request.method === "PUT") {
    if (session.role !== "admin" && session.role !== "editor") return err("Forbidden", 403);
    let body;
    try {
      body = await request.json();
    } catch {
      return err("Invalid JSON", 400);
    }
    if (typeof body.siteName !== "string" || !body.siteName.trim()) {
      return err("siteName is required", 400);
    }
    if (typeof body.baseUrl !== "string" || !/^https:\/\//.test(body.baseUrl)) {
      return err("baseUrl must be an https URL", 400);
    }
    if (!Array.isArray(body.nav)) return err("nav must be an array", 400);
    if (typeof body.adsense !== "string") return err("adsense must be a string", 400);
    const f = await getJsonFile(env, "content/site.json");
    if (!f) return err("site.json not found", 404);
    const commit = await putFile(
      env,
      "content/site.json",
      JSON.stringify(body, null, 2) + "\n",
      "Update site settings via admin",
      f.sha
    );
    return json({ ok: true, commit });
  }

  return err("Method not allowed", 405);
}
