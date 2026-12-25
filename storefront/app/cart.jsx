import { useState } from "react";
import { money } from "./shop";

export function Cart({
  cart,
  hold,
  parts,
  user,
  busy,
  change,
  reserve,
  release,
  pay,
  close,
}) {
  const [decline, setDecline] = useState(false);
  const lines = parts.filter((p) => cart[p.sku]);
  const total = lines.reduce((sum, p) => sum + p.price * cart[p.sku], 0);
  return (
    <>
      <h2 id="heading">Your cart</h2>
      {hold && (
        <>
          <h3>
            Reserved until {new Date(hold.expires * 1000).toLocaleTimeString()}
          </h3>
          {parts
            .filter((p) => hold.items[p.sku])
            .map((p) => (
              <p key={p.sku}>
                {hold.items[p.sku]} × {p.name}
              </p>
            ))}
          <div className="row">
            {money(hold.total)}
            <button data-release="" disabled={busy} onClick={release}>
              Release stock
            </button>
          </div>
          {!user.features.checkout ? (
            <p>Checkout paused</p>
          ) : !user.email ? (
            <a
              className="primary"
              style={{ display: "block", margin: "16px 0" }}
              href="/account/?checkout"
            >
              Sign in to check out →
            </a>
          ) : (
            <>
              <p>Demo mobile money · Nairobi pickup</p>
              <select
                id="outcome"
                aria-label="Payment outcome"
                value={decline ? "fail" : "ok"}
                onChange={(e) => setDecline(e.target.value === "fail")}
              >
                <option value="ok">Simulate success</option>
                <option value="fail">Simulate decline</option>
              </select>
              <button
                data-pay=""
                disabled={busy}
                className="primary"
                onClick={() => {
                  pay(decline);
                  setDecline(false);
                }}
              >
                Place demo order
              </button>
            </>
          )}
          <hr />
        </>
      )}
      {lines.map((p) => (
        <div key={p.sku} className="line">
          <div>
            {p.name}
            <br />
            <small>{money(p.price * cart[p.sku])}</small>
          </div>
          <button
            disabled={busy}
            aria-label={"Decrease " + p.sku}
            onClick={() => change(p, -1)}
          >
            −
          </button>
          {cart[p.sku]}
          <button
            disabled={busy || cart[p.sku] >= p.stock}
            aria-label={"Increase " + p.sku}
            onClick={() => change(p, 1)}
          >
            +
          </button>
        </div>
      ))}
      {lines.length ? (
        <>
          <div className="line">
            <strong>Total</strong>
            {money(total)}
          </div>
          <small>Demo reservation only. No payment or shipping.</small>
          {hold ? (
            <p>Release your current reservation before reserving again.</p>
          ) : !user.features.reservations ? (
            <p>Reservations paused</p>
          ) : (
            <button
              className="primary"
              disabled={busy}
              data-reserve=""
              onClick={reserve}
            >
              Reserve for 15 minutes
            </button>
          )}
        </>
      ) : (
        <>
          {!hold && <p>Your cart is empty.</p>}
          <button className="dark" disabled={busy} onClick={close}>
            Continue browsing
          </button>
        </>
      )}
    </>
  );
}
