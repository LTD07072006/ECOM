import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: !!process.env.ECOM_E2E_SHARD,
  // Keep extended visual sweeps and the second desktop size for manual runs.
  ...(process.env.ECOM_E2E_FAST === "true" && {
    testIgnore: ["**/hue-visual-upgrade.spec.ts", "**/hue-map-frame.spec.ts"],
    grepInvert: /1440×900/,
  }),
  // Three workers crashed the single CI app server (run 52141164061).
  workers: process.env.CI ? 1 : 4,
  timeout: 75_000,
  expect: { timeout: 10_000 },
  use: {
    browserName: "chromium",
    launchOptions: {
      executablePath: process.env.E2E_CHROMIUM_PATH,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
});
