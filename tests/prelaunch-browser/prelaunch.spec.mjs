import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import fs from "node:fs";

async function actorHeaders(request, baseURL, email) {
  const response = await request.post("/api/login", {
    headers: { Origin: baseURL },
    data: { email, password: "PrelaunchLocalFixture#2026" },
    timeout: 5_000,
  });
  expect(response.status()).toBe(200);
  const token = response
    .headers()
    ["set-cookie"]?.match(/wb_session=([^;]+)/)?.[1];
  expect(token).toBeTruthy();
  return { Origin: baseURL, Cookie: "wb_session=" + token };
}

test("the existing Customer application remains available; internal data requires authentication", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Mau makan apa hari ini?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("searchbox", { name: "Cari makanan atau minuman" }),
  ).toBeVisible();
  expect((await page.request.get("/api/menu")).status()).toBe(200);
  expect((await page.request.get("/api/staff")).status()).toBe(401);
  expect((await page.request.get("/api/account")).status()).toBe(401);
  await page.screenshot({
    path: testInfo.outputPath("full-app-prelaunch.png"),
    fullPage: true,
  });
});

test("direct HTTP checkout is locked for all methods and fulfillment types before pickup/address/order effects", async ({
  request,
  baseURL,
}) => {
  for (const method of ["CASH", "QRIS"])
    for (const fulfillmentType of ["PICKUP", "DELIVERY"]) {
      const response = await request.post("/api/checkout", {
        headers: { Origin: baseURL },
        data: {
          method,
          fulfillmentType,
          addressId: 1,
          items: [{ productId: 1, quantity: 1 }],
          idempotencyKey: crypto.randomUUID(),
        },
      });
      expect(response.status()).toBe(503);
      expect((await response.json()).error).toContain("pre-launch");
    }
});

test("a customer reviewer cannot access Owner or staff data; authenticated checkout remains locked", async ({
  request,
  baseURL,
}) => {
  const login = await request.post("/api/login", {
    headers: { Origin: baseURL },
    data: {
      email: "customer@warkost.local",
      password: "PrelaunchLocalFixture#2026",
    },
  });
  expect(login.status()).toBe(200);
  // A Secure cookie on loopback HTTP is deliberately copied only into this
  // isolated API request. Never persist or print its value.
  const token = login.headers()["set-cookie"]?.match(/wb_session=([^;]+)/)?.[1];
  expect(token).toBeTruthy();
  const headers = { Origin: baseURL, Cookie: "wb_session=" + token };
  expect(
    (await request.get("/api/owner-business-report", { headers })).status(),
  ).toBe(403);
  expect((await request.get("/api/staff", { headers })).status()).toBe(403);
  const response = await request.post("/api/checkout", {
    headers,
    data: {
      method: "QRIS",
      fulfillmentType: "PICKUP",
      idempotencyKey: crypto.randomUUID(),
      items: [{ productId: 1, quantity: 1 }],
    },
  });
  expect(response.status()).toBe(503);
});

test("published catalog media is public while private proof requires real session ownership and is never publicly cached", async ({
  request,
  baseURL,
}) => {
  test.setTimeout(60_000);
  const media = JSON.parse(
    fs.readFileSync(process.env.WARKOST_RELEASE_SECURITY_FIXTURE_FILE, "utf8"),
  );
  expect(media.synthetic).toBe(true);
  const publicPhoto = await request.get("/api/media/" + media.publicMediaId, {
    headers: { Cookie: "" },
    timeout: 5_000,
  });
  expect(publicPhoto.status()).toBe(200);
  expect(publicPhoto.headers()["content-type"]).toBe("image/webp");
  expect(publicPhoto.headers()["cache-control"]).toContain("public");
  const url = "/api/media/" + media.privateMediaId;
  const denied = await request.get(url, {
    headers: { Cookie: "", "x-user-role": "OWNER", "x-user-id": "1" },
    timeout: 5_000,
  });
  expect(denied.status()).toBe(404);
  expect(denied.headers()["cache-control"]).toBe("no-store");
  for (const role of ["owner", "admin", "customer", "driver"]) {
    const response = await request.get(url, {
      headers: await actorHeaders(request, baseURL, role + "@warkost.local"),
      timeout: 5_000,
    });
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/webp");
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(response.headers()["vary"]).toMatch(/Cookie/i);
  }
  for (const email of [
    "manager@warkost.local",
    "kitchen@warkost.local",
    "security-other@fixture.test",
    "security-other-driver@fixture.test",
  ])
    expect(
      (
        await request.get(url, {
          headers: await actorHeaders(request, baseURL, email),
          timeout: 5_000,
        })
      ).status(),
    ).toBe(404);
  expect(
    (
      await request.get(url, { headers: { Cookie: "" }, timeout: 5_000 })
    ).status(),
  ).toBe(404);
});

test("Customer contact follows the public menu field without exposing Owner settings", async ({
  request,
  page,
  baseURL,
}) => {
  const owner = await actorHeaders(request, baseURL, "owner@warkost.local");
  const settings = await (
    await request.get("/api/settings", { headers: owner, timeout: 5_000 })
  ).json();
  const saved = await request.post("/api/settings", {
    headers: owner,
    data: { ...settings, businessWhatsApp: "081310358558" },
    timeout: 5_000,
  });
  expect(saved.status()).toBe(200);
  const menu = await (
    await request.get("/api/menu", { headers: { Cookie: "" }, timeout: 5_000 })
  ).json();
  expect(menu.businessWhatsApp).toBe("6281310358558");
  expect(menu).not.toHaveProperty("printerSimulation");
  expect(menu).not.toHaveProperty("SMTP_PASS");
  expect(
    (
      await request.get("/api/settings", {
        headers: { Cookie: "" },
        timeout: 5_000,
      })
    ).status(),
  ).toBe(401);
  await page.goto("/");
  await expect(
    page.locator('.customer-help a[href^="https://wa.me/"]'),
  ).toHaveAttribute("href", /^https:\/\/wa.me\/6281310358558\?/);
  const footer = page.getByRole("contentinfo");
  await footer.scrollIntoViewIfNeeded();
  await expect(footer).toBeVisible();
  await expect(footer).toContainText("Jl. Zaenal Zakse No.25");
  await expect(footer).toContainText("08:00 - 23:00");
  await expect(
    footer.getByRole("link", { name: "WhatsApp bisnis" }),
  ).toHaveAttribute("href", /^https:\/\/wa.me\/6281310358558\?/);
  const photo = await request.get("/warkost-business-location.webp", {
    timeout: 5_000,
  });
  expect(photo.status()).toBe(200);
  expect(photo.headers()["content-type"]).toContain("image/webp");
  expect(
    crypto
      .createHash("sha256")
      .update(await photo.body())
      .digest("hex"),
  ).toBe("f349182d527f3e66106695ce374324a8cfe0b6cce541c01f5303b90e2365bba7");
});

test("API query/body/header overrides and alternate methods cannot open ordering", async ({
  request,
  baseURL,
}) => {
  const headers = {
    Origin: baseURL,
    "x-user-role": "OWNER",
    "x-warkost-client-ip": "127.0.0.1",
  };
  const payload = {
    method: "CASH",
    fulfillmentType: "PICKUP",
    items: [{ productId: 1, quantity: 1 }],
    idempotencyKey: crypto.randomUUID(),
    role: "OWNER",
    CUSTOMER_ORDERING_ENABLED: "true",
    WARKOST_RELEASE_MODE: "live",
    MIDTRANS_PRODUCTION_ENABLED: "true",
  };
  for (const endpoint of [
    "/api/checkout",
    "/api/checkout/",
    "/api/checkout?CUSTOMER_ORDERING_ENABLED=true&WARKOST_RELEASE_MODE=live",
  ])
    expect(
      (
        await request.post(endpoint, { headers, data: payload, timeout: 5_000 })
      ).status(),
    ).toBe(503);
  for (const method of ["PUT", "PATCH", "DELETE"])
    expect(
      (
        await request.fetch("/api/checkout", {
          method,
          headers,
          data: payload,
          timeout: 5_000,
        })
      ).status(),
    ).toBe(405);
  expect(
    (
      await request.post("/api/checkout", {
        headers: { Origin: "https://example.invalid" },
        data: payload,
        timeout: 5_000,
      })
    ).status(),
  ).toBe(403);
});

test("an empty approved banner selection renders no invented demo banner", async ({
  page,
}) => {
  await page.route("**/api/menu", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, banners: [] } });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Mau makan apa hari ini?" }),
  ).toBeVisible();
  await expect(page.locator(".home-banner")).toHaveCount(0);
});
