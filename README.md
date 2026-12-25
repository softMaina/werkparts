# WerkParts

A Nairobi-based BMW spare parts storefront demo built with Python, Flask, SQLite and browser-native JavaScript. A shopper can filter by chassis, save parts, compare prices in Kenyan shillings and reserve stock for 15 minutes.

![WerkParts catalog with model selection and a row of spare parts](preview.jpg)

## Run locally

Use Python 3.12 and a modern browser. From the repository root run

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m flask run --port 5088
```

Open [the catalog](http://127.0.0.1:5088). On Windows use `.venv\Scripts\activate` to activate the environment.

## Try the inventory race

1. Open the site in a normal window and a private window. Search for WP-1006 in both.
2. Add the last two shock absorbers to both carts.
3. Reserve in one window, then try the other. The second request gets a stock conflict and the interface updates.
4. Release the first reservation from the cart or wait 15 minutes. Refresh the second window and reserve again.

## Implementation

The browser keeps saved SKUs, cart quantities and a reservation receipt in local storage. The API calculates totals from server prices in whole KES. Each SKU has a fixed demo supply. Available units equal that supply minus active holds.

| Endpoint | Behaviour |
| --- | --- |
| GET /api/parts | Returns vehicles, example fitment, prices and current availability |
| POST /api/holds | Accepts a JSON object such as `{"WP-1001": 2}`. Returns 201 with a release token, Unix expiry time and total, 400 for invalid items or 409 for insufficient stock |
| DELETE /api/holds/&lt;token&gt; | Releases the entire reservation. Repeated requests return 204 |

SQLite's `BEGIN IMMEDIATE` takes the write lock before reading stock. A competing request must wait and recheck availability. All lines pass validation before insertion, so a shortage leaves the entire cart unreserved. Reads ignore expired holds and writes clean them up. SQLite serializes writers, a reasonable trade-off for a small single-host demo.

## Tests

```sh
python -m pytest -q
node --check public/app.js
```

The API tests use isolated temporary databases and cover concurrent requests, expiry, release, validation and multi-line conflicts. GitHub Actions runs both checks on pushes and pull requests. Node is only needed for the JavaScript syntax check.

## Scope and next steps

This independent portfolio project has no affiliation with BMW or the suppliers shown. Images are AI-generated. All nine sample SKUs, fitment, prices and stock levels are illustrative. Never use the demo to select real vehicle parts. No orders, accounts or payments are processed.

Before a real launch, replace the example catalog with licensed, verified fitment data including engine variants and production dates. Add authenticated inventory management, rate limits, idempotency keys for retries, and a production server. Keep reservation tokens out of access logs.
