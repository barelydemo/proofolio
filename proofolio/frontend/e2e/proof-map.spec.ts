import { test, expect, type Page, type Route } from "@playwright/test";
import { contrast } from "./helpers";

// Most tests mock the backend's GET /proof-map so every state can be shown. The page itself still needs
// the saved login (project "logged-in"). The last test uses the real backend.

const T = "2026-12-01T10:00:00.000Z";
const ev = (path: string) => ({
  repo: "app",
  path,
  line_start: 3,
  line_end: 7,
  snippet: `const x = 1; // ${path}`,
  url: `https://github.com/someone/app/blob/abc/${path}#L3-L7`,
  kind: "code",
  strength: "use",
});
const row = (name: string, rating: string, yellow_kind: string | null, reason_code: string, evidence: unknown[] = []) => ({
  name,
  category: "framework",
  quote: `Built apps with ${name}`,
  rating,
  yellow_kind,
  reason_code,
  evidence,
  viva: null,
});

const FULL = {
  skills: [
    row("React", "yellow", "strong", "strong_viva_pending", [ev("src/App.tsx"), ev("src/List.tsx")]),
    row("Redis", "yellow", "weak", "weak_dependency", [ev("package.json")]),
    row("RBAC", "yellow", "weak", "weak_ui_check", [ev("frontend/lib/auth.ts")]),
    row("Kafka", "red", null, "no_evidence"),
    row("Zig", "not_checked", null, "not_checked"),
    row("Leadership", "grey", null, "not_in_code"),
  ],
  counts: { total: 6, green: 0, yellow: 3, yellow_strong: 1, yellow_weak: 2, red: 1, grey: 1, not_checked: 1 },
  scan: { status: "done", error: null, started_at: T, finished_at: T },
  stale: false,
};

const isApi = (path: string) => (u: URL) => u.port !== "3000" && u.pathname === path;

type Reply = { status: number; body?: unknown; delayMs?: number };

// In dev, React runs the first load twice, so replies depend on test state, not on call count.
async function mockMap(page: Page, reply: Reply | (() => Reply)) {
  await page.route(isApi("/proof-map"), async (route: Route) => {
    const r = typeof reply === "function" ? reply() : reply;
    if (r.delayMs) await new Promise((res) => setTimeout(res, r.delayMs));
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body ?? { error: "Boom" }) });
  });
}

const rows = (page: Page) => page.getByTestId("proof-row");
const names = (page: Page) => rows(page).getByTestId("skill-name");
const detail = (page: Page) => page.getByTestId("skill-detail");
const openSkill = (page: Page, i: number) => rows(page).nth(i).getByRole("button").click();

test("proof map - shows every skill with its label, reason and order", async ({ page }) => {
  await mockMap(page, { status: 200, body: FULL });
  await page.goto("/proof-map");

  await expect(page.getByRole("heading", { name: "Proof map", level: 1 })).toBeVisible();
  await expect(rows(page)).toHaveCount(6);

  // Strong yellow first, then weak yellow, red, not checked, grey.
  await expect(names(page)).toHaveText(["React", "Redis", "RBAC", "Kafka", "Zig", "Leadership"]);
  await expect(rows(page).nth(0)).toContainText("Code found, viva pending");
  await expect(rows(page).nth(1)).toContainText("Weak evidence");
  await expect(rows(page).nth(3)).toContainText("No evidence found");
  await expect(rows(page).nth(4)).toContainText("Not checked");
  await expect(rows(page).nth(5)).toContainText("Code can't show this");

  // The first skill is open; clicking another one shows its reason and resume quote.
  await expect(detail(page).getByRole("heading", { name: "React" })).toBeVisible();
  await openSkill(page, 1);
  await expect(detail(page)).toContainText("Only listed as a dependency");
  await openSkill(page, 2);
  await expect(detail(page)).toContainText("Nothing on the server blocks access");
  await detail(page).getByRole("tab", { name: "Why this rating" }).click();
  await expect(detail(page)).toContainText("Built apps with RBAC");

  // Both yellow counts at the top, nothing green.
  await expect(page.getByTestId("count-yellowStrong")).toContainText("1");
  await expect(page.getByTestId("count-yellowWeak")).toContainText("2");
  await expect(page.getByTestId("count-green")).toContainText("0");
  await expect(page.getByText("Nothing is proven yet.")).toBeVisible();
  await expect(page.locator('[data-group="green"]')).toHaveCount(0);
  await expect(page.getByText("not that the claim is false")).toBeVisible();
});

test("proof map - evidence opens with GitHub links that open in a new tab", async ({ page }) => {
  await mockMap(page, { status: 200, body: FULL });
  await page.goto("/proof-map");

  await expect(rows(page).nth(0)).toContainText("2 pieces of evidence");
  const link = detail(page).getByRole("link", { name: /app\/src\/App\.tsx, lines 3–7/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://github.com/someone/app/blob/abc/src/App.tsx#L3-L7");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(detail(page).locator("pre")).toHaveCount(2);
  // No evidence -> no code.
  await openSkill(page, 3);
  await expect(detail(page)).toContainText("No code to show for this skill.");
  await expect(detail(page).locator("pre")).toHaveCount(0);
});

test("proof map - filter and search narrow the list", async ({ page }) => {
  await mockMap(page, { status: 200, body: FULL });
  await page.goto("/proof-map");

  const filter = page.getByRole("combobox", { name: "Filter skills" });
  // Groups with 0 skills are not offered.
  await expect(filter.locator("option", { hasText: "Proven" })).toHaveCount(0);

  await filter.selectOption("yellowWeak");
  await expect(names(page)).toHaveText(["Redis", "RBAC"]);
  await expect(detail(page).getByRole("heading", { name: "Redis" })).toBeVisible();
  await filter.selectOption("yellowStrong");
  await expect(names(page)).toHaveText(["React"]);
  await filter.selectOption("all");
  await expect(rows(page)).toHaveCount(6);

  const search = page.getByRole("searchbox", { name: "Search skills" });
  await search.fill("kaf");
  await expect(names(page)).toHaveText(["Kafka"]);
  await search.fill("nothing like this");
  await expect(page.getByText("No skills match your search.")).toBeVisible();
  await expect(detail(page)).toHaveCount(0);
});

test("proof map - loading skeleton while the request is slow", async ({ page }) => {
  await mockMap(page, { status: 200, body: FULL, delayMs: 1500 });
  await page.goto("/proof-map");
  await expect(page.getByRole("status", { name: "Loading your proof map" })).toBeVisible();
  await expect(rows(page)).toHaveCount(6);
  await expect(page.getByRole("status", { name: "Loading your proof map" })).toHaveCount(0);
});

test("proof map - no claims shows a link to the resume page", async ({ page }) => {
  await mockMap(page, { status: 404, body: { error: "No skills found yet." } });
  await page.goto("/proof-map");
  await expect(page.getByRole("heading", { name: "No skills to map yet" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Go to resume" })).toHaveAttribute("href", "/resume");
});

test("proof map - server error shows a message and Try again works", async ({ page }) => {
  let broken = true;
  await mockMap(page, () => (broken ? { status: 500, body: { error: "Could not load the proof map" } } : { status: 200, body: FULL }));
  await page.goto("/proof-map");
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Could not load the proof map");
  broken = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(rows(page)).toHaveCount(6);
});

test("proof map - no scan yet: Find evidence starts a scan and the page follows it", async ({ page }) => {
  const notScanned = {
    ...FULL,
    skills: FULL.skills.map((s) => ({ ...s, rating: "not_checked", yellow_kind: null, reason_code: "not_scanned", evidence: [] })),
    counts: { total: 6, green: 0, yellow: 0, yellow_strong: 0, yellow_weak: 0, red: 0, grey: 0, not_checked: 6 },
    scan: null,
  };
  const running = { ...notScanned, scan: { status: "running", error: null, started_at: T, finished_at: null } };
  // 0 = before the click, 1 = scan just started (one "running" reply), 2 = scan done.
  let phase = 0;
  await mockMap(page, () => {
    if (phase === 0) return { status: 200, body: notScanned };
    if (phase === 1) {
      phase = 2;
      return { status: 200, body: running };
    }
    return { status: 200, body: FULL };
  });
  let posted = 0;
  await page.route(isApi("/evidence"), async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted++;
    phase = 1;
    await route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ status: "running" }) });
  });

  await page.goto("/proof-map");
  await expect(detail(page)).toContainText("This skill was not part of the last scan.");
  await page.getByRole("button", { name: "Find evidence" }).click();
  expect(posted).toBe(1);
  await expect(page.getByText("Reading your repositories. This page updates by itself")).toBeVisible();
  // Polling picks up the finished scan.
  await expect(rows(page).first()).toContainText("Code found, viva pending", { timeout: 10_000 });
  await expect(page.getByText("Reading your repositories. This page updates by itself")).toHaveCount(0);
});

test("proof map - stale, partial and failed scans show a notice", async ({ page }) => {
  await mockMap(page, { status: 200, body: { ...FULL, stale: true } });
  await page.goto("/proof-map");
  await expect(page.getByText("Your skills changed after the last scan")).toBeVisible();
  await expect(page.getByRole("button", { name: "Find evidence again" })).toBeVisible();

  await page.unrouteAll();
  await mockMap(page, { status: 200, body: { ...FULL, scan: { ...FULL.scan, status: "partial" } } });
  await page.reload();
  await expect(page.getByText("The last scan stopped early")).toBeVisible();

  await page.unrouteAll();
  await mockMap(page, { status: 200, body: { ...FULL, scan: { ...FULL.scan, status: "failed", error: "The scan was interrupted. Try again." } } });
  await page.reload();
  await expect(page.getByText("The scan was interrupted. Try again.")).toBeVisible();
});

test("proof map - mobile 390px: no sideways scroll, tap targets at least 44px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const long = {
    ...FULL,
    skills: [row("React", "yellow", "strong", "strong_viva_pending", [ev("src/some/very/long/folder/name/that/keeps/going/Component.tsx")]), ...FULL.skills.slice(1)],
  };
  await mockMap(page, { status: 200, body: long });
  await page.goto("/proof-map");
  await openSkill(page, 0);
  await expect(detail(page)).toBeFocused();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const targets = page.getByRole("main").locator("button, select, a");
  const n = await targets.count();
  expect(n).toBeGreaterThan(5);
  for (let i = 0; i < n; i++) {
    const box = await targets.nth(i).boundingBox();
    expect(box?.height ?? 0, await targets.nth(i).innerText()).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: "test-results/proof-map-mobile.png", fullPage: true });
});

test("proof map - works with the keyboard and labels are readable", async ({ page }) => {
  await mockMap(page, { status: 200, body: FULL });
  await page.goto("/proof-map");
  await expect(rows(page)).toHaveCount(6);

  const redis = rows(page).nth(1).getByRole("button");
  await redis.focus();
  await page.keyboard.press("Enter");
  await expect(redis).toHaveAttribute("aria-current", "true");
  await expect(detail(page).getByRole("heading", { name: "Redis" })).toBeVisible();
  const outline = await redis.evaluate((e) => getComputedStyle(e).outlineStyle);
  expect(outline).not.toBe("none");

  await detail(page).getByRole("tab", { name: /^Evidence/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(detail(page).getByRole("tab", { name: "Why this rating" })).toBeFocused();
  await expect(detail(page)).toContainText("Built apps with Redis");

  // Every badge label meets 4.5:1 on its own tint.
  const badges = rows(page).getByTestId("badge");
  for (let i = 0; i < (await badges.count()); i++) {
    expect(await contrast(badges.nth(i), "color", "self")).toBeGreaterThanOrEqual(4.5);
  }
});

test("proof map - real backend: one row per claimed skill, nothing green", async ({ page }) => {
  const resp = page.waitForResponse((r) => isApi("/proof-map")(new URL(r.url())));
  await page.goto("/proof-map");
  const r = await resp;
  if (r.status() === 404) {
    await expect(page.getByRole("heading", { name: "No skills to map yet" })).toBeVisible();
    return;
  }
  expect(r.status()).toBe(200);
  const body = (await r.json()) as typeof FULL;
  await expect(rows(page)).toHaveCount(body.counts.total);
  expect(body.counts.green).toBe(0);
  await expect(page.locator('[data-group="green"]')).toHaveCount(0);
  await page.screenshot({ path: "test-results/proof-map-real.png", fullPage: true });
});
