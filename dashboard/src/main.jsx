import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import { api, shopURL, allowed, tabs } from "./api";
import { Auth, Garage, Orders } from "./customer";
import { Inventory, Flags } from "./staff";
import "./style.css";

const endpoints = {
  orders: "orders",
  queue: "admin/orders",
  garage: "garage",
  flags: "admin",
};
const components = {
  orders: Orders,
  queue: Orders,
  garage: Garage,
  flags: Flags,
  stock: Inventory,
};

function Dashboard() {
  const [view, setView] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  async function refresh() {
    const id = ++generation.current;
    const user = await api("session");
    if (!user.email) {
      if (id === generation.current) setView({ user });
      return;
    }
    const names = allowed(user);
    const hash = location.hash.slice(1);
    const tab = names.includes(hash) ? hash : "orders";
    const [catalog, data] = await Promise.all([
      api("parts"),
      endpoints[tab] ? api(endpoints[tab]) : null,
    ]);
    if (id === generation.current)
      setView({ user, tab, names, catalog, data, id });
  }
  useEffect(() => {
    function load() {
      setMessage("");
      refresh().catch((e) => setMessage(e.message));
    }
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);
  async function submit(path, data, method) {
    setBusy(true);
    setMessage("");
    try {
      await api(path, data, method);
      if (path === "logout") return location.replace(shopURL);
      if (
        ["register", "login"].includes(path) &&
        location.search === "?checkout"
      )
        return location.replace(shopURL + "?checkout");
      await refresh();
      if (path !== "login" && path !== "register") setMessage("Changes saved.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }
  const { user, names, tab, catalog, data, id } = view || {};
  const Panel = components[tab];
  return (
    <>
      <header>
        <nav className="wrap">
          <a className="logo" href={shopURL}>
            <i />
            WERK<span>PARTS</span>
          </a>
          <a href={shopURL}>← Catalog</a>
          {user?.email && (
            <button
              id="exit"
              disabled={busy}
              onClick={() => submit("logout", {})}
            >
              Sign out
            </button>
          )}
        </nav>
      </header>
      <main className="wrap dashboard">
        <div id="message" role="alert">
          {message}
        </div>
        {!view ? (
          message ? (
            ""
          ) : (
            "Loading account…"
          )
        ) : !user.email ? (
          <Auth
            registration={user.features.registration}
            {...{ submit, busy }}
          />
        ) : (
          <>
            <div className="row">
              <h2>{tabs[tab]}</h2>
              <small>{user.email}</small>
            </div>
            <div className="tabs">
              {names.map((k) => (
                <a
                  className={k === tab ? "selected" : ""}
                  key={k}
                  href={"#" + k}
                >
                  {tabs[k]}
                </a>
              ))}
            </div>
            <Panel
              key={id}
              {...catalog}
              {...{ data, busy, submit }}
              staff={tab === "queue"}
            />
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Dashboard />);
