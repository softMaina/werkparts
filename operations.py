"""Service health, optional shared throttling, and order outbox adapters."""

import hashlib
import json
import os
import time
from email.message import EmailMessage
from functools import lru_cache

import click
from flask import Blueprint, Response, abort, g, request
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from redis import Redis, RedisError

from access import require
from storage import db

ops = Blueprint("ops", __name__)
calls = Counter(
    "werk_http_requests", "Responses by route and status", ["route", "status"]
)
duration = Histogram("werk_http_duration_seconds", "Request time by route", ["route"])


@lru_cache(maxsize=1)
def limiter(url):
    return Redis.from_url(url, socket_connect_timeout=1, socket_timeout=1)


@ops.before_app_request
def start():
    g.started = time.monotonic()
    url = os.getenv("REDIS_URL")
    limits = {"access.login": 20, "access.register": 10, "reserve": 60}
    if url and request.endpoint in limits:
        key = (
            "werk:"
            + request.endpoint
            + ":"
            + hashlib.sha256(request.remote_addr.encode()).hexdigest()
        )
        try:
            count = limiter(url).eval(
                """
            local n=redis.call('INCR',KEYS[1])
            if n==1 then redis.call('EXPIRE',KEYS[1],60) end
            return n""",
                1,
                key,
            )
        except RedisError:
            abort(503, "Rate limiter unavailable.")
        if count > limits[request.endpoint]:
            abort(429, "Try again in one minute.")


@ops.after_app_request
def record(response):
    route = request.endpoint or "unknown"
    calls.labels(route, response.status_code).inc()
    if hasattr(g, "started"):
        duration.labels(route).observe(time.monotonic() - g.started)
    return response


@ops.get("/health")
def health():
    db().execute("SELECT 1").fetchone()
    return {"status": "ok"}


@ops.get("/metrics")
def metrics():
    if os.getenv("ENABLE_METRICS") != "1":
        abort(404)
    return Response(generate_latest(), content_type=CONTENT_TYPE_LATEST)


@ops.get("/api/orders/<ref>/email")
@require()
def preview(ref):
    row = (
        db()
        .execute(
            "SELECT status,total FROM orders WHERE ref=? AND buyer=?", (ref, g.email)
        )
        .fetchone()
    )
    if not row:
        abort(404)
    letter = EmailMessage()
    letter["From"] = "pickup@werkparts.example"
    letter["To"] = g.email
    letter["Subject"] = f"WerkParts demo | {ref} | {row[0]}"
    letter.set_content(
        f"Your order {ref} is now at the following stage: {row[0]}.\n"
        f"Total KES {row[1]:,}.\nDemo only. No payment or pickup required."
    )
    return Response(
        letter.as_bytes(),
        mimetype="message/rfc822",
        headers={"Content-Disposition": f'attachment; filename="{ref}.eml"'},
    )


def deliver(producer):
    # Single dispatcher, at-least-once. A crash after ACK may replay an event.
    rows = (
        db()
        .execute(
            "SELECT id,ref,state,created FROM events WHERE published=0 ORDER BY created LIMIT 100"
        )
        .fetchall()
    )
    for event_id, ref, state, created in rows:
        body = json.dumps(
            dict(id=event_id, ref=ref, state=state, created_ns=str(created))
        ).encode()
        producer.send("werkparts.orders", key=ref.encode(), value=body).get(timeout=10)
        db().execute("UPDATE events SET published=1 WHERE id=?", (event_id,))
    return len(rows)


@ops.cli.command("dispatch")
@click.option("--watch", is_flag=True)
def dispatch(watch):
    """Publish committed events to a Kafka broker without customer identifiers."""
    from kafka import KafkaProducer

    producer = KafkaProducer(bootstrap_servers=os.environ["KAFKA_BROKERS"], acks="all")
    try:
        while True:
            count = deliver(producer)
            if not watch:
                click.echo(f"Published {count} events")
                break
            time.sleep(2)
    finally:
        producer.close()
