import { defineConfig } from "@playwright/test";

// Mean file runtimes from both attempts of Actions run 52156192559.
// Longest files first, assigned to the lightest group. New files join group 1.
const groups = [
  ["hue-qa-matrix", "hue-multi-engine-coords", "shell-navigation", "administrative-units"], // 110s
  ["hue-fieldwork", "hue-coordinates", "hue-seal-clustering", "retained-public-pages"], // 110s
  ["hue-studies", "hue-attribution", "hue-mobile-vietmap-matrix", "ai-admin"], // 110s
  ["hue-fix-layout", "hue-scan", "searchable-select", "inquiry-consent", "security-headers"], // 111s
  ["hue-resilience", "hue-top-sites", "hue-viewport", "map-credits", "retired-national-redirects"], // 111s
  ["hue-live-qa", "hue-fix-map-clusters-dark", "hue-study-roundtrip", "hue-demo-flow"], // 112s
  ["hue-research-session", "hue-vietmap", "hue-channel-finance"], // 113s
  ["hue"], // 114s
];
const fast = process.env.ECOM_E2E_FAST === "true";
const shard = process.env.ECOM_E2E_SHARD;
const group = shard ? groups.findIndex((_, i) => shard === `${i + 1}/${groups.length}`) : -1;
if (shard && group < 0) throw new Error(`Invalid shard: ${shard}`);
const specs = (names: string[]) => names.map(name => `**/${name}.spec.ts`);

export default defineConfig({
  testDir: "./tests/e2e",
  ...(!fast && shard && {
    fullyParallel: true,
    shard: { current: group + 1, total: groups.length },
  }),
  // Keep extended visual sweeps and the second desktop size for manual runs.
  ...(fast && {
    ...(group > 0 && { testMatch: specs(groups[group]) }),
    testIgnore: [
      "**/hue-visual-upgrade.spec.ts", "**/hue-map-frame.spec.ts",
      ...(group === 0 ? specs(groups.slice(1).flat()) : []),
    ],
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
