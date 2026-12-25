const $ = (selector) => document.querySelector(selector);
const modal = $("dialog"),
  model = $("#model"),
  query = $("#query");
const money = (n) => "KES " + n.toLocaleString("en-US");
const read = (key, initial) => JSON.parse(localStorage.getItem(key)) ?? initial;
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const saved = new Set(read("saved", []));
let cart = read("cart", {}),
  hold = read("hold", null);
let user;
let parts = [],
  models,
  category = "All parts",
  savedOnly = false,
  timer;
const item = (sku) => parts.find((p) => p.sku === sku);

async function load() {
  user = await (await fetch("/api/session")).json();
  $("#account").textContent = user.admin
    ? "Staff"
    : user.email
      ? "Orders"
      : "Account";
  const response = await fetch("/api/parts");
  if (!response.ok) throw Error("Catalog unavailable");
  ({ parts, models } = await response.json());
  if (model.options.length === 1) {
    for (const name in models) model.add(new Option(name, name));
    const params = new URLSearchParams(location.search);
    if (Object.hasOwn(models, params.get("model")))
      model.value = params.get("model");
    if (params.has("checkout")) showCart();
  }
  render();
}

function photo(p) {
  return `<span class="photo" style="background-position:${(p.photo % 3) * 50}% ${Math.floor(p.photo / 3) * 50}%"></span>`;
}

function addButton(p, full = false) {
  const short = p.stock <= (cart[p.sku] || 0);
  return `<button class="${full ? "primary" : "add"}" data-add="${p.sku}"
    aria-label="Add ${p.name} to cart" ${short ? "disabled" : ""}>
    ${full ? (short ? "No more stock" : "Add to cart") : "+"}</button>`;
}

function card(p) {
  return `<article>
    <button class="save" aria-label="Save ${p.name}" aria-pressed="${saved.has(p.sku)}"
      data-save="${p.sku}">${$("#saved svg").outerHTML}</button>
    <button class="photoButton" aria-label="View ${p.name}" data-view="${p.sku}" style="width:100%">${photo(p)}</button>
    <small>${p.brand} · ${p.sku}</small>
    <button class="name" data-view="${p.sku}">${p.name}</button>
    <span class="stock">${p.stock ? "● " + p.stock + " in stock" : "Out of stock"}</span>
    <div class="row"><strong>${money(p.price)}</strong>${addButton(p)}</div>
  </article>`;
}

function render() {
  $("#count").textContent = Object.values(cart).reduce((a, b) => a + b, 0);
  $("#title").textContent = savedOnly ? "Saved parts" : "Parts catalog";
  const groups = new Set(["All parts", ...parts.map((p) => p.category)]);
  $("#filters").innerHTML = [...groups]
    .map(
      (c) =>
        `<button data-category="${c}" class="${c === category ? "active" : ""}">${c}</button>`,
    )
    .join("");
  const term = query.value.toLowerCase().trim();
  const results = parts
    .filter(
      (p) =>
        (!savedOnly || saved.has(p.sku)) &&
        (!model.value || p.models.includes(model.value)) &&
        (category === "All parts" || category === p.category) &&
        term.split(/\s+/).every(
          (t) =>
            p.sku.toLowerCase().includes(t) ||
            (p.name + " " + p.brand)
              .toLowerCase()
              .split(" ")
              .some((word) => word.startsWith(t)),
        ),
    )
    .sort((a, b) => (a.price - b.price) * $("#sort").value);
  $("#grid").innerHTML =
    results.map(card).join("") ||
    '<div class="empty"><h2>No matching parts</h2><p>Try another search or save parts using the heart.</p><button class="dark" data-reset>Browse all parts</button></div>';
}

function show(html) {
  $("#panel").innerHTML = html;
  if (!modal.open) modal.showModal();
}

function detail(p) {
  show(`${photo(p)}<small>${p.brand} · ${p.sku}</small>
    <h2 id="heading">${p.name}</h2>
    <div class="row"><strong>${money(p.price)}</strong>${p.stock} in stock</div>
    <h3>Example fitment</h3>
    ${p.models.map((m) => `<p>BMW ${m} (${models[m].join("–")})</p>`).join("")}
    <small>Illustrative data only. Verify fitment with a real supplier before buying.</small>
    ${addButton(p, true)}`);
}

function showCart(message = "") {
  const lines = Object.entries(cart);
  const total = lines.reduce((sum, [sku, n]) => sum + item(sku).price * n, 0);
  const active = hold && hold.expires * 1000 > Date.now();
  show(`<h2 id="heading">Your cart</h2>
    ${
      active
        ? `<h3>Reserved until ${new Date(hold.expires * 1000).toLocaleTimeString()}</h3>
      ${Object.entries(hold.items)
        .map(([sku, n]) => `<p>${n} × ${item(sku).name}</p>`)
        .join("")}
      <div class="row">${money(hold.total)} <button data-release>Release stock</button></div>
      ${
        user.features.checkout
          ? user.email
            ? `<p>Demo mobile money · Nairobi pickup</p>
      <select id="outcome" aria-label="Payment outcome"><option value="ok">Simulate success</option><option value="fail">Simulate decline</option></select>
      <button data-pay class="primary">Place demo order</button>`
            : '<a class="primary" style="display:block;margin:16px 0" href="/account.html?checkout">Sign in to check out →</a>'
          : "<p>Checkout paused</p>"
      }<hr>`
        : ""
    }
    ${lines
      .map(
        ([sku, n]) => `<div class="line">
      <div>${item(sku).name}<br><small>${money(item(sku).price * n)}</small></div>
      <button data-minus="${sku}" aria-label="Decrease ${sku}">−</button>${n}
      <button data-add="${sku}" aria-label="Increase ${sku}" ${n >= item(sku).stock ? "disabled" : ""}>+</button></div>`,
      )
      .join("")}
    ${
      lines.length
        ? `<div class="line"><strong>Total</strong>${money(total)}</div>
      <small>Demo reservation only. No payment or shipping.</small>
      ${active ? "<p>Release your current reservation before reserving again.</p>" : !user.features.reservations ? "<p>Reservations paused</p>" : '<button class="primary" data-reserve>Reserve for 15 minutes</button>'}`
        : '<p>No unreserved items.</p><button class="dark" data-back>Continue browsing</button>'
    }
    <p role="alert" id="error"></p>`);
  $("#error").textContent = message;
}

async function changeHold(release) {
  const snapshot = { ...cart };
  show('<h2 id="heading">Updating stock…</h2>');
  try {
    const response = release
      ? await fetch("/api/holds", {
          headers: { "X-Reservation": hold.token },
          method: "DELETE",
        })
      : await fetch("/api/holds", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(snapshot),
        });
    if (!response.ok) {
      const { error } = await response.json();
      await load();
      return showCart(error);
    }
    hold = release ? null : { ...(await response.json()), items: snapshot };
    store("hold", hold);
    if (!release) store("cart", (cart = {}));
    await load();
    showCart();
  } catch {
    showCart("Could not confirm stock. Refresh before trying again.");
  }
}

function browse(onlySaved) {
  savedOnly = onlySaved && !savedOnly;
  $("#saved").setAttribute("aria-pressed", String(savedOnly));
  category = "All parts";
  model.value = query.value = "";
  render();
  $("main").scrollIntoView();
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const d = button.dataset;
  if (d.view) return detail(item(d.view));
  if (d.save) {
    if (saved.has(d.save)) saved.delete(d.save);
    else saved.add(d.save);
    store("saved", [...saved]);
  }
  if (d.category) category = d.category;
  if ("reset" in d) return browse(false);
  if ("pay" in d) return pay(button);
  if ("reserve" in d) return changeHold(false);
  if ("release" in d) return changeHold(true);
  if ("back" in d) return modal.close();
  if (d.add || d.minus) {
    const sku = d.add || d.minus;
    cart[sku] = (cart[sku] || 0) + (d.add ? 1 : -1);
    if (!cart[sku]) delete cart[sku];
    store("cart", cart);
    if (modal.open) showCart();
    else {
      $("#toast").textContent = item(sku).name + " added";
      clearTimeout(timer);
      timer = setTimeout(() => ($("#toast").textContent = ""), 1800);
    }
  }
  if (d.save || d.category || d.add || d.minus) render();
});

$("#close").onclick = () => modal.close();
$("#cart").onclick = () => showCart();
$("#saved").onclick = () => browse(true);
async function pay(button) {
  button.disabled = true;
  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: hold.token,
        decline: $("#outcome").value === "fail",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    store("hold", (hold = null));
    location.assign("/account.html#orders");
  } catch (error) {
    showCart(error.message);
  }
}
$("#browse").onclick = () => browse(false);
$("#sort").onchange = model.onchange = query.oninput = render;
$("form").onsubmit = (event) => {
  event.preventDefault();
  render();
  $("main").scrollIntoView();
};
setInterval(() => {
  if (hold && hold.expires * 1000 <= Date.now()) {
    store("hold", (hold = null));
    load().then(() => {
      if (modal.open && $("#error")) showCart("Your hold expired.");
    });
  }
}, 1000);
load().catch(
  () => ($("#grid").textContent = "Catalog unavailable. Please reload."),
);
