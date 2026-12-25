import { useState } from "react";
import { shopURL, date } from "./api";

export function Auth({ registration, submit, busy }) {
  const [register, setRegister] = useState(false);
  const action = register ? "register" : "login";
  return (
    <section className="box auth">
      <div className="eyebrow">WERKPARTS ACCOUNT</div>
      <h2>{register ? "Create account" : "Welcome back"}</h2>
      <p>
        Track pickup orders and save your BMW. Use a test email and a unique
        demo password.
      </p>
      <form
        id="auth"
        onSubmit={(e) => {
          e.preventDefault();
          submit(action, Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <label>
          Email
          <input type="email" name="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            type="password"
            minLength={12}
            maxLength={128}
            name="password"
            required
            autoComplete={register ? "new-password" : "current-password"}
          />
        </label>
        <small>At least 12 characters</small>
        <button disabled={busy} className="primary">
          {register ? "Create account" : "Sign in"}
        </button>
      </form>
      {registration && (
        <button
          disabled={busy}
          data-auth={register ? "login" : "register"}
          onClick={() => setRegister(!register)}
        >
          {register ? "Already registered? Sign in" : "Create an account"}
        </button>
      )}
    </section>
  );
}

export function Garage({ data: { vehicle, examples }, models, submit, busy }) {
  const [model, setModel] = useState(vehicle?.model || Object.keys(models)[0]);
  const [start, end] = models[model];
  return (
    <section className="box">
      <h3>
        {vehicle ? vehicle.year + " BMW " + vehicle.model : "Choose your BMW"}
      </h3>
      {vehicle && (
        <a href={shopURL + "?model=" + encodeURIComponent(vehicle.model)}>
          Show matching parts →
        </a>
      )}
      <p>
        Save a model and year or try one of the fictional VINs. No real VIN
        lookup.
      </p>
      <form
        id="garage"
        onSubmit={(e) => {
          e.preventDefault();
          submit("garage", {
            model,
            year: Number(e.target.elements.year.value),
          });
        }}
      >
        <label>
          Model
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {Object.keys(models).map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Year
          <select
            name="year"
            key={model}
            defaultValue={vehicle?.model === model ? vehicle.year : start}
          >
            {Array.from({ length: end - start + 1 }, (_, i) => (
              <option key={i}>{i + start}</option>
            ))}
          </select>
        </label>
        <button disabled={busy} className="dark">
          Save vehicle
        </button>
      </form>
      <form
        id="vin"
        onSubmit={(e) => {
          e.preventDefault();
          submit("garage", { vin: e.target.elements.vin.value });
        }}
      >
        <label>
          Demo VIN
          <select name="vin">
            {examples.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <button disabled={busy} className="dark">
          Load sample vehicle
        </button>
      </form>
    </section>
  );
}

export function Orders({ data: { orders }, staff, parts, submit, busy }) {
  if (!orders.length)
    return (
      <section className="box">
        <h3>No orders yet</h3>
        <p>
          Reserve parts, then complete a demo payment to see your order here.
        </p>
        <a href={shopURL}>Browse parts →</a>
      </section>
    );
  return orders.map((o) => (
    <section className="box" key={o.ref}>
      <div className="row">
        <strong>{o.ref}</strong>
        <span className="status">{o.status}</span>
      </div>
      <p>
        {Object.entries(o.items)
          .map(
            ([sku, n]) =>
              n + " × " + (parts.find((p) => p.sku === sku)?.name || sku),
          )
          .join(" · ")}
      </p>
      <div className="row">
        <strong>KES {o.total.toLocaleString("en-US")}</strong>
        <small>{o.receipt}</small>
      </div>
      {!staff && (
        <p>
          <a href={"/api/orders/" + encodeURIComponent(o.ref) + "/email"}>
            Download email preview ↓
          </a>
        </p>
      )}
      <ol>
        {o.history.map((h) => (
          <li key={h.state}>
            {h.state} · {date(h.at)}
          </li>
        ))}
      </ol>
      {staff && o.next && (
        <button
          className="dark"
          disabled={busy}
          data-ref={o.ref}
          onClick={() =>
            submit("admin/orders/" + o.ref, { status: o.next }, "PATCH")
          }
        >
          Move to {o.next}
        </button>
      )}
    </section>
  ));
}
