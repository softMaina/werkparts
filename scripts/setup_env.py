"""Generate private Compose settings without overwriting existing values."""
from pathlib import Path
import secrets

path = Path(__file__).resolve().parents[1] / ".env"
path.touch(mode=0o600, exist_ok=False)
with path.open("w") as out:
    for key in ("SECRET_KEY", "DB_PASSWORD", "GRAFANA_PASSWORD"):
        print(key, secrets.token_hex(32), sep="=", file=out)
