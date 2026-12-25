// Run only against a disposable, local test server.
const { chromium } = require("playwright-core");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
(async () => {
  assert(process.env.DATABASE_URL?.endsWith("werk-e2e.sqlite"));
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e));
    page.setDefaultTimeout(4000);
    const email = randomUUID() + "@example.test";
    const click = (s) => page.locator(s).first().click();
    const wait = (s) => page.waitForSelector(s);
    await page.goto("http://127.0.0.1:5091");
    await wait("article");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (process.env.UPDATE_PREVIEW)
      await page.screenshot({ path: "preview.jpg", quality: 86 });
    await page.setViewportSize({ width: 390, height: 844 });
    await click("[data-add]");
    await click("#cart");
    await click("[data-reserve]");
    await click('a[href*="checkout"]');
    await click('[data-auth="register"]');
    await page.fill("[name=email]", email);
    await page.fill("[name=password]", randomUUID());
    await click("#auth button");
    await wait("#outcome");
    await page.selectOption("#outcome", "fail");
    await click("[data-pay]");
    await wait("text=Demo payment declined");
    await click("[data-pay]");
    await wait("text=Confirmed");
    await wait('a[href$="/email"]');
    execFileSync(process.env.PYTHON || ".venv/bin/python", ["-m", "flask", "promote", email]);
    await page.reload();
    await click('a[href="#garage"]');
    await click("#vin button");
    await wait("text=Show matching parts");
    await click('a[href="#stock"]');
    await page.locator("[name=supplier]").first().fill("Demo Parts");
    await page.locator("[name=quantity]").first().fill("2");
    await click("[data-sku] button");
    await wait("text=Changes saved.");
    await page.reload();
    await wait("[name=supplier]");
    assert.equal(
      await page.locator("[name=supplier]").first().inputValue(),
      "Demo Parts",
    );
    await click('a[href="#queue"]');
    await click("[data-ref]");
    await wait("text=Move to Ready for pickup");
    await click('a[href="#flags"]');
    await click("[data-flag=checkout]");
    await wait("[data-flag=checkout][aria-checked=false]");
    await click("[data-flag=checkout]");
    await wait("[data-flag=checkout][aria-checked=true]");
    await click("#exit");
    await wait("article");
    assert.deepEqual(errors, []);
    console.log(
      "Checkout, staff controls, garage, fulfillment and logout passed",
    );
  } finally {
    await browser.close();
  }
})();
