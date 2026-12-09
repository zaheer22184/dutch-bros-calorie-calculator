// Nutrition data: standard (base) builds from the Dutch Bros official nutrition guide, October 30, 2026.
// Arrays are [Small, Medium, Large] unless sizes says otherwise. Caffeine in mg, protein/carbs/fat in g.
const MENU = __MENU__;
const SIZES = ["Small","Medium","Large"];
const catSel = document.getElementById("category");
const drinkSel = document.getElementById("drink");
const searchInput = document.getElementById("drinkSearch");
const sizesBox = document.getElementById("sizes");
const resultBox = document.getElementById("result");
const orderBox = document.getElementById("orderBox");
const orderItems = document.getElementById("orderItems");
const orderTotal = document.getElementById("orderTotal");
const stickyTotals = document.getElementById("stickyTotals");
const stickyTotalsText = document.getElementById("stickyTotalsText");
let sizeIdx = 1; // default Medium
let order = [];
// When searching, the drink list is the search matches (across categories),
// not the selected category's list — currentDrink() resolves from here.
let activeList = null; // null = category list; otherwise [{cat, drink}]

Object.keys(MENU).forEach(c => {
  const o = document.createElement("option");
  o.value = c; o.textContent = c;
  catSel.appendChild(o);
});

function currentDrink() {
  if (activeList) return activeList[drinkSel.selectedIndex]
    ? activeList[drinkSel.selectedIndex].drink : null;
  return MENU[catSel.value][drinkSel.selectedIndex];
}
function drinkSizes(d) {
  return d.sizes || SIZES;
}
// Pick a drink by exact name: finds its category, selects it, then the drink.
function pickDrink(name) {
  for (const cat of Object.keys(MENU)) {
    const idx = MENU[cat].findIndex(d => d.name === name);
    if (idx >= 0) {
      catSel.value = cat;
      searchInput.value = "";
      activeList = null;
      fillDrinks();
      drinkSel.selectedIndex = idx;
      fillSizes();
      return true;
    }
  }
  return false;
}
function fillDrinks() {
  activeList = null;
  drinkSel.innerHTML = "";
  MENU[catSel.value].forEach(d => {
    const o = document.createElement("option");
    o.value = d.name; o.textContent = d.name;
    drinkSel.appendChild(o);
  });
  fillSizes();
}
// Search across all 305 drinks, all categories: typing narrows the drink
// list to matches (shown as "Name — Category"); clearing restores the list.
function applySearch() {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) { fillDrinks(); return; }
  const matches = [];
  for (const cat of Object.keys(MENU)) {
    MENU[cat].forEach(d => {
      if (d.name.toLowerCase().includes(q)) matches.push({ cat, drink: d });
    });
  }
  drinkSel.innerHTML = "";
  if (!matches.length) {
    activeList = null;
    const o = document.createElement("option");
    o.textContent = "No drinks match — try another search";
    drinkSel.appendChild(o);
    resultBox.innerHTML = "";
    return;
  }
  activeList = matches;
  matches.forEach(({ cat, drink }) => {
    const o = document.createElement("option");
    o.value = drink.name;
    o.textContent = drink.name + " — " + cat;
    o.dataset.cat = cat;
    drinkSel.appendChild(o);
  });
  // Show the first match; its category is only synced in the select box.
  catSel.value = matches[0].cat;
  sizeIdx = 1;
  fillSizes();
}
function fillSizes() {
  const d = currentDrink();
  if (!d) return;
  const sizes = drinkSizes(d);
  if (sizeIdx >= sizes.length) sizeIdx = 0;
  sizesBox.innerHTML = "";
  sizes.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "size-btn" + (i === sizeIdx ? " active" : "");
    b.textContent = s;
    b.onclick = () => { sizeIdx = i; fillSizes(); };
    sizesBox.appendChild(b);
  });
  render();
}
function render() {
  const d = currentDrink();
  if (!d) return;
  const sizes = drinkSizes(d);
  const i = sizeIdx;
  const sugarPct = Math.round(d.sugar[i] / 50 * 100);
  const calPct = Math.min(100, Math.round(d.cal[i] / 2000 * 100));
  const proHtml = d.pro
    ? `<div class="stat"><b>${d.pro[i]} g</b><span>Protein</span></div>`
    : `<div class="stat"><b>—</b><span>Protein n/a</span></div>`;
  const carbHtml = d.carbs
    ? `<div class="stat"><b>${d.carbs[i]} g</b><span>Carbs</span></div>`
    : `<div class="stat"><b>—</b><span>Carbs n/a</span></div>`;
  const fatHtml = d.fat
    ? `<div class="stat"><b>${d.fat[i]} g</b><span>Fat</span></div>`
    : `<div class="stat"><b>—</b><span>Fat n/a</span></div>`;
  resultBox.innerHTML =
    `<div class="big">${d.cal[i]} <small>calories</small></div>
     <div class="drink-name">${d.name} &middot; ${sizes[i]}</div>
     <div class="gauge" role="img" aria-label="${calPct}% of a 2,000-calorie day"><div class="gauge-fill" style="width:${calPct}%"></div></div>
     <p class="gauge-note">${calPct}% of a 2,000-calorie day</p>
     <div class="stats">
       <div class="stat"><b>${d.sugar[i]} g</b><span>Sugar</span></div>
       <div class="stat"><b>${d.caf[i]} mg</b><span>Caffeine</span></div>
       ${proHtml}
       ${carbHtml}
       ${fatHtml}
     </div>
     <p class="sugar-note">Sugar is about ${sugarPct}% of the ~50 g daily added-sugar guide (2,000-calorie diet). Values are the standard build; customizations change them.</p>`;
}
function renderOrder() {
  const totals = orderTotalsText();
  if (!order.length) {
    orderBox.style.display = "none";
    stickyTotals.style.display = "none";
    return;
  }
  orderBox.style.display = "block";
  orderItems.innerHTML = "";
  order.forEach((it, idx) => {
    const row = document.createElement("div");
    row.className = "order-item";
    row.innerHTML = `<span>${it.name} &middot; ${it.size}</span><span>${it.cal} cal <button type="button" aria-label="Remove">&times;</button></span>`;
    row.querySelector("button").onclick = () => { order.splice(idx, 1); renderOrder(); };
    orderItems.appendChild(row);
  });
  orderTotal.textContent = totals;
  stickyTotalsText.textContent = "My order: " + totals;
  stickyTotals.style.display = "flex";
}
function orderTotalsText() {
  let tCal = 0, tSugar = 0, tCaf = 0, tCarbs = 0, tFat = 0, hasMacros = true;
  order.forEach(it => {
    tCal += it.cal; tSugar += it.sugar; tCaf += it.caf;
    if (it.carbs == null || it.fat == null) { hasMacros = false; }
    else { tCarbs += it.carbs; tFat += it.fat; }
  });
  return `${tCal} cal · ${tSugar} g sugar · ${tCaf} mg caffeine` +
    (hasMacros ? ` · ${tCarbs} g carbs · ${tFat} g fat` : ``);
}
document.getElementById("addBtn").onclick = () => {
  const d = currentDrink();
  if (!d) return;
  const sizes = drinkSizes(d);
  order.push({name: d.name, size: sizes[sizeIdx], cal: d.cal[sizeIdx], sugar: d.sugar[sizeIdx], caf: d.caf[sizeIdx],
    carbs: d.carbs ? d.carbs[sizeIdx] : null, fat: d.fat ? d.fat[sizeIdx] : null});
  renderOrder();
};
document.getElementById("clearBtn").onclick = () => { order = []; renderOrder(); };
document.getElementById("stickyViewBtn").onclick = () => {
  orderBox.scrollIntoView({ behavior: "smooth", block: "start" });
};
document.querySelectorAll(".chip").forEach(chip => {
  chip.onclick = () => {
    document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
    chip.classList.add("active");
    pickDrink(chip.dataset.drink);
  };
});
searchInput.addEventListener("input", applySearch);
catSel.onchange = () => { sizeIdx = 1; searchInput.value = ""; fillDrinks(); };
drinkSel.onchange = () => {
  // A search-result option carries its category; keep the category select
  // in sync for display. The drink itself resolves from the active list.
  const opt = drinkSel.options[drinkSel.selectedIndex];
  if (opt && opt.dataset.cat) catSel.value = opt.dataset.cat;
  fillSizes();
};
fillDrinks();
