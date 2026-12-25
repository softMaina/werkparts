"""Exercise both roles on a fresh database, never the developer's database."""

import os
from pathlib import Path
import subprocess
import sys
from frontends import frontends
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

with TemporaryDirectory() as directory:
    os.environ["STOREFRONT_URL"] = "http://127.0.0.1:3091"
    os.environ["PYTHON"] = sys.executable
    os.environ["DATABASE_URL"] = str(Path(directory) / "werk-e2e.sqlite")
    from app import app
    from werkzeug.serving import make_server
    from threading import Thread

    server = make_server("127.0.0.1", 5091, app)
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with frontends(store=3091, dashboard=5191, api=5091):
            subprocess.run(["node", "tests/browser.cjs"], cwd=ROOT, check=True)
    finally:
        server.shutdown()
        server.server_close()
