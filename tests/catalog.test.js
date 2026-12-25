const test = require("node:test");
const assert = require("node:assert/strict");
const { filterParts } = require("../storefront/app/shop.js");
const parts = [
  {
    name: "Ignition coil",
    sku: "WP-1009",
    brand: "Bosch",
    price: 6000,
    models: ["X3"],
    category: "Ignition",
  },
  {
    name: "Oil filter kit",
    sku: "WP-1002",
    brand: "Mann",
    price: 1800,
    models: ["320i"],
    category: "Filters",
  },
];
const search = (query, opts = {}) =>
  filterParts(parts, { query, category: "All parts", sort: 0, ...opts });
test("matches word prefixes and SKU fragments without matching coil for oil", () => {
  assert.deepEqual(search("oil"), [parts[1]]);
  assert.deepEqual(search("MANN 002"), [parts[1]]);
});
test("saved filters, categories and vehicle compatibility intersect", () => {
  const saved = { onlySaved: true, saved: ["WP-1002"] };
  assert.deepEqual(search("", { ...saved, model: "X3" }), []);
  assert.deepEqual(search("", { ...saved, category: "Filters" }), [parts[1]]);
});
test("sorting by price preserves featured order", () => {
  assert.equal(search("", { sort: 1 })[0].price, 1800);
  assert.equal(search("")[0].price, 6000);
});
