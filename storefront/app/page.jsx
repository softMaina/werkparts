"use client";
import { useEffect, useRef, useState } from "react";
import { Card, Heart, Detail } from "./parts";
import { Cart } from "./cart";
import { api, post, filterParts, read } from "./shop";

function Modal({ children, close, busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <button id="close" aria-label="Close" disabled={busy} onClick={close}>
        ×
      </button>
      <div id="panel">{children}</div>
    </dialog>
  );
}
const initial = {
  query: "",
  category: "All parts",
  onlySaved: false,
  model: "",
  sort: 0,
};

export default function Storefront() {
  const [filters, setFilters] = useState(initial);
  const [user, setUser] = useState(null);
  const [{ parts, models }, setCatalog] = useState({ parts: [], models: {} });
  const [saved, setSaved] = useState([]);
  const [cart, setCart] = useState({});
  const [hold, setHold] = useState(null);
  const [panel, setPanel] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [toast, setToast] = useState("");
  const main = useRef(null);
  const detail = parts.find((p) => p.sku === panel);
  const results = filterParts(parts, { ...filters, saved });
  function filter(update) {
    setFilters((prev) => ({ ...prev, ...update }));
  }
  function open(value) {
    setMessage("");
    setPanel(value);
  }
  function close() {
    open("");
  }
  function browse(onlySaved = false) {
    setFilters({ ...initial, onlySaved });
    main.current.scrollIntoView();
  }
  function persist(key, value, set) {
    set(value);
    localStorage.setItem(key, JSON.stringify(value));
  }
  async function refresh() {
    const [data, session] = await Promise.all([api("parts"), api("session")]);
    setUser(session);
    setCatalog(data);
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setCart(read("cart", {}));
    setSaved(read("saved", []));
    setHold(read("hold", null));
    refresh()
      .then(() => {
        if (params.has("checkout")) open("cart");
      })
      .catch(() => setMessage("Catalog unavailable. Reload to retry."));
    if (params.has("model")) filter({ model: params.get("model") });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 1800);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (!hold) return;
    const id = setTimeout(
      () => {
        persist("hold", null, setHold);
        setMessage("Your reservation expired.");
        refresh().catch(() => setMessage("Refresh to check availability."));
      },
      Math.max(0, hold.expires * 1000 - Date.now()),
    );
    return () => clearTimeout(id);
  }, [hold]);
  function change(p, delta) {
    const next = { ...cart },
      n = (cart[p.sku] || 0) + delta;
    if (n > 0) next[p.sku] = n;
    else delete next[p.sku];
    persist("cart", next, setCart);
    if (detail) open("cart");
    else if (!panel) setToast(p.name + " added");
  }
  function save(sku) {
    persist(
      "saved",
      saved.includes(sku) ? saved.filter((s) => s !== sku) : [...saved, sku],
      setSaved,
    );
  }
  async function transact(action, decline = false) {
    setBusy(true);
    setMessage("");
    try {
      if (action === "pay") {
        await post("orders", { token: hold.token, decline });
        persist("hold", null, setHold);
        location.assign("/account/#orders");
        return;
      }
      if (action === "release") {
        await api("holds", {
          method: "DELETE",
          headers: { "X-Reservation": hold.token },
        });
        persist("hold", null, setHold);
      } else {
        const receipt = await post("holds", cart);
        persist("hold", { ...receipt, items: cart }, setHold);
        persist("cart", {}, setCart);
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      try {
        await refresh();
      } catch {
        setMessage("Refresh to confirm stock.");
      }
      setBusy(false);
    }
  }
  return (
    <>
      <header>
        <nav className="wrap">
          <a className="logo" href="/">
            <i />
            WERK<span>PARTS</span>
          </a>
          <button id="browse" onClick={() => browse()}>
            Catalog
          </button>
          <button
            id="saved"
            aria-pressed={filters.onlySaved}
            onClick={() => browse(!filters.onlySaved)}
          >
            <Heart />
            Saved
          </button>
          <a href="/account/" id="account">
            {user?.admin ? "Staff" : user?.email ? "Orders" : "Account"}
          </a>
          <button id="cart" disabled={!user} onClick={() => open("cart")}>
            <svg viewBox="0 0 24 24">
              <path d="M1 3h3l3 13h13l2-10H5M9 20h.1m9 0h.1" />
            </svg>
            Cart{" "}
            <b id="count">{Object.values(cart).reduce((a, b) => a + b, 0)}</b>
          </button>
        </nav>
      </header>
      <section className="hero">
        <div className="wrap">
          <div className="eyebrow">BMW SPARE PARTS</div>
          <h1>
            Find your fit<span>.</span>
          </h1>
          <p>Search by part, brand or reference number.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              main.current.scrollIntoView();
            }}
          >
            <select
              id="model"
              aria-label="Filter by BMW model"
              value={filters.model}
              onChange={(e) => filter({ model: e.target.value })}
            >
              <option value="">All BMW models</option>
              {Object.keys(models).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <input
              id="query"
              type="search"
              placeholder="Try “oil filter” or WP-1002"
              aria-label="Search parts"
              value={filters.query}
              onChange={(e) => filter({ query: e.target.value })}
            />
            <button className="primary" aria-label="Search">
              <svg viewBox="0 0 24 24">
                <circle cx="10" cy="10" r="7" />
                <path d="m15 15 6 6" />
              </svg>
            </button>
          </form>
        </div>
      </section>
      <main ref={main} className="wrap">
        <div className="row">
          <h2>{filters.onlySaved ? "Saved parts" : "Parts catalog"}</h2>
          <select
            id="sort"
            aria-label="Sort parts"
            value={filters.sort}
            onChange={(e) => filter({ sort: Number(e.target.value) })}
          >
            <option value="0">Featured</option>
            <option value="1">Price low to high</option>
            <option value="-1">Price high to low</option>
          </select>
        </div>
        <div id="filters">
          {[...new Set(["All parts", ...parts.map((p) => p.category)])].map(
            (c) => (
              <button
                key={c}
                className={c === filters.category ? "active" : ""}
                onClick={() => filter({ category: c })}
              >
                {c}
              </button>
            ),
          )}
        </div>
        {!panel && message && <p role="alert">{message}</p>}
        <div id="grid">
          {!user ? (
            message ? (
              ""
            ) : (
              "Loading parts…"
            )
          ) : results.length ? (
            results.map((p) => (
              <Card
                key={p.sku}
                part={p}
                saved={saved.includes(p.sku)}
                onSave={() => save(p.sku)}
                onOpen={() => open(p.sku)}
                quantity={cart[p.sku] || 0}
                onAdd={() => change(p, 1)}
              />
            ))
          ) : (
            <div className="empty">
              <h2>No matching parts</h2>
              <p>Try another search or save parts using the heart.</p>
              <button className="dark" onClick={() => browse()}>
                Browse all parts
              </button>
            </div>
          )}
        </div>
      </main>
      <footer className="wrap">
        Independent portfolio demo · Nairobi, Kenya · Illustrative stock, prices
        and fitment only. Unaffiliated with BMW.
      </footer>
      {panel && (
        <Modal busy={busy} close={close}>
          {detail ? (
            <Detail
              part={detail}
              models={models}
              quantity={cart[detail.sku] || 0}
              onAdd={() => change(detail, 1)}
            />
          ) : (
            <Cart
              {...{ cart, hold, parts, user, busy, change, close }}
              reserve={() => transact("reserve")}
              release={() => transact("release")}
              pay={(decline) => transact("pay", decline)}
            />
          )}
          {message && <p role="alert">{message}</p>}
        </Modal>
      )}
      <div role="status" id="toast">
        {toast}
      </div>
    </>
  );
}
