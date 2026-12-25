"""Demo checkout, stock receipts and fulfillment."""

import hashlib
import json
import os
import secrets
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from flask import Blueprint, abort, g

from access import audit, enabled, require, payload
from storage import db

shop = Blueprint("shop", __name__)
NEXT = {
    "Confirmed": "Packed",
    "Packed": "Ready for pickup",
    "Ready for pickup": "Collected",
}
# These identifiers only exist in the fixture. Never send a real VIN to a provider.
DEMO_VINS = (
    "WBADEMX0000000001",
    "WBADEMX0000000002",
    "WBADEMX0000000003",
    "WBADEMX0000000004",
)


@shop.post("/api/garage")
@require()
def save_car():
    enabled("garage")
    from app import MODELS

    data = payload()
    model, year = data.get("model"), data.get("year")
    vin = data.get("vin")
    if vin:
        if vin not in DEMO_VINS:
            abort(422, "Only the four sample vehicle codes are supported.")
        model = list(MODELS)[DEMO_VINS.index(vin)]
        year = MODELS[model][0]
    if (
        not isinstance(model, str)
        or model not in MODELS
        or type(year) is not int
        or not MODELS[model][0] <= year <= MODELS[model][1]
    ):
        abort(400, "Select a listed vehicle and year.")
    with db().write() as conn:
        conn.execute(
            """INSERT INTO garage VALUES(?,?,?) ON CONFLICT(buyer)
        DO UPDATE SET model=excluded.model,year=excluded.year""",
            (g.email, model, year),
        )
    return {"model": model, "year": year}


@shop.get("/api/garage")
@require()
def garage():
    enabled("garage")
    car = (
        db()
        .execute("SELECT model,year FROM garage WHERE buyer=?", (g.email,))
        .fetchone()
    )
    return {
        "vehicle": {"model": car[0], "year": car[1]} if car else None,
        "examples": DEMO_VINS,
    }


@shop.put("/api/admin/inventory/<sku>")
@require(admin=True)
def stock(sku):
    from app import catalog

    data = payload()
    qty, supplier = data.get("quantity"), data.get("supplier")
    if (
        type(qty) is not int
        or abs(qty) > 10000
        or not isinstance(supplier, str)
        or not 1 <= len(supplier.strip()) <= 80
    ):
        abort(400, "Use a supplier name and a whole quantity between -10000 and 10000.")
    with db().write() as conn:
        enabled("inventory")
        part = next((p for p in catalog(int(time.time())) if p["sku"] == sku), None)
        if not part:
            abort(404, "Unknown part.")
        if part["stock"] + qty < 0:
            abort(409, "This adjustment would consume reserved stock.")
        adjust(sku, qty, supplier.strip())
        audit("inventory", f"{sku} {qty:+} • {supplier.strip()}")
    return {"stock": part["stock"] + qty}


def adjust(sku, qty, supplier=None):
    db().execute(
        """INSERT INTO inventory VALUES(?,?,?) ON CONFLICT(sku)
    DO UPDATE SET delta=inventory.delta+excluded.delta,
    supplier=COALESCE(?,inventory.supplier)""",
        (sku, qty, supplier or "", supplier),
    )


def event(ref, state):
    db().execute(
        "INSERT INTO events(id,ref,state,created) VALUES(?,?,?,?)",
        (secrets.token_hex(12), ref, state, time.time_ns()),
    )


def simulate(key, total, decline):
    """Pure simulator. No mobile numbers, keys or actual payments."""
    endpoint = os.getenv("SIMULATOR_URL")
    if not endpoint:
        if decline:
            abort(422, "Demo payment declined. Your reservation is still active.")
        return "DEMO-" + key[:12]
    body = json.dumps(dict(key=key, amount=total, decline=decline)).encode()
    try:
        with urlopen(
            Request(endpoint + "/simulate", body, {"Content-Type": "application/json"}),
            timeout=2,
        ) as response:
            result = json.load(response)
            if result["receipt"] != "DEMO-" + key[:12]:
                raise ValueError()
            return result["receipt"]
    except HTTPError as e:
        if e.code == 422:
            abort(422, "Demo payment declined.")
    except (OSError, KeyError, ValueError, TypeError):
        pass
    abort(503, "Simulator unavailable. Retry later.")


@shop.post("/api/orders")
@require()
def checkout():
    from app import SEED

    data = payload()
    token = data.get("token")
    if not isinstance(token, str) or not token:
        abort(400, "Reservation required.")
    key = hashlib.sha256(token.encode()).hexdigest()

    def existing():
        return (
            db()
            .execute(
                "SELECT ref FROM orders WHERE hold_key=? AND buyer=?", (key, g.email)
            )
            .fetchone()
        )

    def selected():
        return dict(
            db().execute(
                "SELECT sku,qty FROM holds WHERE token=? AND expires>?",
                (token, int(time.time())),
            )
        )

    enabled("checkout")
    lines = selected()
    if not lines:
        previous = existing()
        if previous:
            return {"ref": previous[0]}
        abort(409, "Reservation expired or unavailable.")
    prices = {f"WP-{i+1001}": row[3] for i, row in enumerate(SEED)}
    total = sum(prices[k] * v for k, v in lines.items())
    receipt = simulate(key, total, data.get("decline") is True)
    with db().write() as conn:
        enabled("checkout")
        previous = existing()
        if previous:
            return {"ref": previous[0]}
        if selected() != lines:
            abort(409, "Reservation expired or unavailable.")
        ref = "WP-" + secrets.token_hex(5).upper()
        for sku, qty in lines.items():
            adjust(sku, -qty)
        conn.execute("DELETE FROM holds WHERE token=?", (token,))
        conn.execute(
            "INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)",
            (
                ref,
                key,
                g.email,
                json.dumps(lines),
                total,
                receipt,
                "Confirmed",
                int(time.time()),
            ),
        )
        event(ref, "Confirmed")
    return {"ref": ref}, 201


@shop.get("/api/orders")
@require()
def orders():
    return order_list(False)


@shop.get("/api/admin/orders")
@require(admin=True)
def queue():
    return order_list(True)


def order_list(staff):
    sql = "SELECT ref,lines,total,receipt,status,created FROM orders "
    if not staff:
        sql += "WHERE buyer=? "
    rows = db().execute(
        sql + "ORDER BY created DESC,ref LIMIT 100", () if staff else (g.email,)
    )
    orders = []
    for ref, lines, total, receipt, status, created in rows:
        history = [
            dict(state=state, at=ts // 1000000000)
            for state, ts in db().execute(
                "SELECT state,created FROM events WHERE ref=? ORDER BY created", (ref,)
            )
        ]
        orders.append(
            dict(
                ref=ref,
                items=json.loads(lines),
                total=total,
                status=status,
                receipt=receipt,
                created=created,
                history=history,
                next=NEXT.get(status),
            )
        )
    return {"orders": orders}


@shop.patch("/api/admin/orders/<ref>")
@require(admin=True)
def advance(ref):
    target = payload().get("status")
    with db().write() as conn:
        row = conn.execute("SELECT status FROM orders WHERE ref=?", (ref,)).fetchone()
        if not row or not target or NEXT.get(row[0]) != target:
            abort(409, "Refresh and choose the next fulfillment step.")
        conn.execute("UPDATE orders SET status=? WHERE ref=?", (target, ref))
        event(ref, target)
        audit("fulfillment", f"{ref} • {target}")
    return {"status": target}
