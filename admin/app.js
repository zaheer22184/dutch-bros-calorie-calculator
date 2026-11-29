/* Admin dashboard for the Dutch Bros calorie calculator site.
 * Talks to the Cloudflare Pages Functions under /api/*.
 * No secrets live in this file: login sets an httpOnly session cookie
 * on the server; every other call just sends the cookie along.
 * Public pages never reference this app. */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

let session = null; // { user, role } after login
let pages = []; // [{ slug, title, url, lastmod }]
let site = null; // site.json
let editPage = null; // page JSON currently being edited
let editSlug = null;

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    /* empty body */
  }
  if (res.status === 401) {
    showLogin("Your session expired — please sign in again.");
    throw new Error("unauthorized");
  }
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

function showLogin(msg) {
  session = null;
  $("#admin-view").classList.add("hidden");
  $("#login-view").classList.remove("hidden");
  if (msg) {
    const e = $("#login-error");
    e.textContent = msg;
    e.classList.remove("hidden");
  }
}

function showAdmin() {
  $("#login-view").classList.add("hidden");
  $("#admin-view").classList.remove("hidden");
  $("#who").textContent = `Signed in as ${session.user} (${session.role})`;
}

function setActiveNav(view) {
  $$("#side-nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
}

function toast(msg, kind) {
  const view = $("#view");
  const div = document.createElement("div");
  div.className = kind === "error" ? "error" : "ok-msg";
  div.textContent = msg;
  view.prepend(div);
  setTimeout(() => div.remove(), 6000);
}

/* ------------------------------- router ------------------------------ */

async function go(view, arg) {
  setActiveNav(view);
  const el = $("#view");
  el.innerHTML = "<p>Loading…</p>";
  try {
    if (view === "pages") await renderPages(el);
    else if (view === "edit") await renderEdit(el, arg);
    else if (view === "new") renderNew(el);
    else if (view === "settings") await renderSettings(el);
    else if (view === "users") await renderUsers(el);
    else if (view === "deploy") await renderDeploy(el);
  } catch (err) {
    if (err.message !== "unauthorized") {
      el.innerHTML = `<div class="error">${esc(err.message)}</div>`;
    }
  }
}

$("#side-nav").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-view]");
  if (btn) go(btn.dataset.view);
});
$("#logout-btn").addEventListener("click", async () => {
  try {
    await api("/api/login", { method: "DELETE" });
  } catch (_) {
    /* ignore */
  }
  showLogin();
});
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#login-error");
  err.classList.add("hidden");
  try {
    const data = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("#login-user").value.trim() || undefined,
        password: $("#login-pass").value,
      }),
    });
    session = { user: data.user, role: data.role };
    $("#login-pass").value = "";
    showAdmin();
    go("pages");
  } catch (ex) {
    err.textContent = ex.message === "unauthorized" ? "Wrong password." : ex.message;
    err.classList.remove("hidden");
  }
});

/* ---------------------------- pages list ----------------------------- */

async function loadPages() {
  pages = await api("/api/pages");
}

async function renderPages(el) {
  await loadPages();
  el.innerHTML = `
    <h2>Pages</h2>
    <p class="sub">${pages.length} pages live on the site. Editing a page saves it to GitHub and the site redeploys automatically.</p>
    <div class="card">
      <table class="grid">
        <tr><th>Page</th><th>URL</th><th>Last modified</th><th></th></tr>
        ${pages
          .map(
            (p) => `<tr>
              <td>${esc(p.title)}</td>
              <td><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a></td>
              <td>${esc(p.lastmod || "")}</td>
              <td><button class="btn small" data-edit="${esc(p.slug)}" type="button">Edit</button></td>
            </tr>`
          )
          .join("")}
      </table>
      <div class="row-actions">
        <button class="btn secondary" type="button" id="new-page-btn">+ New guide page</button>
      </div>
    </div>`;
  el.querySelector("#new-page-btn").addEventListener("click", () => go("new"));
  $$("[data-edit]", el).forEach((b) =>
    b.addEventListener("click", () => go("edit", b.dataset.edit))
  );
}

/* ---------------------------- page editor ---------------------------- */

function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
}
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((o, k) => o[k], obj);
  target[last] = value;
}

function inputRow(label, path, value, kind) {
  const v = esc(value ?? "");
  const field =
    kind === "area"
      ? `<textarea data-path="${path}">${v}</textarea>`
      : `<input type="text" data-path="${path}" value="${v}">`;
  return `<label>${label}</label>${field}`;
}

function bindInputs(root, obj) {
  $$("[data-path]", root).forEach((el) => {
    el.addEventListener("input", () => setPath(obj, el.dataset.path, el.value));
  });
}

function groupLabel(g) {
  if (g.calculator) return "Calculator";
  if (g.callout !== undefined) return "Callout";
  if (g.faq) return "FAQ section";
  if (g.h2 !== undefined) return "Section (H2)";
  if (g.h3 !== undefined) return "Subsection (H3)";
  return "Section";
}

function blockHtml(b, gi, bi) {
  if (b.p !== undefined) {
    return `<div class="block">
      <div class="block-head"><span class="tag">Paragraph</span><span class="spacer"></span>
        <button type="button" class="icon-btn up" data-bup="${gi}:${bi}" title="Move up">↑</button>
        <button type="button" class="icon-btn down" data-bdown="${gi}:${bi}" title="Move down">↓</button>
        <button type="button" class="icon-btn" data-bdel="${gi}:${bi}" title="Delete">✕</button></div>
      <label>Text <span class="hint">(HTML allowed: &lt;strong&gt;, &lt;a href=&quot;…&quot;&gt;, &lt;em&gt;)</span></label>
      <textarea data-path="groups.${gi}.blocks.${bi}.p">${esc(b.p)}</textarea>
    </div>`;
  }
  if (b.h3 !== undefined) {
    return `<div class="block">
      <div class="block-head"><span class="tag">Subheading (H3)</span><span class="spacer"></span>
        <button type="button" class="icon-btn up" data-bup="${gi}:${bi}" title="Move up">↑</button>
        <button type="button" class="icon-btn down" data-bdown="${gi}:${bi}" title="Move down">↓</button>
        <button type="button" class="icon-btn" data-bdel="${gi}:${bi}" title="Delete">✕</button></div>
      <label>Heading</label>
      <input type="text" data-path="groups.${gi}.blocks.${bi}.h3" value="${esc(b.h3)}">
    </div>`;
  }
  if (b.table) {
    const t = b.table;
    const headCells = t.headers.map((h, ci) => `<th><input type="text" data-path="groups.${gi}.blocks.${bi}.table.headers.${ci}" value="${esc(h)}"></th>`).join("");
    const rows = t.rows
      .map(
        (row, ri) =>
          `<tr>${row.map((c, ci) => `<td><input type="text" data-path="groups.${gi}.blocks.${bi}.table.rows.${ri}.${ci}" value="${esc(c)}"></td>`).join("")}
          <td><button type="button" class="icon-btn" data-rdel="${gi}:${bi}:${ri}" title="Delete row">✕</button></td></tr>`
      )
      .join("");
    return `<div class="block">
      <div class="block-head"><span class="tag">Table</span><span class="spacer"></span>
        <button type="button" class="icon-btn up" data-bup="${gi}:${bi}" title="Move up">↑</button>
        <button type="button" class="icon-btn down" data-bdown="${gi}:${bi}" title="Move down">↓</button>
        <button type="button" class="icon-btn" data-bdel="${gi}:${bi}" title="Delete">✕</button></div>
      <table class="grid"><tr>${headCells}<th></th></tr>${rows}</table>
      <div class="row-actions">
        <button type="button" class="btn small secondary" data-radd="${gi}:${bi}">+ Row</button>
        <button type="button" class="btn small secondary" data-cadd="${gi}:${bi}">+ Column</button>
        <button type="button" class="btn small secondary" data-cdel="${gi}:${bi}">− Column</button>
      </div>
    </div>`;
  }
  return "";
}

function groupHtml(g, gi) {
  let inner = "";
  if (g.calculator) {
    inner = `<p class="note">The calculator widget itself is fixed. Edit the drink data below (Menu section) to change what the calculator shows.</p>`;
  } else if (g.callout !== undefined) {
    inner = `<label>Callout text <span class="hint">(HTML allowed)</span></label>
      <textarea data-path="groups.${gi}.callout">${esc(g.callout)}</textarea>`;
  } else if (g.faq) {
    inner = `<p class="note">The FAQ section renders the questions edited in “FAQ (visible)” below. Move or delete this block to change where it appears.</p>`;
  } else {
    const headingPath = g.h2 !== undefined ? `groups.${gi}.h2` : `groups.${gi}.h3`;
    const headingLabel = g.h2 !== undefined ? "Heading (H2)" : "Heading (H3)";
    inner = `<label>${headingLabel}</label>
      <input type="text" data-path="${headingPath}" value="${esc(g.h2 ?? g.h3 ?? "")}">
      ${(g.blocks || []).map((b, bi) => blockHtml(b, gi, bi)).join("")}
      <div class="row-actions">
        <button type="button" class="btn small secondary" data-baddp="${gi}">+ Paragraph</button>
        <button type="button" class="btn small secondary" data-baddt="${gi}">+ Table</button>
      </div>`;
  }
  return `<div class="group">
    <div class="group-head"><span class="tag">${groupLabel(g)}</span><span class="spacer"></span>
      <button type="button" class="icon-btn up" data-gup="${gi}" title="Move up">↑</button>
      <button type="button" class="icon-btn down" data-gdown="${gi}" title="Move down">↓</button>
      <button type="button" class="icon-btn" data-gdel="${gi}" title="Delete">✕</button></div>
    ${inner}
  </div>`;
}

function faqEditor(title, note, key) {
  const items = editPage[key] || [];
  return `<div class="card"><h3>${title}</h3><p class="note">${note}</p>
    ${items
      .map(
        (f, i) => `<div class="block">
        <div class="block-head"><span class="tag">Q${i + 1}</span><span class="spacer"></span>
          <button type="button" class="icon-btn up" data-fup="${key}:${i}" title="Move up">↑</button>
          <button type="button" class="icon-btn down" data-fdown="${key}:${i}" title="Move down">↓</button>
          <button type="button" class="icon-btn" data-fdel="${key}:${i}" title="Delete">✕</button></div>
        <label>Question</label>
        <input type="text" data-path="${key}.${i}.q" value="${esc(f.q)}">
        <label>Answer</label>
        <textarea data-path="${key}.${i}.a">${esc(f.a)}</textarea>
      </div>`
      )
      .join("")}
    <div class="row-actions"><button type="button" class="btn small secondary" data-fadd="${key}">+ Question</button></div>
  </div>`;
}

function menuEditor() {
  if (editPage.type !== "home") return "";
  const cats = editPage.menu || [];
  return `<div class="card"><h3>Calculator menu</h3>
    <p class="note">The drinks and numbers the calculator shows. Calories, sugar, caffeine and protein are comma-separated values for Small, Medium, Large. Leave protein empty when it does not apply. “Sizes” is empty for normal drinks — set it to “One size” for single-size drinks.</p>
    ${cats
      .map(
        (c, ci) => `<div class="group">
        <div class="group-head"><span class="tag">Category</span><span class="spacer"></span>
          <button type="button" class="icon-btn" data-catdel="${ci}" title="Delete category">✕</button></div>
        <label>Category name</label>
        <input type="text" data-path="menu.${ci}.category" value="${esc(c.category)}">
        ${c.drinks
          .map(
            (d, di) => `<div class="block">
            <div class="block-head"><span class="tag">Drink</span><span class="spacer"></span>
              <button type="button" class="icon-btn" data-ddel="${ci}:${di}" title="Delete drink">✕</button></div>
            <label>Drink name</label>
            <input type="text" data-path="menu.${ci}.drinks.${di}.name" value="${esc(d.name)}">
            <div class="two-col">
              <div><label>Sizes <span class="hint">(blank = Small/Medium/Large)</span></label>
                <input type="text" data-path="menu.${ci}.drinks.${di}.sizesText" value="${esc((d.sizes || []).join(", "))}"></div>
              <div><label>Calories <span class="hint">(S, M, L)</span></label>
                <input type="text" data-path="menu.${ci}.drinks.${di}.calText" value="${esc(d.cal.join(", "))}"></div>
              <div><label>Sugar (g)</label>
                <input type="text" data-path="menu.${ci}.drinks.${di}.sugarText" value="${esc(d.sugar.join(", "))}"></div>
              <div><label>Caffeine (mg)</label>
                <input type="text" data-path="menu.${ci}.drinks.${di}.cafText" value="${esc(d.caf.join(", "))}"></div>
              <div><label>Protein (g) <span class="hint">(blank = n/a)</span></label>
                <input type="text" data-path="menu.${ci}.drinks.${di}.proText" value="${esc(d.pro ? d.pro.join(", ") : "")}"></div>
            </div>
          </div>`
          )
          .join("")}
        <div class="row-actions"><button type="button" class="btn small secondary" data-dadd="${ci}">+ Drink</button></div>
      </div>`
      )
      .join("")}
    <div class="row-actions"><button type="button" class="btn small secondary" id="cat-add">+ Category</button></div>
  </div>`;
}

function parseNumList(text) {
  return String(text || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "")
    .map((s) => {
      const n = Number(s);
      if (!Number.isFinite(n)) throw new Error(`Not a number: "${s}"`);
      return n;
    });
}

function collectMenu(page) {
  // Convert the editor's text fields back into the menu data structure.
  // Operates on the object passed in (the save payload copy), deleting the
  // editor-only *Text fields so they are never stored in the content JSON.
  (page.menu || []).forEach((c) => {
    c.drinks.forEach((d) => {
      if (d.sizesText !== undefined) {
        const s = String(d.sizesText || "").split(",").map((x) => x.trim()).filter(Boolean);
        if (s.length) d.sizes = s;
        else delete d.sizes;
        delete d.sizesText;
      }
      if (d.calText !== undefined) { d.cal = parseNumList(d.calText); delete d.calText; }
      if (d.sugarText !== undefined) { d.sugar = parseNumList(d.sugarText); delete d.sugarText; }
      if (d.cafText !== undefined) { d.caf = parseNumList(d.cafText); delete d.cafText; }
      if (d.proText !== undefined) {
        const p = parseNumList(d.proText);
        d.pro = p.length ? p : null;
        delete d.proText;
      }
    });
  });
}

async function renderEdit(el, slug) {
  editSlug = slug;
  editPage = await api(`/api/pages/${encodeURIComponent(slug)}`);
  // Keep editor-only text fields in sync with the data arrays.
  (editPage.menu || []).forEach((c) =>
    c.drinks.forEach((d) => {
      d.sizesText = (d.sizes || []).join(", ");
      d.calText = d.cal.join(", ");
      d.sugarText = d.sugar.join(", ");
      d.cafText = d.caf.join(", ");
      d.proText = d.pro ? d.pro.join(", ") : "";
    })
  );
  renderEditForm(el);
}

function renderEditForm(el) {
  const p = editPage;
  const seo = p.seo;
  el.innerHTML = `
    <h2>Edit: ${esc(p.slug === "home" ? "Homepage" : p.slug)}</h2>
    <p class="sub"><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a> — saving publishes to GitHub and the site redeploys automatically.</p>
    <div class="card"><h3>SEO</h3>
      <div class="two-col">
        <div>${inputRow("Page title (browser tab & Google)", "seo.title", seo.title)}</div>
        <div>${inputRow("Canonical URL", "seo.canonical", seo.canonical)}</div>
      </div>
      ${inputRow("Meta description", "seo.description", seo.description, "area")}
      <div class="two-col">
        <div>${inputRow("OG title (social share)", "seo.ogTitle", seo.ogTitle)}</div>
        <div>${inputRow("Twitter title", "seo.twitterTitle", seo.twitterTitle)}</div>
        <div>${inputRow("OG description", "seo.ogDescription", seo.ogDescription, "area")}</div>
        <div>${inputRow("Twitter description", "seo.twitterDescription", seo.twitterDescription, "area")}</div>
      </div>
    </div>
    <div class="card"><h3>Header</h3>
      ${inputRow("H1 heading", "h1", p.h1)}
      ${inputRow("Intro text under the heading", "intro", p.intro, "area")}
    </div>
    ${menuEditor()}
    <div class="card"><h3>Content sections</h3>
      <p class="note">Sections appear on the page in this order. A callout is the highlighted box; a subsection (H3) is a smaller heading inside the page.</p>
      ${p.groups.map((g, gi) => groupHtml(g, gi)).join("")}
      <div class="row-actions">
        <button type="button" class="btn small secondary" data-gadd="h2">+ Section (H2)</button>
        <button type="button" class="btn small secondary" data-gadd="h3">+ Subsection (H3)</button>
        <button type="button" class="btn small secondary" data-gadd="callout">+ Callout</button>
      </div>
    </div>
    ${faqEditor("FAQ (visible on the page)", "These are the questions and answers visitors see.", "faq")}
    ${faqEditor("FAQ schema (Google)", "What Google reads for rich results. It may differ slightly from the visible answers — that is intentional.", "faqSchema")}
    <div class="card"><h3>Footer</h3>
      ${inputRow("Disclaimer paragraph", "disclaimer", p.disclaimer, "area")}
      <label>Footer style</label>
      <select data-path="footerStyle">
        <option value="home" ${p.footerStyle === "home" ? "selected" : ""}>Homepage (plain text)</option>
        <option value="guide" ${p.footerStyle === "guide" ? "selected" : ""}>Guide (linked site name)</option>
      </select>
    </div>
    <div class="row-actions">
      <button class="btn" type="button" id="save-page">Save page</button>
      <button class="btn secondary" type="button" id="cancel-edit">Back to pages</button>
    </div>`;
  bindInputs(el, editPage);
  wireEditEvents(el);
}

function move(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

function wireEditEvents(el) {
  const rerender = () => renderEditForm($("#view"));
  // The delegated listener lives on #view itself (which is never replaced),
  // so attach it exactly once — re-rendering only replaces the inner HTML.
  if (!wireEditEvents.attached) {
    wireEditEvents.attached = true;
    $("#view").addEventListener("click", async (e) => {
      if (!editPage) return;
      const t = e.target.closest("button");
      if (!t) return;
      const d = t.dataset;
      try {
        if (d.gup !== undefined) { move(editPage.groups, +d.gup, -1); rerender(); }
        else if (d.gdown !== undefined) { move(editPage.groups, +d.gdown, 1); rerender(); }
        else if (d.gdel !== undefined) { if (confirm("Delete this section?")) { editPage.groups.splice(+d.gdel, 1); rerender(); } }
        else if (d.gadd) {
          if (d.gadd === "h2") editPage.groups.push({ h2: "New section", blocks: [{ p: "" }] });
          else if (d.gadd === "h3") editPage.groups.push({ h3: "New subsection", blocks: [{ p: "" }] });
          else editPage.groups.push({ callout: "" });
          rerender();
        } else if (d.bup !== undefined) { const [g, b] = d.bup.split(":").map(Number); move(editPage.groups[g].blocks, b, -1); rerender(); }
        else if (d.bdown !== undefined) { const [g, b] = d.bdown.split(":").map(Number); move(editPage.groups[g].blocks, b, 1); rerender(); }
        else if (d.bdel !== undefined) { const [g, b] = d.bdel.split(":").map(Number); if (confirm("Delete this block?")) { editPage.groups[g].blocks.splice(b, 1); rerender(); } }
        else if (d.baddp !== undefined) { editPage.groups[+d.baddp].blocks.push({ p: "" }); rerender(); }
        else if (d.baddt !== undefined) { editPage.groups[+d.baddt].blocks.push({ table: { headers: ["Column 1", "Column 2"], rows: [["", ""]] } }); rerender(); }
        else if (d.radd !== undefined) { const [g, b] = d.radd.split(":").map(Number); const t2 = editPage.groups[g].blocks[b].table; t2.rows.push(t2.headers.map(() => "")); rerender(); }
        else if (d.rdel !== undefined) { const [g, b, r] = d.rdel.split(":").map(Number); editPage.groups[g].blocks[b].table.rows.splice(r, 1); rerender(); }
        else if (d.cadd !== undefined) { const [g, b] = d.cadd.split(":").map(Number); const t2 = editPage.groups[g].blocks[b].table; t2.headers.push("Column " + (t2.headers.length + 1)); t2.rows.forEach((row) => row.push("")); rerender(); }
        else if (d.cdel !== undefined) { const [g, b] = d.cdel.split(":").map(Number); const t2 = editPage.groups[g].blocks[b].table; if (t2.headers.length > 1) { t2.headers.pop(); t2.rows.forEach((row) => row.pop()); rerender(); } }
        else if (d.fup !== undefined) { const [k, i] = d.fup.split(":"); move(editPage[k], +i, -1); rerender(); }
        else if (d.fdown !== undefined) { const [k, i] = d.fdown.split(":"); move(editPage[k], +i, 1); rerender(); }
        else if (d.fdel !== undefined) { const [k, i] = d.fdel.split(":"); if (confirm("Delete this question?")) { editPage[k].splice(+i, 1); rerender(); } }
        else if (d.fadd) { editPage[d.fadd].push({ q: "", a: "" }); rerender(); }
        else if (t.id === "cat-add") { editPage.menu.push({ category: "New category", drinks: [] }); rerender(); }
        else if (d.dadd !== undefined) { editPage.menu[+d.dadd].drinks.push({ name: "New drink", cal: [0, 0, 0], sugar: [0, 0, 0], caf: [0, 0, 0], pro: null, sizesText: "", calText: "0, 0, 0", sugarText: "0, 0, 0", cafText: "0, 0, 0", proText: "" }); rerender(); }
        else if (d.ddel !== undefined) { const [c, dr] = d.ddel.split(":").map(Number); if (confirm("Delete this drink?")) { editPage.menu[c].drinks.splice(dr, 1); rerender(); } }
        else if (d.catdel !== undefined) { const ci = +d.catdel; if (confirm("Delete this category and its drinks?")) { editPage.menu.splice(ci, 1); rerender(); } }
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }
  // Save / cancel buttons are fresh DOM nodes on every render, so binding
  // them here is safe.
  $("#save-page").addEventListener("click", async () => {
    try {
      // Save a clean copy: the editor's *Text fields are converted back to
      // arrays and stripped, so the stored JSON matches content/*.json.
      const payload = JSON.parse(JSON.stringify(editPage));
      collectMenu(payload);
      payload.lastmod = new Date().toISOString().slice(0, 10);
      const saved = await api(`/api/pages/${encodeURIComponent(editSlug)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      toast(`Saved — commit ${String(saved.commit || "").slice(0, 7)}. The site redeploys automatically.`);
      go("pages");
    } catch (err) {
      if (err.message !== "unauthorized") toast(err.message, "error");
    }
  });
  $("#cancel-edit").addEventListener("click", () => go("pages"));
}

/* ----------------------------- new page ------------------------------ */

function renderNew(el) {
  el.innerHTML = `
    <h2>New guide page</h2>
    <p class="sub">Creates a new guide page from the standard template. It is added to the navigation and the sitemap on the next deploy.</p>
    <div class="card">
      <label>URL slug <span class="hint">(lowercase letters, numbers and hyphens only — e.g. “iced-coffee-calories”)</span></label>
      <input type="text" id="np-slug" placeholder="iced-coffee-calories">
      <label>SEO title</label>
      <input type="text" id="np-title" placeholder="Iced Coffee Dutch Bros Calories (2026) — …">
      <label>Meta description</label>
      <textarea id="np-desc" placeholder="Short summary for Google…"></textarea>
      <label>H1 heading</label>
      <input type="text" id="np-h1" placeholder="Iced Coffee Dutch Bros Calories">
      <label>Intro text</label>
      <textarea id="np-intro" placeholder="One or two sentences introducing the page…"></textarea>
      <div class="row-actions">
        <button class="btn" type="button" id="np-create">Create page</button>
        <button class="btn secondary" type="button" id="np-cancel">Cancel</button>
      </div>
    </div>`;
  $("#np-create").addEventListener("click", async () => {
    const slug = $("#np-slug").value.trim();
    const title = $("#np-title").value.trim();
    try {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error("Slug must be lowercase letters, numbers and hyphens.");
      if (!title) throw new Error("SEO title is required.");
      await api("/api/pages", {
        method: "POST",
        body: JSON.stringify({
          slug,
          title,
          description: $("#np-desc").value.trim(),
          h1: $("#np-h1").value.trim() || title,
          intro: $("#np-intro").value.trim(),
        }),
      });
      toast(`Page /${slug}/ created.`);
      go("edit", slug);
    } catch (err) {
      if (err.message !== "unauthorized") toast(err.message, "error");
    }
  });
  $("#np-cancel").addEventListener("click", () => go("pages"));
}

/* ----------------------------- settings ------------------------------ */

async function renderSettings(el) {
  site = await api("/api/site");
  el.innerHTML = `
    <h2>Settings</h2>
    <p class="sub">Site-wide settings. Saving publishes to GitHub and the site redeploys automatically.</p>
    <div class="card"><h3>Site</h3>
      <label>Site name <span class="hint">(shown in the footer)</span></label>
      <input type="text" id="st-name" value="${esc(site.siteName)}">
      <label>Base URL</label>
      <input type="text" id="st-url" value="${esc(site.baseUrl)}">
      <label>“Updated” text <span class="hint">(shown in the footer, e.g. “November 2026”)</span></label>
      <input type="text" id="st-updated" value="${esc(site.updated)}">
    </div>
    <div class="card"><h3>Ads (AdSense)</h3>
      <p class="note">Paste your AdSense code snippet here. It is inserted into the &lt;head&gt; of every public page on the next deploy. Leave it empty to show no ads.</p>
      <label>AdSense snippet</label>
      <textarea id="st-adsense" style="min-height:120px" placeholder="&lt;script async src=&quot;https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-…&quot; crossorigin=&quot;anonymous&quot;&gt;&lt;/script&gt;">${esc(site.adsense || "")}</textarea>
    </div>
    <div class="card"><h3>Navigation</h3>
      <p class="note">The links shown under the header on every guide page, in order. The first entry should be the calculator (“/”).</p>
      <div id="nav-list">
        ${site.nav.map((n, i) => `<div class="two-col" style="align-items:end">
          <div><label>Label</label><input type="text" data-nav-label="${i}" value="${esc(n.label)}"></div>
          <div><label>URL</label><input type="text" data-nav-url="${i}" value="${esc(n.url)}"></div>
        </div>`).join("")}
      </div>
      <div class="row-actions"><button class="btn small secondary" type="button" id="nav-add">+ Link</button></div>
    </div>
    <div class="row-actions">
      <button class="btn" type="button" id="save-settings">Save settings</button>
    </div>`;
  $("#nav-add").addEventListener("click", () => {
    site.nav.push({ label: "New link", url: "/" });
    renderSettings($("#view"));
  });
  $$("[data-nav-label]").forEach((inp) =>
    inp.addEventListener("input", () => { site.nav[+inp.dataset.navLabel].label = inp.value; })
  );
  $$("[data-nav-url]").forEach((inp) =>
    inp.addEventListener("input", () => { site.nav[+inp.dataset.navUrl].url = inp.value; })
  );
  $("#save-settings").addEventListener("click", async () => {
    try {
      site.siteName = $("#st-name").value.trim();
      site.baseUrl = $("#st-url").value.trim().replace(/\/$/, "");
      site.updated = $("#st-updated").value.trim();
      site.adsense = $("#st-adsense").value.trim();
      const saved = await api("/api/site", { method: "PUT", body: JSON.stringify(site) });
      toast(`Settings saved — commit ${String(saved.commit || "").slice(0, 7)}.`);
    } catch (err) {
      if (err.message !== "unauthorized") toast(err.message, "error");
    }
  });
}

/* ------------------------------ users -------------------------------- */

async function renderUsers(el) {
  const data = await api("/api/users");
  const users = data.users || [];
  el.innerHTML = `
    <h2>Users</h2>
    <p class="sub">People who can sign in to this admin. Only admins can add or remove users. Editors can edit pages and settings but cannot manage users.</p>
    <div class="card">
      <table class="grid">
        <tr><th>Name</th><th>Role</th><th></th></tr>
        ${users.length ? users.map((u) => `<tr>
          <td>${esc(u.name)}</td><td>${esc(u.role)}</td>
          <td><button class="btn small danger" type="button" data-udel="${esc(u.id)}">Remove</button></td>
        </tr>`).join("") : `<tr><td colspan="3">No named users yet — the main admin signs in with the site password.</td></tr>`}
      </table>
    </div>
    <div class="card"><h3>Add user</h3>
      <label>Name</label>
      <input type="text" id="nu-name" placeholder="e.g. zaheer">
      <label>Role</label>
      <select id="nu-role"><option value="editor">Editor</option><option value="admin">Admin</option></select>
      <label>Password <span class="hint">(stored only as a hash — never in plain text)</span></label>
      <input type="password" id="nu-pass" autocomplete="new-password">
      <div class="row-actions"><button class="btn" type="button" id="nu-add">Add user</button></div>
    </div>`;
  $$("[data-udel]", el).forEach((b) =>
    b.addEventListener("click", async () => {
      if (!confirm("Remove this user?")) return;
      try {
        await api(`/api/users?id=${encodeURIComponent(b.dataset.udel)}`, { method: "DELETE" });
        toast("User removed.");
        renderUsers($("#view"));
      } catch (err) {
        if (err.message !== "unauthorized") toast(err.message, "error");
      }
    })
  );
  $("#nu-add").addEventListener("click", async () => {
    try {
      const name = $("#nu-name").value.trim();
      const password = $("#nu-pass").value;
      if (!name) throw new Error("Name is required.");
      if (!password || password.length < 8) throw new Error("Password must be at least 8 characters.");
      await api("/api/users", {
        method: "POST",
        body: JSON.stringify({ name, role: $("#nu-role").value, password }),
      });
      toast(`User ${name} added.`);
      renderUsers($("#view"));
    } catch (err) {
      if (err.message !== "unauthorized") toast(err.message, "error");
    }
  });
}

/* --------------------------- deploy status --------------------------- */

async function renderDeploy(el) {
  el.innerHTML = "<h2>Deploy status</h2><p>Loading…</p>";
  try {
    const d = await api("/api/deploy");
    el.innerHTML = `
      <h2>Deploy status</h2>
      <p class="sub">Every save in this admin commits to GitHub, and Cloudflare Pages rebuilds and deploys the site automatically (usually under a minute).</p>
      <div class="card">
        <h3>Last commit</h3>
        ${d.commit ? `
          <p class="deploy-line"><b>${esc(d.commit.message)}</b></p>
          <p class="deploy-line">Commit: <span class="mono">${esc(d.commit.sha)}</span></p>
          <p class="deploy-line">By ${esc(d.commit.author)} on ${esc(d.commit.date)}</p>
          <p class="deploy-line"><a href="${esc(d.commit.url)}" target="_blank" rel="noopener">View commit on GitHub</a></p>
        ` : `<p class="note">No commits found yet — check the GitHub repository settings.</p>`}
        <p class="note">Repository: <span class="mono">${esc(d.repo || "not configured")}</span> · Branch: <span class="mono">${esc(d.branch || "main")}</span></p>
        <p class="note">If a deploy looks stuck, check the deployment list in the Cloudflare dashboard (Pages → dutch-bros-calorie-calculator → Deployments).</p>
      </div>`;
  } catch (err) {
    if (err.message !== "unauthorized") {
      el.innerHTML = `<h2>Deploy status</h2><div class="error">${esc(err.message)}</div>`;
    }
  }
}

/* ------------------------------- init -------------------------------- */

// Clear the editor state when navigating away from it.
const _go = go;
go = async function (view, arg) {
  if (view !== "edit") editPage = null;
  return _go(view, arg);
};

(async function init() {
  try {
    const me = await api("/api/login");
    if (me && me.user) {
      session = { user: me.user, role: me.role };
      showAdmin();
      go("pages");
      return;
    }
  } catch (_) {
    /* not logged in */
  }
  showLogin();
})();
