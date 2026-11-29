/* GET  /api/pages — list all pages (slug, title, URL, lastmod).
 * POST /api/pages — create a new guide page from the standard template.
 *   Also appends the page to the site navigation (content/site.json),
 *   so it is linked from every guide page. The sitemap is generated at
 *   build time from content/*.json, so the new page joins it on deploy.
 */
import { getJsonFile, putFile, listDir } from "../lib/github.js";
import { json, err } from "../lib/auth.js";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const STANDARD_DISCLAIMER =
  "Disclaimer: This site is not affiliated with, endorsed by, or connected to Dutch Bros Coffee. " +
  "Nutrition values are the standard (base) builds as published in Dutch Bros official listings, " +
  "read in September 2026. Menus rotate and recipes change; values describe the base build only " +
  "and do not reflect customizations. When a number really matters, check the Dutch Bros app.";

export async function onRequest(context) {
  const { request, env } = context;
  const session = context.data.session;

  if (request.method === "GET") {
    const names = await listDir(env, "content");
    const out = [];
    for (const name of names.sort()) {
      if (!name.endsWith(".json") || name === "site.json") continue;
      const f = await getJsonFile(env, `content/${name}`);
      if (!f) continue;
      const p = f.data;
      out.push({
        slug: p.slug,
        title: (p.seo && p.seo.title) || p.slug,
        url: p.url,
        lastmod: p.lastmod || "",
      });
    }
    return json(out);
  }

  if (request.method === "POST") {
    if (session.role !== "admin" && session.role !== "editor") return err("Forbidden", 403);
    let body;
    try {
      body = await request.json();
    } catch {
      return err("Invalid JSON", 400);
    }
    const slug = (body.slug || "").trim();
    if (!SLUG_RE.test(slug)) return err("Invalid slug (lowercase letters, numbers and hyphens)", 400);
    if (!body.title || typeof body.title !== "string") return err("Title is required", 400);
    const existing = await getJsonFile(env, `content/${slug}.json`);
    if (existing) return err("A page with this slug already exists", 409);

    const siteFile = await getJsonFile(env, "content/site.json");
    const baseUrl = (siteFile?.data?.baseUrl || "https://dutchbroscaloriecalculators.com").replace(/\/$/, "");
    const ogImage = siteFile?.data?.ogImage || `${baseUrl}/og-image.jpg`;
    const today = new Date().toISOString().slice(0, 10);
    const title = body.title.trim();
    const description = (body.description || "").trim();
    const h1 = (body.h1 || "").trim() || title;
    const intro = (body.intro || "").trim();

    const page = {
      slug,
      url: `/${slug}/`,
      type: "guide",
      lastmod: today,
      changefreq: "monthly",
      priority: 0.8,
      seo: {
        title,
        description,
        canonical: `${baseUrl}/${slug}/`,
        ogTitle: title,
        ogDescription: description,
        ogType: "website",
        ogUrl: `${baseUrl}/${slug}/`,
        ogImage,
        ogImageWidth: null,
        ogImageHeight: null,
        twitterCard: "summary_large_image",
        twitterTitle: title,
        twitterDescription: description,
        twitterImage: ogImage,
      },
      h1,
      intro,
      hasNav: true,
      groups: [
        { h2: h1, blocks: [{ p: intro }] },
        { faq: true },
      ],
      faq: [],
      faqSchema: [],
      faqHeading: "Frequently asked questions",
      disclaimer: STANDARD_DISCLAIMER,
      footerStyle: "guide",
      css: "guide",
    };

    const commit = await putFile(
      env,
      `content/${slug}.json`,
      JSON.stringify(page, null, 2) + "\n",
      `Add page ${slug} via admin`
    );

    // Add the page to the navigation so it is linked from every guide page.
    if (siteFile) {
      const site = siteFile.data;
      if (!site.nav.some((n) => n.url === `/${slug}/`)) {
        site.nav.push({ label: h1, url: `/${slug}/` });
        await putFile(
          env,
          "content/site.json",
          JSON.stringify(site, null, 2) + "\n",
          `Add ${slug} to navigation via admin`,
          siteFile.sha
        );
      }
    }
    return json({ ok: true, slug, commit }, 201);
  }

  return err("Method not allowed", 405);
}
