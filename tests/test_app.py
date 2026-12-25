from concurrent.futures import ThreadPoolExecutor

import pytest

from app import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setitem(app.config, "DATABASE", tmp_path / "test.sqlite")
    return app.test_client()


def stock(client):
    return client.get("/api/parts").json["parts"][0]["stock"]


@pytest.mark.parametrize("payload", [{}, [], {"unknown": 1}, {"WP-1001": True},
                                     {"WP-1001": 0}, {"WP-1001": 1.2}])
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
