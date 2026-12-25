"""Shared catalog projections for shoppers and staff."""

from flask import g
from storage import db

MODELS = {
    "320i · F30": [2013, 2018],
    "520i · F10": [2012, 2016],
    "X3 xDrive20i · F25": [2012, 2017],
    "M3 · F80": [2015, 2018],
}
# Fictional catalog. Fitment masks reference the model order above.
SEED = [
    ("Front brake disc", "Brembo", "Brakes", 14500, 8, "013"),
    ("Oil filter kit", "MANN-FILTER", "Filters", 1850, 24, "012"),
    ("Iridium spark plug", "NGK", "Ignition", 2650, 15, "0123"),
    ("Front brake pad set", "Textar", "Brakes", 8900, 3, "12"),
    ("Engine air filter", "MAHLE", "Filters", 3400, 9, "03"),
    ("Rear shock absorber", "Bilstein", "Suspension", 18750, 2, "02"),
    ("Electric water pump", "Pierburg", "Cooling", 32500, 5, "012"),
    ("Lower control arm", "Lemförder", "Suspension", 12900, 4, "13"),
    ("Ignition coil", "Bosch", "Ignition", 6450, 10, "023"),
]


def catalog(now):
    # One statement gives readers a consistent snapshot while checkout consumes holds.
    balances = {
        sku: (delta, supplier)
        for sku, delta, supplier in db().execute(
            """
        SELECT sku,SUM(change_qty),MAX(supplier) FROM (
          SELECT sku,delta AS change_qty,supplier FROM inventory
          UNION ALL SELECT sku,-qty,'' FROM holds WHERE expires>?
        ) AS changes GROUP BY sku""",
            (now,),
        )
    }
    for i, (name, brand, category, price, stock, mask) in enumerate(SEED):
        sku = f"WP-{1001+i}"
        yield dict(
            sku=sku,
            name=name,
            brand=brand,
            category=category,
            price=price,
            stock=stock + int(balances.get(sku, (0, ""))[0]),
            supplier=balances.get(sku, (0, ""))[1] if g.admin else None,
            photo=i,
            models=[list(MODELS)[int(n)] for n in mask],
        )
