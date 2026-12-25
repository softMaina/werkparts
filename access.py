"""Server-enforced switches, sessions and privileged operations."""

import os
import re
import secrets
import time
from functools import wraps

import click
from flask.cli import with_appcontext
from flask import Blueprint, abort, g, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from storage import db

access = Blueprint("access", __name__)
DEFAULTS = {
    "registration": True,
    "reservations": True,
    "checkout": True,
    "garage": True,
    "inventory": True,
}


def flags():
    result = {
        **DEFAULTS,
        **{k: bool(v) for k, v in db().execute("SELECT name, enabled FROM flags")},
    }
    for key in result:
        override = os.getenv("FEATURE_" + key.upper())
        if override is not None:
            result[key] = override.lower() in ("true", "1", "on")
    return result


def enabled(name):
    if not flags()[name]:
        abort(403, "This feature is paused.")


def audit(action, detail):
    db().execute(
        "INSERT INTO changes VALUES (?,?,?,?,?)",
        (secrets.token_hex(12), g.email, action, detail, int(time.time())),
    )


def require(admin=False):
    def decorate(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if not g.email:
                abort(401, "Please sign in.")
            if admin and not g.admin:
                abort(403, "Staff access required.")
            return fn(*args, **kwargs)

        return wrapper

    return decorate


def payload():
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400, "Expected a JSON object.")
    return data


@access.before_app_request
def identify():
    if not request.path.startswith("/api/"):
        return
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        if request.headers.get("Sec-Fetch-Site") == "cross-site" or (
            request.origin
            and request.origin
            not in {
                request.host_url.rstrip("/"),
                os.getenv("STOREFRONT_URL", "http://127.0.0.1:3000").rstrip("/"),
            }
        ):
            abort(403, "Cross-site request rejected.")
        if request.method != "DELETE" and not request.is_json:
            abort(415, "JSON required.")
    g.email = session.get("email")
    g.admin = False
    if g.email:
        row = (
            db().execute("SELECT role FROM users WHERE email=?", (g.email,)).fetchone()
        )
        if not row:
            g.email = None
        else:
            g.admin = row[0] == "admin"


@access.get("/api/session")
def identity():
    return {"email": g.email, "admin": g.admin, "features": flags()}


@access.post("/api/register")
@access.post("/api/login")
def login():
    data = payload()
    email, password = data.get("email"), data.get("password")
    if (
        not isinstance(email, str)
        or not isinstance(password, str)
        or len(password) > 128
    ):
        abort(400, "Invalid credentials.")
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        abort(400, "Enter a valid email.")
    if request.path.endswith("register"):
        enabled("registration")
        if len(password) < 12:
            abort(400, "Use at least 12 characters.")
        digest = generate_password_hash(password, method="pbkdf2:sha256:1000000")
        with db().write() as conn:
            if not conn.execute(
                "INSERT INTO users VALUES (?,?,'customer') ON CONFLICT DO NOTHING",
                (email, digest),
            ).rowcount:
                abort(409, "Account already exists.")
    else:
        row = (
            db()
            .execute("SELECT password_hash FROM users WHERE email=?", (email,))
            .fetchone()
        )
        if not row or not check_password_hash(row[0], password):
            abort(401, "Incorrect email or password.")
    session.clear()
    session["email"] = g.email = email
    identify()
    return identity()


@access.post("/api/logout")
def logout():
    session.clear()
    return {}, 200


@access.get("/api/admin")
@require(admin=True)
def controls():
    changes = db().execute(
        "SELECT actor,action,detail,created FROM changes ORDER BY created DESC,id DESC LIMIT 20"
    )
    return {
        "features": flags(),
        "locked": [k for k in DEFAULTS if "FEATURE_" + k.upper() in os.environ],
        "changes": [list(row) for row in changes],
    }


@access.put("/api/admin/flags/<name>")
@require(admin=True)
def toggle(name):
    value = payload().get("enabled")
    if name not in DEFAULTS or type(value) is not bool:
        abort(400, "Unknown switch or invalid value.")
    if "FEATURE_" + name.upper() in os.environ:
        abort(409, "Environment override is active.")
    with db().write() as conn:
        conn.execute(
            "INSERT INTO flags VALUES (?,?) ON CONFLICT(name) DO UPDATE SET enabled=excluded.enabled",
            (name, int(value)),
        )
        audit("flag", f"{name} = {value}")
    return controls()


@click.command("promote")
@click.argument("email")
@with_appcontext
def promote(email):
    """Grant staff privileges to an existing account from the host only."""
    with db().write() as conn:
        if not conn.execute(
            "UPDATE users SET role='admin' WHERE email=?", (email.lower(),)
        ).rowcount:
            raise click.ClickException("Register that account first.")
        g.email = "host"
        audit("promote", email.lower())
    click.echo("Staff access enabled.")
