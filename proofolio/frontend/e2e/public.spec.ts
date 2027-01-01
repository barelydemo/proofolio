import { test, expect, type Locator, type Page } from "@playwright/test";

// No real emails are ever submitted. Only example.com addresses, and signup / forgot-password
// are only submitted with input that fails validation before anything reaches Supabase.

function collectConsoleProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

// Extra scroll = page taller than its real content (decorative scene sticking out).
async function measureScroll(page: Page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    let contentBottom = 0;
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      if (el.closest(".proof-scene")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      contentBottom = Math.max(contentBottom, r.bottom + window.scrollY);
    }
    return {
      scrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: doc.scrollHeight,
      innerHeight: window.innerHeight,
      contentBottom: Math.ceil(contentBottom),
    };
  });
}

test.describe("1. Home page", () => {
  test("desktop 1366: no extra scroll, Sample label, no console errors", async ({ page }, info) => {
    await page.setViewportSize({ width: 1366, height: 650 });
    const problems = collectConsoleProblems(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const m = await measureScroll(page);
    await info.attach("scroll", { body: JSON.stringify(m, null, 2), contentType: "application/json" });
    expect(m.scrollWidth, "no horizontal scroll").toBeLessThanOrEqual(m.innerWidth);
    expect(m.scrollHeight, "page not taller than its content").toBeLessThanOrEqual(
      Math.max(m.contentBottom, m.innerHeight) + 2,
    );

    await expect(page.locator(".proof-scene").getByText("Sample", { exact: true })).toBeVisible();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("mobile 390: no horizontal scroll, no console errors", async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const problems = collectConsoleProblems(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const m = await measureScroll(page);
    await info.attach("scroll", { body: JSON.stringify(m, null, 2), contentType: "application/json" });
    expect(m.scrollWidth, "no horizontal scroll").toBeLessThanOrEqual(m.innerWidth);
    await expect(page.getByRole("link", { name: /create your account/i }).first()).toBeVisible();
    await page.screenshot({ path: info.outputPath("home-mobile.png"), fullPage: true });
    expect(problems, problems.join("\n")).toEqual([]);
  });
});

test.describe("2. Protected pages when logged out", () => {
  for (const path of ["/dashboard", "/consent", "/resume", "/proof-map", "/assessments", "/history", "/github", "/reset-password"]) {
    test(`${path} redirects to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    });
  }
});

const validity = (input: Locator, key: "valid" | "valueMissing" | "typeMismatch") =>
  input.evaluate((el: HTMLInputElement, k) => el.validity[k], key);

// Turns off browser validation so the server-side zod check is tested too.
async function skipBrowserValidation(page: Page) {
  await page.locator("form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
}

test.describe("3. Form validation", () => {
  test("login: browser blocks empty and bad email", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /log in/i }).click();
    expect(await validity(page.getByLabel("Email"), "valid")).toBe(false);
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: /log in/i }).click();
    expect(await validity(page.getByLabel("Email"), "typeMismatch")).toBe(true);
    await expect(page).toHaveURL(/\/login$/);
  });

  test("login: server rejects bad email and short password", async ({ page }) => {
    await page.goto("/login");
    await skipBrowserValidation(page);
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password", { exact: true }).fill("whatever123");
    await page.getByRole("button", { name: /log in/i }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Enter a valid email.");

    await page.getByLabel("Email").fill("e2e-check@example.com");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await page.getByRole("button", { name: /log in/i }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Password must be at least 8 characters.");
  });

  test("login: wrong password shows error and keeps the email", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("e2e-check@example.com");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password-123");
    await page.getByRole("button", { name: /log in/i }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Wrong email or password, or email not confirmed.");
    await expect(page.getByLabel("Email")).toHaveValue("e2e-check@example.com");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("signup: browser blocks empty form", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: /create account/i }).click();
    expect(await validity(page.getByLabel("Full name"), "valueMissing")).toBe(true);
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("signup: server rejects empty name, bad email, short password", async ({ page }) => {
    await page.goto("/signup");
    await skipBrowserValidation(page);
    const submit = () => page.getByRole("button", { name: /create account/i }).click();

    await page.getByLabel("Full name").fill("   ");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await submit();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Enter your full name.");

    await page.getByLabel("Full name").fill("E2E Check");
    await submit();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Enter a valid email.");
    // Fields kept after the error.
    await expect(page.getByLabel("Full name")).toHaveValue("E2E Check");

    // Password still fails, so nothing is sent to Supabase.
    await page.getByLabel("Email").fill("e2e-check@example.com");
    await submit();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Password must be at least 8 characters.");
  });

  test("forgot-password: browser and server reject bad email", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByRole("button", { name: /send reset link/i }).click();
    expect(await validity(page.getByLabel("Email"), "valueMissing")).toBe(true);

    await skipBrowserValidation(page);
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: /send reset link/i }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Enter a valid email.");
    await expect(page.getByLabel("Email")).toHaveValue("not-an-email");
  });
});

test("no hydration error when a browser extension adds attributes to <body>", async ({ page }) => {
  const problems = collectConsoleProblems(page);
  // Same as ColorZilla: set the attribute as soon as <body> exists, before React hydrates.
  await page.addInitScript(() => {
    new MutationObserver((_m, obs) => {
      if (document.body) {
        document.body.setAttribute("cz-shortcut-listen", "true");
        obs.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(await page.locator("body").getAttribute("cz-shortcut-listen")).toBe("true");
  expect(problems.filter((p) => /hydrat|scroll-behavior/i.test(p))).toEqual([]);
});
