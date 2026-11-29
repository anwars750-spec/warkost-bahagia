import { defineConfig } from "@playwright/test";
if (
  !process.env.WARKOST_MIDTRANS_FIXTURE_SETTLEMENT_FILE ||
  new URL(process.env.BASE_URL || "https://invalid").hostname !== "127.0.0.1"
)
  throw Error("Disposable loopback fixture is mandatory");
export default defineConfig({
  testDir: "./tests/payment-browser",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "line",
  use: { baseURL: process.env.BASE_URL },
  projects: [
    {
      name: "desktop-chromium",
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile-chromium",
      use: {
        browserName: "chromium",
        viewport: { width: 393, height: 852 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
