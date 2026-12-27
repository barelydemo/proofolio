import { test as setup, expect } from "@playwright/test";
import { AUTH_FILE } from "../playwright.config";

const AUTH_PATHS = ["/", "/login", "/signup", "/forgot-password"];

// You log in yourself in the opened browser. The test never sees or types your password.
setup("wait for manual login and save session", async ({ page }) => {
  setup.setTimeout(11 * 60_000);
  await page.goto("/login");

  // Poll: logged in = left the auth pages and a Supabase session cookie exists.
  await expect
    .poll(
      async () => {
        const path = new URL(page.url()).pathname;
        const cookies = await page.context().cookies();
        return !AUTH_PATHS.includes(path) && cookies.some((c) => c.name.startsWith("sb-"));
      },
      { timeout: 10 * 60_000, intervals: [1000] },
    )
    .toBe(true);

  await page.context().storageState({ path: AUTH_FILE });
});
