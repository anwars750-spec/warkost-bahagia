import { test, expect } from "@playwright/test";
import crypto from "node:crypto";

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
