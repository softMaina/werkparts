from concurrent.futures import ThreadPoolExecutor

import pytest

from app import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setitem(app.config, "DATABASE", tmp_path / "test.sqlite")
    return app.test_client()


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
