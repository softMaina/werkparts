"""Run the two separately built apps on loopback for local demos or tests."""

import os
import subprocess
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def frontends(store=3000, dashboard=5173, api=5088):
    env = dict(
        os.environ,
        NEXT_TELEMETRY_DISABLED="1",
        API_ORIGIN=f"http://127.0.0.1:{api}",
        DASHBOARD_ORIGIN=f"http://127.0.0.1:{dashboard}",
    )
    processes = []
    try:
        for folder, tool, command, port, path in [
            ("dashboard", "vite", "preview", dashboard, "/account/"),
            ("storefront", "next", "start", store, "/"),
        ]:
            proc = subprocess.Popen(
                [
                    "node",
                    f"node_modules/.bin/{tool}",
                    command,
                    "--port",
                    str(port),
                    *(["--hostname", "127.0.0.1"] if tool == "next" else []),
                ],
                cwd=ROOT / folder,
                env=env,
            )
            processes.append(proc)
            for _ in range(100):
                if proc.poll() is not None:
                    raise RuntimeError(f"{folder} failed to start")
                try:
                    with urlopen(f"http://127.0.0.1:{port}{path}", timeout=2):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError(f"{folder} was not ready")
        yield processes
    finally:
        for proc in processes:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    with frontends() as processes:
        while all(p.poll() is None for p in processes):
            time.sleep(1)
