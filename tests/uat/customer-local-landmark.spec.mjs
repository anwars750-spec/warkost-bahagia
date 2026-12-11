import { test, expect } from "@playwright/test";
test.describe.configure({ timeout: 90_000 });

test.skip(
  process.env.WARKOST_LOCAL_LANDMARK_PILOT !== "true",
  "Isolated local landmark pilot only",
);

test("local landmarks in four directions move the pin; external search remains off", async ({
  page,
}) => {
  const baseURL = new URL(test.info().project.use.baseURL);
  test.skip(
    !["127.0.0.1", "localhost", "[::1]"].includes(baseURL.hostname),
    "Disposable loopback customer fixture only",
  );
  const origin = baseURL.origin;
  const outbound = new Set();
  const previews = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      outbound.add(url.hostname);
      return route.abort();
    }
    if (
      url.pathname === "/api/location/preview" &&
      route.request().method() === "POST"
    )
      previews.push(route.request().postDataJSON());
    return route.continue();
  });
  const login = await page.request.post(origin + "/api/login", {
    headers: { Origin: origin },
    data: {
      identifier: "customer@warkost.local",
      password: process.env.SEED_DEMO_PASSWORD,
    },
  });
  expect(login.ok()).toBeTruthy();
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Akun", exact: true }).first(),
  ).toBeVisible();
  async function openPicker() {
    const locationButton = page
      .locator("#account-address")
      .getByRole("button", { name: "Pilih titik lokasi", exact: true });
    if (!(await locationButton.isVisible())) {
      const menu =
        page.viewportSize().width <= 620
          ? page.getByRole("navigation", {
              name: "Navigasi pelanggan",
              exact: true,
            })
          : page.locator("header");
      await menu.getByRole("button", { name: "Akun", exact: true }).click();
      await page
        .getByRole("dialog", { name: "Menu akun" })
        .getByRole("button", { name: "Pengaturan Akun", exact: true })
        .click();
    }
    await locationButton.click();
    const dialog = page.getByRole("dialog", {
      name: "Pilih lokasi pengantaran",
    });
    await expect(
      dialog.getByRole("textbox", { name: "Cari lokasi pengantaran" }),
    ).toBeVisible();
    return dialog;
  }
  {
    const dialog = await openPicker();
    await dialog
      .getByRole("textbox", { name: "Cari lokasi pengantaran" })
      .fill("SD");
    await expect(
      dialog.getByRole("button", { name: /SD Negeri Cidadap I\b/ }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: /Cari alamat di Maps/ }),
    ).toHaveCount(0);
    expect(previews).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  {
    const dialog = await openPicker();
    const priorPreviews = previews.length;
    const response = page.waitForResponse((r) =>
      r.url().endsWith("/api/location/autocomplete"),
    );
    await dialog
      .getByRole("textbox", { name: "Cari lokasi pengantaran" })
      .fill("goalpara");
    const result = await response;
    expect(result.ok()).toBe(true);
    expect(result.request().postDataJSON().lookupMode).toBe("local-first");
    expect(
      (await result.json()).suggestions.slice(0, 2).map(({ name }) => name),
    ).toEqual(["Goalpara Hills Tahap 2", "SD Negeri Cidadap I"]);
    const hills = dialog.getByRole("button", {
      name: /Goalpara Hills Tahap 2/,
    });
    await expect(hills).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: /SD Negeri Cidadap I\b/ }),
    ).toBeVisible();
    expect(previews).toHaveLength(priorPreviews);
    await hills.click();
    await expect
      .poll(() => previews.at(-1))
      .toEqual({
        latitude: -6.881125776389759,
        longitude: 106.96891806854471,
      });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  for (const [query, resultName, latitude, longitude] of [
    [
      "Perumahan Asri Village",
      /Perumahan Asri Village/,
      -6.9046216,
      106.9185333,
    ],
    [
      "Goalpara Hills",
      /Goalpara Hills Tahap 2/,
      -6.881125776389759,
      106.96891806854471,
    ],
    [
      "Cikujang",
      /Bukit Cikujang Residence/,
      -6.928830146789551,
      106.92051696777344,
    ],
    [
      "Cemerlang",
      /Perum Cemerlang Mansion/,
      -6.92993688583374,
      106.90804290771484,
    ],
    ["Joglo Pasundan Sukabumi", /Joglo Pasundan Ahmad Sanusi/, -6.9188238, 106.9142215],
    ["Baiturrahim Lingkar Selatan", /Masjid Raya Baiturrahim Lingkar Selatan/, -6.9516382, 106.93007825000001],
    ["Superindo Subang Jaya", /Super Indo Subang Jaya/, -6.9222937, 106.9444492],
    ["Ibu Bunut Surya Kencana", /Rumah Makan Ibu Bunut Suryakencana/, -6.9147057, 106.9331876],
    ["SDN Cikundul", /SDN Cikundul/, -6.9766, 106.9094],
    ["SDN 1 Cidadap Goalpara", /SD Negeri Cidadap I\b/, -6.8851, 106.9654],
    ["Parungseah", /Terminal Angkot Parungseah/, -6.882617, 106.919809],
    ["Puskesmas Cikundul", /Puskesmas Cikundul/, -6.9759559, 106.9101436],
    ["Cisarua", /SD Negeri Cisarua/, -6.86991, 106.974393],
    [
      "Mangkalaya",
      /Gerbang Griya Mangkalaya 2/,
      -6.927477907441601,
      106.87830817703289,
    ],
  ]) {
    const dialog = await openPicker();
    await dialog
      .getByRole("textbox", { name: "Cari lokasi pengantaran" })
      .fill(query);
    await expect(
      dialog.getByText(
        "Patokan lokal Warkost. Cocokkan pin sebelum digunakan.",
        { exact: true },
      ),
    ).toBeVisible();
    await dialog.getByRole("button", { name: resultName }).click();
    await expect.poll(() => previews.at(-1)).toEqual({ latitude, longitude });
    await expect(
      dialog.getByRole("region", { name: "Peta interaktif Sukabumi" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "GUNAKAN LOKASI INI" }),
    ).toBeEnabled();
    // Do not save a fixture address or submit an order.
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  const dialog = await openPicker();
  const miss = page.waitForResponse((r) =>
    r.url().endsWith("/api/location/autocomplete"),
  );
  await dialog
    .getByRole("textbox", { name: "Cari lokasi pengantaran" })
    .fill("Alamat Fiktif Tanpa Patokan 90210");
  expect((await miss).status()).toBe(200);
  const outboundFallback = page.waitForResponse((r) =>
    r.url().endsWith("/api/location/autocomplete"),
  );
  await dialog
    .getByRole("button", { name: "Cari alamat di Maps", exact: true })
    .click();
  expect((await outboundFallback).status()).toBe(503);
  await expect(
    dialog.getByRole("button", { name: /Alamat Fiktif Tanpa Patokan 90210/ }),
  ).toHaveCount(0);
  await page.context().grantPermissions(["geolocation"]);
  await page
    .context()
    .setGeolocation({ latitude: -6.8851, longitude: 106.9654, accuracy: 150 });
  await dialog.getByRole("button", { name: /Gunakan lokasi saat ini/ }).click();
  await expect(dialog.getByText(/GPS belum cukup akurat/)).toBeVisible();
  await page
    .context()
    .setGeolocation({ latitude: -6.8851, longitude: 106.9654, accuracy: 18 });
  await dialog.getByRole("button", { name: /Gunakan lokasi saat ini/ }).click();
  await expect(dialog.getByText(/Perkiraan akurasi GPS: ±18 m/)).toBeVisible();
  expect([...outbound]).toEqual([]);
});
