import { test, expect } from "@playwright/test";

test.skip(process.env.WARKOST_LOCAL_LANDMARK_PILOT !== "true", "Isolated local landmark pilot only");

test("local landmarks in four directions move the pin; external search remains off", async ({ page }) => {
  const origin = new URL(test.info().project.use.baseURL).origin;
  const outbound = new Set();
  const previews = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      outbound.add(url.hostname);
      return route.abort();
    }
    if (url.pathname === "/api/location/preview" && route.request().method() === "POST")
      previews.push(route.request().postDataJSON());
    return route.continue();
  });
  const login = await page.request.post(origin + "/api/login", {
    headers: { Origin: origin },
    data: { identifier: "customer@warkost.local", password: process.env.SEED_DEMO_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Akun", exact: true }).first()).toBeVisible();
  async function openPicker() {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("warkost:location-picker-open", { detail: { source: "account" } })));
    const dialog = page.getByRole("dialog", { name: "Pilih lokasi pengantaran" });
    await expect(dialog.getByRole("textbox", { name: "Cari lokasi pengantaran" })).toBeVisible();
    return dialog;
  }
  for (const [query, resultName, latitude, longitude] of [
    ["SDN 1 Cidadap Goalpara", /SD Negeri Cidadap I\b/, -6.8851, 106.9654],
    ["Terminal Parungseah", /Terminal Angkot Parungseah/, -6.882617, 106.919809],
    ["Puskesmas Cikundul", /Puskesmas Cikundul/, -6.9759559, 106.9101436],
    ["Griya Mangkalaya II", /Gerbang Griya Mangkalaya 2/, -6.927477907441601, 106.87830817703289],
  ]) {
    const dialog = await openPicker();
    await dialog.getByRole("textbox", { name: "Cari lokasi pengantaran" }).fill(query);
    await expect(dialog.getByText("Patokan lokal Warkost. Cocokkan pin sebelum digunakan.", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: resultName }).click();
    await expect.poll(() => previews.at(-1)).toEqual({ latitude, longitude });
    await expect(dialog.getByRole("region", { name: "Peta interaktif Sukabumi" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "GUNAKAN LOKASI INI" })).toBeEnabled();
    // Do not save a fixture address or submit an order.
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  const dialog = await openPicker();
  const miss = page.waitForResponse((r) => r.url().endsWith("/api/location/autocomplete"));
  await dialog.getByRole("textbox", { name: "Cari lokasi pengantaran" }).fill("Goalpara Hills");
  expect((await miss).status()).toBe(503);
  await expect(dialog.getByRole("button", { name: /Goalpara Hills/ })).toHaveCount(0);
  expect([...outbound]).toEqual([]);
});
