"""Small, explicit SQL adapter for the two supported databases."""

import sqlite3
from contextlib import contextmanager
from threading import Lock

from flask import current_app, g

_initialized = set()
_init_lock = Lock()


class Store:
    def __init__(self, url):
        self.pg = str(url).startswith("postgresql://")
        if self.pg:
            import psycopg

            self.conn = psycopg.connect(url, autocommit=True, connect_timeout=5)
        else:
            self.conn = sqlite3.connect(url, isolation_level=None, timeout=8)
            self.conn.execute("PRAGMA foreign_keys=ON")

    def execute(self, sql, args=()):
        return self.conn.execute(sql.replace("?", "%s") if self.pg else sql, args)

    def executemany(self, sql, rows):
        with self.conn.cursor() if self.pg else closing_cursor(self.conn) as cur:
            cur.executemany(sql.replace("?", "%s") if self.pg else sql, rows)

    @contextmanager
    def write(self):
        self.execute("BEGIN" if self.pg else "BEGIN IMMEDIATE")
        try:
            # One writer across workers for this small catalog. Readers never take this lock.
            if self.pg:
                self.execute("SELECT pg_advisory_xact_lock(58081)")
            yield self
            self.execute("COMMIT")
        except BaseException:
            self.execute("ROLLBACK")
            raise


@contextmanager
def closing_cursor(conn):
    cur = conn.cursor()
    try:
        yield cur
    finally:
        cur.close()


def db():
    if "store" not in g:
        url = current_app.config["DATABASE"]
        store = g.store = Store(url)
        with _init_lock:
            if url not in _initialized:
                with store.write():
                    for statement in SCHEMA:
                        store.execute(statement)
                _initialized.add(url)
    return g.store


def close(_):
    if "store" in g:
        g.store.conn.close()


SCHEMA = [
    """CREATE TABLE IF NOT EXISTS holds(
        token TEXT, sku TEXT, qty INTEGER CHECK(qty>0), expires BIGINT,
        PRIMARY KEY(token, sku))""",
    "CREATE INDEX IF NOT EXISTS holds_expiry ON holds(expires)",
    """CREATE TABLE IF NOT EXISTS users(
        email TEXT PRIMARY KEY, password_hash TEXT NOT NULL, role TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS flags(
        name TEXT PRIMARY KEY, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)))""",
    """CREATE TABLE IF NOT EXISTS changes(
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
        detail TEXT NOT NULL, created BIGINT NOT NULL)""",
]
