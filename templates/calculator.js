// Nutrition data: standard (base) builds from the Dutch Bros official nutrition guide, October 30, 2026.
// Arrays are [Small, Medium, Large] unless sizes says otherwise. Caffeine in mg, protein/carbs/fat in g.
const MENU = __MENU__;
const SIZES = ["Small","Medium","Large"];
const catSel = document.getElementById("category");
const drinkSel = document.getElementById("drink");
const sizesBox = document.getElementById("sizes");
const resultBox = document.getElementById("result");
const orderBox = document.getElementById("orderBox");
const orderItems = document.getElementById("orderItems");
const orderTotal = document.getElementById("orderTotal");
let sizeIdx = 1; // default Medium
let order = [];

Object.keys(MENU).forEach(c => {
  const o = document.createElement("option");
  o.value = c; o.textContent = c;
  catSel.appendChild(o);
});

function currentDrink() {
  return MENU[catSel.value][drinkSel.selectedIndex];
}
function drinkSizes(d) {
  return d.sizes || SIZES;
}
function fillDrinks() {
  drinkSel.innerHTML = "";
  MENU[catSel.value].forEach(d => {
    const o = document.createElement("option");
    o.value = d.name; o.textContent = d.name;
    drinkSel.appendChild(o);
  });
  fillSizes();
}
function fillSizes() {
  const d = currentDrink();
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
  const sizes = drinkSizes(d);
  const i = sizeIdx;
  const sugarPct = Math.round(d.sugar[i] / 50 * 100);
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
  if (!order.length) { orderBox.style.display = "none"; return; }
  orderBox.style.display = "block";
  orderItems.innerHTML = "";
  let tCal = 0, tSugar = 0, tCaf = 0, tCarbs = 0, tFat = 0, hasMacros = true;
  order.forEach((it, idx) => {
    tCal += it.cal; tSugar += it.sugar; tCaf += it.caf;
    if (it.carbs == null || it.fat == null) { hasMacros = false; }
    else { tCarbs += it.carbs; tFat += it.fat; }
    const row = document.createElement("div");
    row.className = "order-item";
    row.innerHTML = `<span>${it.name} &middot; ${it.size}</span><span>${it.cal} cal <button type="button" aria-label="Remove">&times;</button></span>`;
    row.querySelector("button").onclick = () => { order.splice(idx, 1); renderOrder(); };
    orderItems.appendChild(row);
  });
  orderTotal.textContent = `${tCal} cal · ${tSugar} g sugar · ${tCaf} mg caffeine` +
    (hasMacros ? ` · ${tCarbs} g carbs · ${tFat} g fat` : ``);
}
document.getElementById("addBtn").onclick = () => {
  const d = currentDrink();
  const sizes = drinkSizes(d);
  order.push({name: d.name, size: sizes[sizeIdx], cal: d.cal[sizeIdx], sugar: d.sugar[sizeIdx], caf: d.caf[sizeIdx],
    carbs: d.carbs ? d.carbs[sizeIdx] : null, fat: d.fat ? d.fat[sizeIdx] : null});
  renderOrder();
};
document.getElementById("clearBtn").onclick = () => { order = []; renderOrder(); };
catSel.onchange = () => { sizeIdx = 1; fillDrinks(); };
drinkSel.onchange = () => { fillSizes(); };
fillDrinks();