"""WerkParts demo catalog and transactional inventory holds."""

import secrets
import os
import time
from pathlib import Path

from flask import Flask, request, g
from commerce import shop
from operations import ops
from werkzeug.exceptions import HTTPException
from access import access, promote, enabled
from storage import db, close

app = Flask(__name__, static_folder="public", static_url_path="")
app.config["DATABASE"] = os.getenv("DATABASE_URL") or Path(__file__).with_name(
    "stock.sqlite"
)
app.config.update(
    SECRET_KEY=os.getenv("SECRET_KEY") or secrets.token_hex(32),
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SECURE=os.getenv("HTTPS_ONLY") == "1",
    MAX_CONTENT_LENGTH=16384,
)
app.register_blueprint(ops)
app.register_blueprint(access)
app.register_blueprint(shop)
app.cli.add_command(promote)
app.teardown_appcontext(close)


@app.errorhandler(HTTPException)
def error(e):
    return {"error": e.description}, e.code


@app.after_request
def headers(response):
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    )
    return response


MODELS = {
    "320i · F30": [2013, 2018],
    "520i · F10": [2012, 2016],
    "X3 xDrive20i · F25": [2012, 2017],
    "M3 · F80": [2015, 2018],
}
# Fictional catalog. Fitment masks reference the model order above.
SEED = [
    ("Front brake disc", "Brembo", "Brakes", 14500, 8, "013"),
    ("Oil filter kit", "MANN-FILTER", "Filters", 1850, 24, "012"),
    ("Iridium spark plug", "NGK", "Ignition", 2650, 15, "0123"),
    ("Front brake pad set", "Textar", "Brakes", 8900, 3, "12"),
    ("Engine air filter", "MAHLE", "Filters", 3400, 9, "03"),
    ("Rear shock absorber", "Bilstein", "Suspension", 18750, 2, "02"),
    ("Electric water pump", "Pierburg", "Cooling", 32500, 5, "012"),
    ("Lower control arm", "Lemförder", "Suspension", 12900, 4, "13"),
    ("Ignition coil", "Bosch", "Ignition", 6450, 10, "023"),
]


def catalog(now):
    # One statement gives readers a consistent snapshot while checkout consumes holds.
    balances = {
        sku: (delta, supplier)
        for sku, delta, supplier in db().execute(
            """
        SELECT sku,SUM(change_qty),MAX(supplier) FROM (
          SELECT sku,delta AS change_qty,supplier FROM inventory
          UNION ALL SELECT sku,-qty,'' FROM holds WHERE expires>?
        ) AS changes GROUP BY sku""",
            (now,),
        )
    }
    for i, (name, brand, category, price, stock, mask) in enumerate(SEED):
        sku = f"WP-{1001+i}"
        yield dict(
            sku=sku,
            name=name,
            brand=brand,
            category=category,
            price=price,
            stock=stock + int(balances.get(sku, (0, ""))[0]),
            supplier=balances.get(sku, (0, ""))[1] if g.admin else None,
            photo=i,
            models=[list(MODELS)[int(n)] for n in mask],
        )


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.get("/api/parts")
def parts():
    return {"models": MODELS, "parts": list(catalog(int(time.time())))}


@app.post("/api/holds")
def reserve():
    items = request.get_json()
    if not isinstance(items, dict) or not items or len(items) > len(SEED):
        return {"error": "Choose at least one valid part."}, 400
    with db().write() as conn:
        # Serialize the stock check with the writes to prevent overselling.
        enabled("reservations")
        now = int(time.time())
        conn.execute("DELETE FROM holds WHERE expires<=?", (now,))
        available = {p["sku"]: p for p in catalog(now)}
        total = 0
        for sku, qty in items.items():
            if sku not in available or type(qty) is not int or qty < 1:
                return {"error": "Invalid part or quantity."}, 400
            part = available[sku]
            if qty > part["stock"]:
                return {"error": f"Only {part['stock']} left for {sku}."}, 409
            total += qty * part["price"]
        token = secrets.token_urlsafe(18)
        expires = now + 900
        conn.executemany(
            "INSERT INTO holds VALUES (?,?,?,?)",
            [(token, k, v, expires) for k, v in items.items()],
        )
    return {"token": token, "expires": expires, "total": total}, 201


@app.delete("/api/holds/<token>")
def release(token):
    with db().write() as conn:
        conn.execute("DELETE FROM holds WHERE token=?", (token,))
    return "", 204
