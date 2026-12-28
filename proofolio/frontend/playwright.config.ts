import { defineConfig, devices } from "@playwright/test";

// Start both servers yourself first: frontend on :3000 and backend on :4000.
export const AUTH_FILE = "e2e/.auth/user.json";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    // Logged-out checks.
    { name: "public", testMatch: /public\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    // Opens a headed browser and waits for you to log in yourself. Run alone, with --headed.
    { name: "login", testMatch: /auth\.setup\.ts/, use: { ...devices["Desktop Chrome"] } },
    // Uses the session saved by "login".
    {
      name: "logged-in",
      testMatch: /(evidence|proof-map)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], storageState: AUTH_FILE },
    },
  ],
});
