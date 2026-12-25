"""WerkParts demo catalog and transactional inventory holds."""
import secrets
import sqlite3
import time
from pathlib import Path

from flask import Flask, g, request

app = Flask(__name__, static_folder="public", static_url_path="")
app.config["DATABASE"] = Path(__file__).with_name("stock.sqlite")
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


def db():
    if "db" not in g:
        conn = g.db = sqlite3.connect(app.config["DATABASE"])
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("""CREATE TABLE IF NOT EXISTS holds(
            token TEXT, sku TEXT, qty INTEGER CHECK(qty>0), expires INTEGER,
            PRIMARY KEY(token, sku))""")
    return g.db


@app.teardown_appcontext
def close(_):
    if "db" in g:
        g.db.close()


def catalog(now):
    held = dict(db().execute(
        "SELECT sku, sum(qty) FROM holds WHERE expires>? GROUP BY sku", (now,)
    ))
    for i, (name, brand, category, price, stock, mask) in enumerate(SEED):
        sku = f"WP-{1001+i}"
        yield dict(sku=sku, name=name, brand=brand, category=category,
                   price=price, stock=stock-held.get(sku, 0), photo=i,
                   models=[list(MODELS)[int(n)] for n in mask])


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
    with db() as conn:
        # Serialize the stock check with the writes to prevent overselling.
        conn.execute("BEGIN IMMEDIATE")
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
        conn.executemany("INSERT INTO holds VALUES (?,?,?,?)",
                         [(token, k, v, expires) for k, v in items.items()])
    return {"token": token, "expires": expires, "total": total}, 201


@app.delete("/api/holds/<token>")
def release(token):
    with db() as conn:
        conn.execute("DELETE FROM holds WHERE token=?", (token,))
    return "", 204
