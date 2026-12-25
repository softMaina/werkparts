"""WerkParts demo catalog and transactional inventory holds."""

import secrets
import os
import time
from pathlib import Path

from flask import Flask, request, redirect
from catalog import MODELS, SEED, catalog
from commerce import shop
from operations import ops
from werkzeug.exceptions import HTTPException
from access import access, promote, enabled
from storage import db, close

app = Flask(__name__, static_folder=None)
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


@app.get("/")
def home():
    return redirect(os.getenv("STOREFRONT_URL", "http://127.0.0.1:3000"))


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
@app.delete("/api/holds")
def release(token=None):
    token = token or request.headers.get("X-Reservation")
    if not token:
        return {"error": "Missing reservation."}, 400
    with db().write() as conn:
        conn.execute("DELETE FROM holds WHERE token=?", (token,))
    return "", 204
