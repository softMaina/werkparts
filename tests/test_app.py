import os
import secrets
from concurrent.futures import ThreadPoolExecutor

import pytest

from app import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setitem(app.config, "DATABASE", tmp_path / "test.sqlite")
    url = os.getenv("TEST_POSTGRES_URL")
    if not url:
        yield app.test_client()
        return
    import psycopg

    schema = "test_" + secrets.token_hex(8)
    with psycopg.connect(url, autocommit=True) as admin:
        admin.execute("CREATE SCHEMA " + schema)
        try:
            sep = "&" if "?" in url else "?"
            monkeypatch.setitem(
                app.config, "DATABASE", url + sep + "options=-csearch_path%3D" + schema
            )
            yield app.test_client()
        finally:
            admin.execute("DROP SCHEMA " + schema + " CASCADE")


def stock(client):
    return client.get("/api/parts").json["parts"][0]["stock"]


@pytest.mark.parametrize(
    "payload",
    [{}, [], {"unknown": 1}, {"WP-1001": True}, {"WP-1001": 0}, {"WP-1001": 1.2}],
)
def test_invalid(client, payload):
    assert client.post("/api/holds", json=payload).status_code == 400


def test_atomic(client):
    result = client.post("/api/holds", json={"WP-1001": 1, "WP-1002": 500})
    assert result.status_code == 409
    assert stock(client) == 8


def test_release(client):
    result = client.post("/api/holds", json={"WP-1001": 2, "WP-1002": 1})
    assert result.json["total"] == 30850
    assert stock(client) == 6
    for _ in range(2):
        assert client.delete("/api/holds/" + result.json["token"]).status_code == 204
    assert stock(client) == 8


def test_expiry(client, monkeypatch):
    hold = client.post("/api/holds", json={"WP-1001": 1}).json
    monkeypatch.setattr("app.time.time", lambda: hold["expires"])
    assert stock(client) == 8


def test_competing_buyers(client):
    assert stock(client) == 8

    def buy(_):
        return app.test_client().post("/api/holds", json={"WP-1001": 8}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(buy, range(2))) == [201, 409]
    assert stock(client) == 0


ACCOUNT = {"email": "driver@example.test", "password": "test-only-passphrase"}


def staff(client):
    assert client.post("/api/register", json=ACCOUNT).status_code == 200
    assert (
        app.test_cli_runner().invoke(args=["promote", ACCOUNT["email"]]).exit_code == 0
    )


def test_roles(client):
    url = "/api/admin/flags/reservations"
    assert client.get("/api/admin").status_code == 401
    assert (
        client.post("/api/register", json={**ACCOUNT, "role": "admin"}).json["admin"]
        is False
    )
    assert client.put(url, json={"enabled": False}).status_code == 403
    assert client.post("/api/logout", json={}).status_code == 200
    assert client.post("/api/login", json=ACCOUNT).json["email"] == ACCOUNT["email"]
    assert (
        client.post(
            "/api/logout", json={}, headers={"Origin": "https://other.test"}
        ).status_code
        == 403
    )


def test_switches(client, monkeypatch):
    staff(client)
    url = "/api/admin/flags/reservations"
    assert (
        client.put(url, json={"enabled": False}).json["features"]["reservations"]
        is False
    )
    assert client.post("/api/holds", json={"WP-1001": 1}).status_code == 403
    monkeypatch.setenv("FEATURE_RESERVATIONS", "on")
    assert client.put(url, json={"enabled": False}).status_code == 409
    assert client.post("/api/holds", json={"WP-1001": 1}).status_code == 201


def test_purchase(client):
    staff(client)
    hold = client.post("/api/holds", json={"WP-1001": 3}).json
    assert stock(client) == 5
    assert (
        client.put(
            "/api/admin/inventory/WP-1001", json={"quantity": -6, "supplier": "Central"}
        ).status_code
        == 409
    )
    assert client.post("/api/orders", json={**hold, "decline": True}).status_code == 422
    result = client.post("/api/orders", json={**hold, "total": 1})
    assert result.status_code == 201
    ref = result.json["ref"]
    assert client.post("/api/orders", json=hold).json["ref"] == ref
    assert stock(client) == 5
    assert client.get("/api/orders").json["orders"][0]["total"] == 43500
    url = "/api/admin/orders/" + ref
    assert client.patch(url, json={"status": "Collected"}).status_code == 409
    for step in ("Packed", "Ready for pickup", "Collected"):
        assert client.patch(url, json={"status": step}).status_code == 200
    assert len(client.get("/api/orders").json["orders"][0]["history"]) == 4
    assert (
        client.put(
            "/api/admin/inventory/WP-1001", json={"quantity": 10, "supplier": "Central"}
        ).json["stock"]
        == 15
    )
    other = app.test_client()
    other.post("/api/register", json={**ACCOUNT, "email": "other@example.test"})
    assert other.get("/api/orders").json["orders"] == []
    assert other.get("/api/parts").json["parts"][0]["supplier"] is None
    assert other.post("/api/orders", json=hold).status_code == 409


def test_garage(client):
    client.post("/api/register", json=ACCOUNT)
    assert (
        client.post("/api/garage", json={"model": "M3 · F80", "year": 1991}).status_code
        == 400
    )
    code = client.get("/api/garage").json["examples"][0]
    car = client.post("/api/garage", json={"vin": code}).json
    assert car["year"] == 2013
    assert client.get("/api/garage").json["vehicle"] == car


def test_checkout_off(client, monkeypatch):
    client.post("/api/register", json=ACCOUNT)
    hold = client.post("/api/holds", json={"WP-1001": 1}).json
    monkeypatch.setenv("FEATURE_CHECKOUT", "0")
    assert client.post("/api/orders", json=hold).status_code == 403
    assert stock(client) == 7


def test_event_delivery_and_preview(client, monkeypatch):
    from operations import deliver
    from unittest.mock import Mock

    client.post("/api/register", json=ACCOUNT)
    hold = client.post("/api/holds", json={"WP-1001": 1}).json
    ref = client.post("/api/orders", json=hold).json["ref"]
    response = client.get(f"/api/orders/{ref}/email")
    assert response.mimetype == "message/rfc822"
    assert ref.encode() in response.data
    assert app.test_client().get(f"/api/orders/{ref}/email").status_code == 401
    broker = Mock()
    with app.app_context():
        broker.send.return_value.get.side_effect = TimeoutError()
        with pytest.raises(TimeoutError):
            deliver(broker)
        broker.send.return_value.get.side_effect = None
        assert deliver(broker) == 1
        assert deliver(broker) == 0
        assert ACCOUNT["email"].encode() not in broker.send.call_args.kwargs["value"]
    monkeypatch.setenv("ENABLE_METRICS", "0")
    assert client.get("/metrics").status_code == 404
    monkeypatch.setenv("ENABLE_METRICS", "1")
    assert b"werk_http_requests_total" in client.get("/metrics").data
    assert client.get("/health").json == {"status": "ok"}


def test_shared_limit(client, monkeypatch):
    from unittest.mock import Mock
    import operations

    monkeypatch.setenv("REDIS_URL", "redis://test")
    counter = Mock()
    counter.eval.return_value = 21
    monkeypatch.setattr(operations, "limiter", lambda url: counter)
    assert client.post("/api/login", json=ACCOUNT).status_code == 429


def test_checkout_race_and_header_release(client):
    client.post("/api/register", json=ACCOUNT)
    receipt = client.post("/api/holds", json={"WP-1001": 1}).json
    client.delete("/api/holds", headers={"X-Reservation": receipt["token"]})
    assert stock(client) == 8
    hold = client.post("/api/holds", json={"WP-1001": 1}).json

    def checkout(_):
        browser = app.test_client()
        with browser.session_transaction() as state:
            state["email"] = ACCOUNT["email"]
        return browser.post("/api/orders", json=hold)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(checkout, range(2)))
    assert sorted(r.status_code for r in results) == [200, 201]
    assert len({r.json["ref"] for r in results}) == 1
    assert stock(client) == 7
