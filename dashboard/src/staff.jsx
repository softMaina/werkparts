import { date } from "./api";
export function Inventory({ parts, busy, submit }) {
  return (
    <>
      <p>
        {parts.filter((p) => p.stock <= 3).length} parts at or below 3 available
        units. Enter a signed adjustment to receive or remove stock. Zero
        updates the supplier only.
      </p>
      {parts.map((p) => (
        <section className="box" key={p.sku}>
          <div className="row">
            <strong>
              {p.name} · {p.sku}
            </strong>
            <span className="status">{p.stock} available</span>
          </div>
          <form
            data-sku={p.sku}
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              submit(
                "admin/inventory/" + p.sku,
                {
                  supplier: fields.get("supplier"),
                  quantity: Number(fields.get("quantity")),
                },
                "PUT",
              );
            }}
          >
            <label>
              Supplier
              <input
                name="supplier"
                required
                maxLength={80}
                defaultValue={p.supplier}
              />
            </label>
            <label>
              Adjustment
              <input
                name="quantity"
                required
                type="number"
                min="-10000"
                max="10000"
                defaultValue="0"
              />
            </label>
            <button className="dark" disabled={busy}>
              Apply
            </button>
          </form>
        </section>
      ))}
    </>
  );
}
export function Flags({ data, busy, submit }) {
  return (
    <>
      <section className="box">
        <h3>Store controls</h3>
        <p>
          Changes affect all shoppers on their next request. Existing orders
          remain accessible.
        </p>
        {Object.entries(data.features).map(([key, on]) => (
          <div className="line" key={key}>
            <strong>
              {key}
              {data.locked.includes(key) && " (locked)"}
            </strong>
            <button
              role="switch"
              aria-label={key}
              aria-checked={on}
              data-flag={key}
              disabled={busy || data.locked.includes(key)}
              onClick={() =>
                submit("admin/flags/" + key, { enabled: !on }, "PUT")
              }
            >
              {on ? "On" : "Off"}
            </button>
          </div>
        ))}
      </section>
      <section className="box">
        <h3>Recent staff activity</h3>
        {data.changes.map(([actor, action, detail, t], i) => (
          <p key={i}>
            {action} · {detail}
            <br />
            <small>
              {date(t)} · {actor}
            </small>
          </p>
        ))}
      </section>
    </>
  );
}
