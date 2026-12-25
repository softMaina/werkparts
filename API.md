# WerkParts HTTP API

Send JSON and keep the session cookie for authenticated calls. Requests from another browser origin are rejected. Error bodies typically include an error string. Amounts are whole Kenyan shillings and timestamps are Unix seconds.

## Walkthrough

Use a fresh browser profile or an isolated cookie file. The sample identity is for local testing only.

```sh
base=http://127.0.0.1:5088/api
jar=$(mktemp)
curl -s "$base/parts"
curl -s -c "$jar" --json '{"email":"driver@example.test","password":"demo-only-long-passphrase"}' "$base/register"
hold=$(curl -s --json '{"WP-1002":1}' "$base/holds")
token=$(printf '%s' "$hold" | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')
curl -s -b "$jar" --json "{\"token\":\"$token\"}" "$base/orders"
curl -s -b "$jar" "$base/orders"
curl -s -b "$jar" --json '{}' "$base/logout"
rm -f "$jar"
```

## Routes

| Method and route | Access | Input or result |
| --- | --- | --- |
| GET /api/parts | Public | Models, parts, prices, demo fitment and available stock. Only staff see supplier names |
| POST /api/holds | Public | Map of SKU to positive integer quantity. Returns 201 with a bearer token, expiry and total or 409 for a shortage |
| DELETE /api/holds | Token | Pass X-Reservation header. Idempotent release returns 204. The previous token-in-path route remains for compatibility |
| GET /api/session | Public | Current email, admin status and effective feature switches |
| POST /api/register | Public | Email and password of 12–128 characters. Creates a customer session |
| POST /api/login | Public | Email and password |
| POST /api/logout | Signed-in or guest | Empty JSON object clears the current session |
| GET /api/garage | Customer | Saved model and year plus available example codes |
| POST /api/garage | Customer | Model and integer year, or vin from the example list |
| POST /api/orders | Customer | Hold token and optional boolean decline. Returns 201 for creation or 200 for replay. 422 simulates a decline, 409 signals a missing or expired hold |
| GET /api/orders | Customer | Up to 100 recent orders belonging to this account |
| GET /api/orders/{ref}/email | Owner | Downloadable email preview with current status |
| GET /api/admin | Staff | Switches, locked overrides and 20 recent staff actions |
| PUT /api/admin/flags/{name} | Staff | Boolean enabled. Unknown switches return 400, locked overrides return 409 |
| PUT /api/admin/inventory/{sku} | Staff | Signed integer quantity adjustment and supplier name. A zero adjustment only changes the supplier. Never retry a stock delta blindly |
| GET /api/admin/orders | Staff | Up to 100 recent orders for fulfillment |
| PATCH /api/admin/orders/{ref} | Staff | Set status to the next step from Confirmed through Packed, Ready for pickup and Collected. Invalid transitions return 409 |
| GET /health | Local | Database readiness probe |
| GET /metrics | Optional | Prometheus text when ENABLE_METRICS=1 |

With REDIS_URL set, fixed 60-second windows limit login, registration and reservations per client address to 20, 10 and 60 requests respectively. The protected operations return 503 if the configured limiter is unavailable. A paused feature or missing staff role returns 403. Missing authentication returns 401.
