const $ = (s) => document.querySelector(s);
const root = $("#workspace");
const money = (n) => "KES " + n.toLocaleString("en-US");
const date = (t) => new Date(t * 1000).toLocaleString();
function safe(value) {
  const el = document.createElement("span");
  el.textContent = String(value);
  return el.innerHTML.replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
async function api(path, data, method = "POST") {
  const res = await fetch(
    "/api/" + path,
    data
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed.");
  return result;
}
function report(error) {
  $("#message").textContent = error.message;
}
let user, catalog;
function auth(register = false) {
  root.innerHTML = `<section class="box auth">
 <div class="eyebrow">WERKPARTS ACCOUNT</div>
 <h2>${register ? "Create account" : "Welcome back"}</h2>
 <p>Track pickup orders and save your BMW. Use a test email and a unique demo password.</p>
 <form id="auth" data-action="${register ? "register" : "login"}">
 <label>Email<input type="email" name="email" required autocomplete="email"></label>
 <label>Password<input type="password" minlength="12" maxlength="128" name="password" required autocomplete="${register ? "new-password" : "current-password"}"></label>
 <small>At least 12 characters</small>
 <button class="primary">${register ? "Create account" : "Sign in"}</button></form>
 ${user.features.registration ? `<button data-auth="${register ? "login" : "register"}">${register ? "Already registered? Sign in" : "Create an account"}</button>` : ""}</section>`;
}
const tabs = {
  orders: "My orders",
  garage: "My garage",
  queue: "Fulfillment",
  stock: "Inventory",
  flags: "Feature flags",
};
async function dashboard() {
  user = await api("session");
  if (!user.email) return auth();
  $("#exit").hidden = false;
  const allowed = [
    "orders",
    ...(user.features.garage ? ["garage"] : []),
    ...(user.admin
      ? ["queue", ...(user.features.inventory ? ["stock"] : []), "flags"]
      : []),
  ];
  const key = allowed.includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "orders";
  catalog = await api("parts");
  const content =
    key === "flags"
      ? await switches()
      : key === "stock"
        ? inventory()
        : key === "garage"
          ? await garage()
          : await orders(key === "queue");
  root.innerHTML = `<div class="row"><h2>${tabs[key]}</h2><small>${safe(user.email)}</small></div>
 <div class="tabs">${allowed.map((k) => `<a class="${k === key ? "selected" : ""}" href="#${k}">${tabs[k]}</a>`).join("")}</div>${content}`;
}
async function orders(staff) {
  const { orders } = await api(staff ? "admin/orders" : "orders");
  if (!orders.length)
    return '<section class="box"><h3>No orders yet</h3><p>Reserve parts, then complete a demo payment to see your order here.</p><a href="/">Browse parts →</a></section>';
  return orders
    .map(
      (o) => `<section class="box">
 <div class="row"><strong>${safe(o.ref)}</strong><span class="status">${safe(o.status)}</span></div>
 <p>${Object.entries(o.items)
   .map(
     ([sku, n]) =>
       n + " × " + safe(catalog.parts.find((p) => p.sku === sku).name),
   )
   .join(" · ")}</p>
 <div class="row"><strong>${money(o.total)}</strong><small>${safe(o.receipt)}</small></div>
 ${staff ? "" : `<p><a href="/api/orders/${encodeURIComponent(o.ref)}/email">Download email preview ↓</a></p>`}
 <ol>${o.history.map((h) => `<li>${safe(h.state)} · ${date(h.at)}</li>`).join("")}</ol>
 ${staff && o.next ? `<button class="dark" data-ref="${safe(o.ref)}" data-status="${safe(o.next)}">Move to ${safe(o.next)}</button>` : ""}
 </section>`,
    )
    .join("");
}
async function garage() {
  const { vehicle, examples } = await api("garage");
  return `<section class="box"><h3>${vehicle ? safe(vehicle.year + " BMW " + vehicle.model) : "Choose your BMW"}</h3>
 ${vehicle ? `<a href="/?model=${encodeURIComponent(vehicle.model)}">Show matching parts →</a>` : ""}
 <p>Save a model and year or try one of the fictional VINs. No real VIN lookup.</p>
 <form id="garage"><label>Model<select name="model" id="vehicle">${Object.keys(
   catalog.models,
 )
   .map((m) => `<option>${safe(m)}</option>`)
   .join("")}</select></label>
 <label>Year<select name="year" id="year"></select></label><button class="dark">Save vehicle</button></form>
 <form id="vin"><label>Demo VIN<select name="vin">${examples.map((v) => `<option>${v}</option>`).join("")}</select></label><button class="dark">Load sample vehicle</button></form></section>`;
}
function years() {
  const [start, end] = catalog.models[$("#vehicle").value];
  $("#year").innerHTML = Array.from(
    { length: end - start + 1 },
    (_, i) => `<option>${i + start}</option>`,
  ).join("");
}
function inventory() {
  const low = catalog.parts.filter((p) => p.stock <= 3).length;
  return `<p>${low} parts at or below 3 available units. Enter a signed adjustment to receive or remove stock. Zero updates the supplier only.</p>
 ${catalog.parts
   .map(
     (
       p,
     ) => `<section class="box"><div class="row"><strong>${p.name} · ${p.sku}</strong><span class="status">${p.stock} available</span></div>
 <form data-sku="${p.sku}"><label>Supplier<input name="supplier" required maxlength="80" value="${safe(p.supplier)}"></label>
 <label>Adjustment<input name="quantity" required type="number" min="-10000" max="10000" value="0"></label><button class="dark">Apply</button></form></section>`,
   )
   .join("")}`;
}
async function switches() {
  const data = await api("admin");
  return `<section class="box"><h3>Store controls</h3><p>Changes affect all shoppers immediately on their next request. Existing orders remain accessible.</p>
 ${Object.entries(data.features)
   .map(
     ([key, on]) => `<div class="line"><strong>${key}</strong>
 <button role="switch" aria-label="${key}" aria-checked="${on}" data-flag="${key}" ${data.locked.includes(key) ? "disabled" : ""}>${on ? "On" : "Off"}</button></div>`,
   )
   .join("")}</section>
 <section class="box"><h3>Recent staff activity</h3>${data.changes.map(([actor, action, detail, t]) => `<p>${safe(action)} · ${safe(detail)}<br><small>${date(t)} · ${safe(actor)}</small></p>`).join("")}</section>`;
}
async function refresh() {
  await dashboard();
  if ($("#vehicle")) years();
}
root.onchange = (e) => {
  if (e.target.id === "vehicle") years();
};
root.onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    data = Object.fromEntries(new FormData(f));
  e.submitter.disabled = true;
  try {
    if (f.id === "auth") {
      await api(f.dataset.action, data);
      if (location.search === "?checkout")
        return location.replace("/?checkout");
    } else if (f.dataset.sku) {
      await api(
        "admin/inventory/" + f.dataset.sku,
        { ...data, quantity: Number(data.quantity) },
        "PUT",
      );
    } else
      await api(
        "garage",
        f.id === "vin" ? data : { ...data, year: Number(data.year) },
      );
    await refresh();
    report({ message: "Changes saved." });
  } catch (err) {
    report(err);
  } finally {
    e.submitter.disabled = false;
  }
};
root.onclick = async (e) => {
  const b = e.target.closest(
    "button[type],button[data-flag],button[data-ref],button[data-auth]",
  );
  if (!b) return;
  const { flag, ref, status, auth: mode } = b.dataset;
  if (mode) return auth(mode === "register");
  b.disabled = true;
  try {
    if (flag)
      await api(
        "admin/flags/" + flag,
        { enabled: b.getAttribute("aria-checked") !== "true" },
        "PUT",
      );
    if (ref) await api("admin/orders/" + ref, { status }, "PATCH");
    await refresh();
  } catch (err) {
    report(err);
  } finally {
    b.disabled = false;
  }
};
$("#exit").onclick = async () => {
  try {
    await api("logout", {});
    location.replace("/");
  } catch (err) {
    report(err);
  }
};
window.onhashchange = () => {
  report({ message: "" });
  refresh().catch(report);
};
refresh().catch(report);
