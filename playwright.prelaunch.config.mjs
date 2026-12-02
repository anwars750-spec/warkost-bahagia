import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/prelaunch-browser",
  workers: 1,
  retries: 0,
  reporter: "line",
  use: { baseURL: process.env.BASE_URL, screenshot: "only-on-failure" },
  projects: [
    {
      name: "desktop-chromium",
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
    {
      name: "android-chromium",
      use: { ...devices["Pixel 7"], browserName: "chromium" },
    },
    {
      name: "iphone-webkit",
      use: { ...devices["iPhone 13"], browserName: "webkit" },
    },
  ],
});
