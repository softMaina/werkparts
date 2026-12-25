# WerkParts

A Nairobi pickup store for BMW spare parts. Search by chassis and SKU, reserve the last available units, simulate a payment and follow the order through collection.

![WerkParts storefront](preview.jpg)

**Next.js · React · Vite · Python · Flask · Java 21 · Spring Boot · PostgreSQL · SQLite**

## See it in three minutes

1. Filter by 320i, search for oil and add the oil filter kit. Reserve it for 15 minutes.
2. Sign in from the cart. Create an account using a fictitious email and a unique test password of at least 12 characters.
3. Try a declined payment. The hold stays active. Switch to success and open the order timeline. Download the email preview without sending a message.
4. In My garage choose a vehicle or sample VIN and follow the matching parts link.
5. Promote your local test account using the host command below. Refresh the account page, pack the order, mark it ready for pickup and collect it.
6. Pause checkout in Feature flags. New checkout requests fail on the server while existing orders remain accessible. Turn checkout back on and inspect the staff log.

## Quick start

Use Node.js 24 and Python 3.12 to match CI. The local version uses SQLite and a deterministic Python payment simulator by default. From the repository root run

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm --prefix storefront ci
npm --prefix dashboard ci
npm --prefix dashboard run build
npm --prefix storefront run build
python -m flask run --port 5088
```

Leave Flask running. In another terminal run `.venv/bin/python scripts/frontends.py` from the repository root. Open [WerkParts](http://127.0.0.1:3000) or [your account](http://127.0.0.1:3000/account/).

### Independent frontend projects

| Project | Development command | Local address |
| --- | --- | --- |
| [Next.js storefront](storefront/app/page.jsx) | `npm --prefix storefront run dev` | http://127.0.0.1:3000 |
| [React dashboard with Vite](dashboard/src/main.jsx) | `npm --prefix dashboard run dev` | http://127.0.0.1:5173/account/ |
| Flask API | `.venv/bin/python -m flask run --port 5088` | http://127.0.0.1:5088/api/parts |

For hot reload, use the two development commands in place of the frontend launcher. Each frontend has its own package manifest, lockfile, server and Docker image. Use 127.0.0.1 consistently. Next.js forwards /account/ to the React application and /api/ to Flask. This keeps checkout on one origin. API_ORIGIN and DASHBOARD_ORIGIN configure the proxy upstreams. Set STOREFRONT_URL in Flask if you change the storefront origin. The direct Vite server also proxies /api/. Existing browser carts and favorites from the older port 5088 stay in that origin's local storage.

To grant staff access after registration, run this from the project directory, substituting your test email.

```sh
.venv/bin/python -m flask promote driver@example.test
```

Staff permissions come from the database on each request. Registration cannot set roles. Without an explicit SECRET_KEY, the development server generates a new signing secret on restart and users sign in again.

## Why reservations are separate from orders

A cart does not promise inventory. Reserving performs one atomic stock check across all lines. Checkout exchanges a valid hold for a permanent stock deduction, a receipt and a timeline event. The database enforces uniqueness on the reservation digest. Retrying an accepted purchase returns the same order for its owner.

```mermaid
flowchart LR
  UI[Browser] --> Next[Next.js storefront]
  Next --> Dashboard[React account and staff UI]
  Next --> API[Flask]
  API --> Store[(SQLite or PostgreSQL)]
  API --> Sim[Spring Boot simulator]
  API --> Limits[Redis request limits]
  Store --> Worker[Outbox dispatcher]
  Worker --> Events[Kafka]
  Metrics[Prometheus] --> API
  Grafana --> Metrics
```

The catalog reads inventory changes and active holds in one SQL statement. SQLite uses BEGIN IMMEDIATE. PostgreSQL uses a transaction-scoped advisory lock for writes. This trades write throughput for straightforward correctness in a small store. A larger catalog could lock affected SKU rows in sorted order.

The optional payment call runs outside the write lock. Checkout rechecks the reservation, feature switch and duplicate key inside the transaction. The simulator has no external effects. Real payments would need verified asynchronous callbacks and reconciliation for late or duplicate confirmations.

## Integrated environment

With Docker Compose v2, generate local-only credentials once. The helper refuses to overwrite an existing .env.

```sh
python3 scripts/setup_env.py
docker compose up --build -d
docker compose exec shop flask promote driver@example.test
```

Register in the [container store](http://127.0.0.1:8000) before running the promotion command. This environment has a separate PostgreSQL database, Redis limits and the Java simulator. The shop uses Gunicorn with one threaded worker. Host ports only listen on loopback. Start optional services with

```sh
docker compose --profile events --profile monitoring up --build -d
docker compose --profile events --profile monitoring down
```

The first command starts a single Kafka broker and an outbox worker, Prometheus and [Grafana](http://127.0.0.1:3000). Sign in as admin with GRAFANA_PASSWORD from .env. The second command stops the stack and preserves PostgreSQL data. The broker is ephemeral. No customer email addresses or reservation tokens are sent to Kafka. Consumers must deduplicate by event ID because an acknowledgement can precede a worker restart.

To run Java separately with JDK 21 and Maven, build and launch it, then set SIMULATOR_URL=http://127.0.0.1:5089 when starting Flask.

```sh
mvn -f payments/pom.xml verify
java -jar payments/target/payment-simulator-1.0.0.jar --server.address=127.0.0.1 --server.port=5089
```

## Feature controls

Staff switches persist in the database. An environment override takes precedence, locks the corresponding control and requires a process restart to change. Use 1 to enable and 0 to pause. All five default to enabled for the demo.

| Variable | Scope |
| --- | --- |
| FEATURE_REGISTRATION | Creating customer accounts |
| FEATURE_RESERVATIONS | Creating new holds, leaving release available |
| FEATURE_CHECKOUT | Converting a hold to a demo order |
| FEATURE_INVENTORY | Staff stock and supplier adjustments |
| FEATURE_GARAGE | Saving and retrieving an example BMW |

[API reference](API.md) · [Server tests](tests/test_app.py) · [Browser test](tests/browser.cjs) · [CI workflow](.github/workflows/test.yml)

## Verification

```sh
python -m pytest -q
node --test tests/catalog.test.js
npm install --no-save --ignore-scripts playwright-core@1.66.1
python scripts/check_browser.py
```

The browser check needs both frontend builds, Google Chrome and free ports 3091, 5091 and 5191. It creates a temporary database, uses a random test identity and closes the server. Set TEST_POSTGRES_URL to a disposable PostgreSQL database with schema creation rights to run the same Python tests against PostgreSQL. Each test creates and drops its own random schema. The tests exercise concurrent purchases, conflicting reservations, feature overrides, authorization, decline handling and event retries.

## Demo boundaries

The nine SKUs, prices, VIN mappings and fitment are illustrative. Images are AI-generated. WerkParts is independent of BMW and the pictured brands. Never select real vehicle parts using this catalog. There is no real payment provider, email delivery or shipping.

Before an internet deployment, use licensed fitment data, verified email ownership, recovery and session revocation, HTTPS with HTTPS_ONLY=1, stable secrets, protected metrics, trusted proxy configuration, tested backups and managed migrations. Avoid recording reservation tokens in access logs. Saved parts, cart and the temporary hold belong to the browser profile and are shared across logins on that device. Use separate profiles for separate shoppers.
