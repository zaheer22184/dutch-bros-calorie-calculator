/* GET /api/pages/:slug — read one page's content JSON.
 * PUT /api/pages/:slug — validate and save it (commits to GitHub).
 */
import { getJsonFile, putFile } from "../../lib/github.js";
import { json, err } from "../../lib/auth.js";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$|^home$/;

function validatePage(p, slug) {
  const problems = [];
  if (typeof p !== "object" || p === null) return ["Page must be an object"];
  if (p.slug !== slug) problems.push("slug does not match the URL");
  if (p.type !== "home" && p.type !== "guide") problems.push("type must be home or guide");
  if (p.url !== (slug === "home" ? "/" : `/${slug}/`)) problems.push("url does not match the slug");
  if (!p.seo || typeof p.seo.title !== "string" || !p.seo.title.trim()) problems.push("seo.title is required");
  if (!p.seo || typeof p.seo.description !== "string") problems.push("seo.description is required");
  if (typeof p.h1 !== "string" || !p.h1.trim()) problems.push("h1 is required");
  if (typeof p.intro !== "string") problems.push("intro is required");
  if (!Array.isArray(p.groups)) problems.push("groups must be an array");
  if (!Array.isArray(p.faq)) problems.push("faq must be an array");
  if (!Array.isArray(p.faqSchema)) problems.push("faqSchema must be an array");
  if (typeof p.disclaimer !== "string") problems.push("disclaimer is required");
  if (p.type === "home" && !Array.isArray(p.menu)) problems.push("menu is required for the homepage");
  if (p.css !== "home" && p.css !== "guide" && p.css !== "guide-callout") {
    problems.push("css must be home, guide or guide-callout");
  }
  if (JSON.stringify(p).length > 500000) problems.push("page is too large");
  return problems;
}

export async function onRequest(context) {
  const { request, env } = context;
  const slug = context.params.slug;
  if (!SLUG_RE.test(slug)) return err("Invalid slug", 400);
  const session = context.data.session;

  if (request.method === "GET") {
    const f = await getJsonFile(env, `content/${slug}.json`);
    if (!f) return err("Page not found", 404);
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
    const problems = validatePage(body, slug);
    if (problems.length) return err(problems.join("; "), 400);
    const f = await getJsonFile(env, `content/${slug}.json`);
    if (!f) return err("Page not found", 404);
    // Defense in depth: strip any editor-only *Text fields from menu
    // drinks, so the stored JSON always matches the content schema.
    if (Array.isArray(body.menu)) {
      for (const c of body.menu) {
        for (const d of c.drinks || []) {
          for (const k of Object.keys(d)) if (k.endsWith("Text")) delete d[k];
        }
      }
    }
    // The callout CSS variant follows the content: a page with a callout
    // group uses the guide-callout stylesheet, otherwise the plain one.
    const hasCallout = body.groups.some((g) => g.callout !== undefined);
    body.css = body.type === "home" ? "home" : hasCallout ? "guide-callout" : "guide";
    const commit = await putFile(
      env,
      `content/${slug}.json`,
      JSON.stringify(body, null, 2) + "\n",
      `Update ${slug} via admin`,
      f.sha
    );
    return json({ ok: true, commit });
  }

  return err("Method not allowed", 405);
}
