#!/usr/bin/env node
/**
 * Build the Dutch Bros calorie calculator site.
 *
 * Reads content/*.json (+ content/site.json) and templates/*, and writes
 * the public site into dist/:
 *   dist/index.html, dist/<slug>/index.html (7 pages)
 *   dist/sitemap.xml, dist/robots.txt, dist/og-image.jpg, dist/404.html
 *   dist/admin/ (the admin dashboard app, copied verbatim)
 *
 * Zero dependencies. Run:  node build.js
 *
 * The generated public HTML must be byte-identical to the original files
 * in files/dutch-bros/. Verify with:  diff -r files/dutch-bros dist
 * (ignoring dist/admin). If a diff appears, the content JSON or a template
 * changed the output — fix the source, never hand-edit dist/.
 *
 * Content is emitted VERBATIM from the JSON (no HTML escaping at build
 * time). The JSON already holds the exact strings as they appear in the
 * HTML (e.g. &amp; in <title>, raw & in og:title). Treat content JSON as
 * trusted input from the site owner / admin.
 *
 * SEO completeness (Nov 2026): every page carries a trimmed title (<=60
 * chars) and description (<=160), a per-page image with alt text, a
 * favicon, breadcrumbs + BreadcrumbList on guides, and an image sitemap.
 * Verify output with the checks in README, never hand-edit dist/.
 */
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const CONTENT_DIR = path.join(ROOT, "content");
const TEMPLATES_DIR = path.join(ROOT, "templates");
const STATIC_DIR = path.join(ROOT, "static");
const ADMIN_DIR = path.join(ROOT, "admin");
const DIST_DIR = path.join(ROOT, "dist");

function read(file) {
  return fs.readFileSync(file, "utf8");
}

function fill(template, map) {
  let out = template;
  for (const [key, value] of Object.entries(map)) {
    out = out.split(key).join(value);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Serializers — these must reproduce the original files byte for byte */
/* ------------------------------------------------------------------ */

/** MENU object literal, exactly as in the original homepage script. */
function menuLiteral(menu) {
  const cats = menu.map(({ category, drinks }) => {
    const ds = drinks
      .map((d) => {
        let s = `{name:${JSON.stringify(d.name)}`;
        if (d.sizes) s += `, sizes:${JSON.stringify(d.sizes)}`;
        s += `, cal:[${d.cal.join(",")}], sugar:[${d.sugar.join(",")}], caf:[${d.caf.join(",")}], pro:${
          d.pro === null ? "null" : "[" + d.pro.join(",") + "]"
        }`;
        // carbs/fat are emitted only when present (admin-added drinks lack them)
        if (d.carbs) s += `, carbs:[${d.carbs.join(",")}]`;
        if (d.fat) s += `, fat:[${d.fat.join(",")}]`;
        s += `}`;
        return "    " + s;
      })
      .join(",\n");
    return `  ${JSON.stringify(category)}: [\n${ds}\n  ]`;
  });
  return `{\n${cats.join(",\n")}\n}`;
}

/** FAQPage JSON-LD block, generated from the visible FAQ so schema and page always match. */
function jsonLdBlock(visibleFaq) {
  if (!visibleFaq || !visibleFaq.length) return "";
  const qs = visibleFaq
    .map(
      ({ q, a }) =>
        `{"@type":"Question","name":${JSON.stringify(q)},"acceptedAnswer":{"@type":"Answer","text":${JSON.stringify(a)}}}`
    )
    .join(",\n");
  return `<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[\n${qs}\n]}\n</script>\n`;
}

/** BreadcrumbList JSON-LD for guide pages (Home > guide). */
function breadcrumbLd(page, site) {
  if (page.type === "home" || !page.breadcrumb) return "";
  const items = [
    { "@type": "ListItem", position: 1, name: "Home", item: site.baseUrl + "/" },
    { "@type": "ListItem", position: 2, name: page.breadcrumb, item: site.baseUrl + page.url },
  ];
  return `<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":${JSON.stringify(items)}}\n</script>\n`;
}

function tableHtml(t) {
  const lines = ["<table>"];
  lines.push("<tr>" + t.headers.map((h) => `<th>${h}</th>`).join("") + "</tr>");
  for (const row of t.rows) {
    lines.push("<tr>" + row.map((c) => `<td>${c}</td>`).join("") + "</tr>");
  }
  lines.push("</table>");
  return lines.join("\n");
}

function blockHtml(b) {
  if (b.p !== undefined) return `<p>${b.p}</p>`;
  if (b.h3 !== undefined) return `<h3>${b.h3}</h3>`;
  if (b.table) return tableHtml(b.table);
  throw new Error("unknown block: " + JSON.stringify(b).slice(0, 80));
}

function groupHtml(g, page, calculatorCard) {
  if (g.calculator) return calculatorCard;
  if (g.callout !== undefined) return `<div class="callout">${g.callout}</div>`;
  if (g.faq) {
    const det = page.faq
      .map(({ q, a }) => `<details><summary>${q}</summary><p>${a}</p></details>`)
      .join("\n");
    return `<h2>${page.faqHeading}</h2>\n<div class="faq">\n${det}\n</div>`;
  }
  const lines = [];
  if (g.h2 !== undefined) lines.push(`<h2>${g.h2}</h2>`);
  if (g.h3 !== undefined) lines.push(`<h3>${g.h3}</h3>`);
  for (const b of g.blocks || []) lines.push(blockHtml(b));
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Page rendering                                                      */
/* ------------------------------------------------------------------ */

/** Footer "Updated" label from the page's own lastmod (never a site-wide stale date). */
function updatedLabel(page, site) {
  if (!page.lastmod) return site.updated;
  const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const [y, m, d] = page.lastmod.split("-").map(Number);
  return `${months[m - 1]} ${d}, ${y}`;
}

function renderPage(page, site, layout, cssByVariant, calculatorCard, calculatorJs) {
  const seo = page.seo;
  const og = [
    `<meta property="og:title" content="${seo.ogTitle}">`,
    `<meta property="og:description" content="${seo.ogDescription}">`,
    `<meta property="og:type" content="${seo.ogType}">`,
    `<meta property="og:url" content="${seo.ogUrl}">`,
    `<meta property="og:image" content="${seo.ogImage}">`,
  ];
  if (seo.ogImageWidth) og.push(`<meta property="og:image:width" content="${seo.ogImageWidth}">`);
  if (seo.ogImageHeight) og.push(`<meta property="og:image:height" content="${seo.ogImageHeight}">`);
  const twitter = [
    `<meta name="twitter:card" content="${seo.twitterCard}">`,
    `<meta name="twitter:title" content="${seo.twitterTitle}">`,
    `<meta name="twitter:description" content="${seo.twitterDescription}">`,
    `<meta name="twitter:image" content="${seo.twitterImage}">`,
  ];
  const nav = page.hasNav
    ? `<nav>${site.nav.map((n) => `<a href="${n.url}">${n.label}</a>`).join("")}</nav>\n`
    : "";
  const breadcrumb =
    page.type !== "home" && page.breadcrumb
      ? `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true"> / </span><span aria-current="page">${page.breadcrumb}</span></nav>\n`
      : "";
  const groupParts = page.groups.map((g) => groupHtml(g, page, calculatorCard));
  if (page.image) {
    // Guides: image first (it is the page's LCP element, so load it eagerly).
    // Home: image goes right after the calculator card, loaded lazily.
    const eager = page.type !== "home";
    const fig = `<figure><img src="${page.image.src}" alt="${page.image.alt}" width="1200" height="800" loading="${
      eager ? "eager" : "lazy"
    }"${eager ? ' fetchpriority="high"' : ""} decoding="async"></figure>`;
    if (page.type === "home") groupParts.splice(1, 0, fig);
    else groupParts.unshift(fig);
  }
  const groups = groupParts.join("\n\n");
  const footer =
    page.footerStyle === "home"
      ? `${site.siteName} &middot; Updated ${updatedLabel(page, site)}`
      : `<a href="/">${site.siteName}</a> &middot; Updated ${updatedLabel(page, site)}`;
  let script = "";
  if (page.type === "home") {
    const js = calculatorJs.replace("__MENU__", menuLiteral(page.menu));
    script = `<script>\n${js}\n</script>\n`;
  }
  const adsense = site.adsense ? site.adsense + "\n" : "";
  return fill(layout, {
    "{{TITLE}}": seo.title,
    "{{DESCRIPTION}}": seo.description,
    "{{CANONICAL}}": seo.canonical,
    "{{OG_TAGS}}": og.join("\n"),
    "{{TWITTER_TAGS}}": twitter.join("\n"),
    "{{ADSENSE}}": adsense,
    "{{CSS}}": cssByVariant[page.css],
    "{{JSON_LD}}": jsonLdBlock(page.faq || page.faqSchema),
    "{{BREADCRUMB_LD}}": breadcrumbLd(page, site),
    "{{BREADCRUMB}}": breadcrumb,
    "{{H1}}": page.h1,
    "{{INTRO}}": page.intro,
    "{{NAV}}": nav,
    "{{GROUPS}}": groups,
    "{{DISCLAIMER}}": page.disclaimer,
    "{{FOOTER}}": footer,
    "{{SCRIPT}}": script,
  });
}

function sitemapXml(pages, site) {
  const urls = pages
    .map((p) => {
      let entry =
        `  <url>\n    <loc>${site.baseUrl}${p.url}</loc>\n    <lastmod>${p.lastmod}</lastmod>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${Number(p.priority).toFixed(1)}</priority>`;
      if (p.image) {
        entry += `\n    <image:image>\n      <image:loc>${site.baseUrl}${p.image.src}</image:loc>\n      <image:title>${p.image.alt}</image:title>\n    </image:image>`;
      }
      return entry + `\n  </url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls}\n</urlset>\n`;
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

function main() {
  const site = JSON.parse(read(path.join(CONTENT_DIR, "site.json")));
  const layout = read(path.join(TEMPLATES_DIR, "layout.html"));
  const calculatorCard = read(path.join(TEMPLATES_DIR, "calculator-card.html")).replace(/\n$/, "");
  const calculatorJs = read(path.join(TEMPLATES_DIR, "calculator.js"));
  const cssByVariant = {};
  for (const f of fs.readdirSync(TEMPLATES_DIR)) {
    if (f.endsWith(".css")) cssByVariant[path.basename(f, ".css")] = read(path.join(TEMPLATES_DIR, f));
  }

  const pageFiles = fs
    .readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith(".json") && f !== "site.json")
    .sort();
  const pages = pageFiles.map((f) => JSON.parse(read(path.join(CONTENT_DIR, f))));

  // Order pages by the nav (home first), then any extra pages by slug.
  const navOrder = new Map(site.nav.map((n, i) => [n.url, i]));
  pages.sort((a, b) => {
    const ai = navOrder.has(a.url) ? navOrder.get(a.url) : 1000;
    const bi = navOrder.has(b.url) ? navOrder.get(b.url) : 1000;
    return ai - bi || a.slug.localeCompare(b.slug);
  });

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  for (const page of pages) {
    const html = renderPage(page, site, layout, cssByVariant, calculatorCard, calculatorJs);
    const outDir = page.type === "home" ? DIST_DIR : path.join(DIST_DIR, page.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "index.html"), html);
    console.log(`built ${page.url} (${html.length} bytes)`);
  }

  fs.writeFileSync(path.join(DIST_DIR, "sitemap.xml"), sitemapXml(pages, site));
  fs.copyFileSync(path.join(TEMPLATES_DIR, "robots.txt"), path.join(DIST_DIR, "robots.txt"));
  // Every file in static/ ships as-is: page images, favicons, 404 page, og image.
  for (const f of fs.readdirSync(STATIC_DIR)) {
    fs.copyFileSync(path.join(STATIC_DIR, f), path.join(DIST_DIR, f));
  }

  // Admin dashboard app (static files, copied verbatim — never linked from public pages).
  fs.cpSync(ADMIN_DIR, path.join(DIST_DIR, "admin"), { recursive: true });

  console.log(`done: ${pages.length} pages -> dist/`);
}

main();
