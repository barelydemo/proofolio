import { test, expect, type Page } from "@playwright/test";
import { z } from "zod";
import { contrast } from "./helpers";

const evidenceSchema = z.object({
  repo: z.string(),
  path: z.string(),
  line_start: z.number(),
  line_end: z.number(),
  snippet: z.string(),
  url: z.string(),
  kind: z.enum(["code", "file", "dependency"]),
});
const scanSchema = z.object({
  status: z.string(),
  results: z.array(
    z.object({
      skill: z.string(),
      status: z.enum(["strong", "weak", "none"]),
      checked: z.boolean(),
      reason: z.string().nullable().optional(),
      evidence: z.array(evidenceSchema),
    }),
  ),
});
type Scan = z.infer<typeof scanSchema>;

test.describe.configure({ mode: "serial" });

// Opens /resume and returns the scan JSON the page itself loaded.
async function openResume(page: Page): Promise<Scan | null> {
  const resp = page.waitForResponse(
    (r) => /\/evidence$/.test(new URL(r.url()).pathname) && r.request().method() === "GET",
  );
  await page.goto("/resume");
  const r = await resp;
  if (r.status() === 404) return null;
  return scanSchema.parse(await r.json());
}

const skillRow = (page: Page, name: string) =>
  page.locator("li").filter({
    has: page.locator("summary span.font-medium", { hasText: new RegExp(`^${name}$`, "i") }),
  });

test("4. Find evidence again: TypeScript green, no 'Could not check'", async ({ page }, info) => {
  test.setTimeout(8 * 60_000);
  await openResume(page);
  await expect(page).toHaveURL(/\/resume$/);

  const button = page.getByRole("button", { name: /^Find evidence( again)?$/ });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByRole("button", { name: "Reading your repositories..." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Find evidence again" })).toBeVisible({ timeout: 7 * 60_000 });

  // Final state, as stored by the backend.
  const scan = await openResume(page);
  expect(scan, "scan result exists").not.toBeNull();
  const summary = scan!.results.map(
    (r) => `${r.skill}: ${r.checked ? r.status : `unchecked (${r.reason ?? "not_checked"})`} [${r.evidence.length}]`,
  );
  await info.attach("skills", { body: `status=${scan!.status}\n${summary.join("\n")}`, contentType: "text/plain" });
  await page.screenshot({ path: info.outputPath("resume-evidence.png"), fullPage: true });

  expect(scan!.status, "scan finished").toMatch(/^(done|partial)$/);
  await expect(page.getByText("Could not check this skill")).toHaveCount(0);

  const ts = skillRow(page, "typescript");
  await expect(ts, "TypeScript is listed").toHaveCount(1);
  await expect(ts.getByText("Found in code")).toBeVisible();
});

test("5. Three green evidence links show the skill on GitHub", async ({ page, request }, info) => {
  test.setTimeout(3 * 60_000);
  const scan = await openResume(page);
  expect(scan).not.toBeNull();

  // One link per skill; prefer real code over a whole-file match.
  const picks = scan!.results
    .filter((r) => r.checked && r.status === "strong")
    .map((r) => ({
      skill: r.skill,
      ev: r.evidence.find((e) => e.kind === "code") ?? r.evidence.find((e) => e.kind !== "dependency"),
    }))
    .filter((p): p is { skill: string; ev: z.infer<typeof evidenceSchema> } => p.ev !== undefined)
    // Real code matches first: a whole-file match (languages) proves less.
    .sort((a, b) => Number(b.ev.kind === "code") - Number(a.ev.kind === "code"))
    .slice(0, 3);
  expect(picks.length, "at least 3 green skills with code evidence").toBe(3);

  const report: string[] = [];
  for (const { skill, ev } of picks) {
    // https://github.com/{owner}/{repo}/blob/{sha}/{path}#L1-L10
    const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([0-9a-f]{40})\/([^#]+)#L(\d+)-L(\d+)$/.exec(ev.url);
    expect(m, `pinned URL format: ${ev.url}`).not.toBeNull();
    const [, owner, repo, sha, path, a, b] = m!;
    expect(Number(a)).toBe(ev.line_start);
    expect(Number(b)).toBe(ev.line_end);

    // The real lines at that commit.
    const raw = await request.get(`https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${path}`);
    expect(raw.ok(), `raw file for ${skill}`).toBe(true);
    const lines = (await raw.text()).split(/\r?\n/).slice(ev.line_start - 1, ev.line_end);

    // Snippet must be those exact lines ([secret] masks and long-line cuts allowed).
    const pattern = ev.snippet
      .split("\n")
      .map((l) =>
        l
          .split("[secret]")
          .map((part) => part.replace(/…$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*?") + (l.endsWith("…") ? ".*" : ""),
      )
      .join("\n");
    expect(lines.join("\n"), `snippet matches GitHub lines for ${skill}`).toMatch(new RegExp(`^${pattern}$`));

    // The GitHub page itself opens and shows the highlighted lines.
    await page.goto(ev.url);
    await page.waitForLoadState("domcontentloaded");
    const shot = info.outputPath(`github-${skill.replace(/\W+/g, "_")}.png`);
    await page.screenshot({ path: shot });
    report.push(`## ${skill}  (${ev.kind})\n${ev.url}\n${lines.map((l, i) => `${ev.line_start + i}: ${l}`).join("\n")}`);
  }
  await info.attach("github-lines", { body: report.join("\n\n"), contentType: "text/plain" });
  console.log(`\n${report.join("\n\n")}\n`);
});

test.describe("readable with a dark OS setting", () => {
  test.use({ colorScheme: "dark" });

  test("6. snippets are readable and 'Find evidence again' looks like a button", async ({ page }, info) => {
    await openResume(page);
    const button = page.getByRole("button", { name: /^Find evidence( again)?$/ });
    await expect(button).toBeVisible();
    // Button stands out from the white page (WCAG 3:1 for UI parts), and its text is readable.
    expect(await contrast(button, "backgroundColor", page.locator("body"))).toBeGreaterThanOrEqual(3);
    expect(await contrast(button, "color", "self")).toBeGreaterThanOrEqual(4.5);
    expect(await button.evaluate((e) => getComputedStyle(e).cursor)).toBe("pointer");

    const row = page.locator("li details:has(pre)").first();
    await row.locator("summary").click();
    const pre = row.locator("pre").first();
    await expect(pre).toBeVisible();
    await page.screenshot({ path: info.outputPath("resume-dark-os.png"), fullPage: true });
    // Code text vs its own background: WCAG AA 4.5:1.
    expect(await contrast(pre.locator("code"), "color", pre)).toBeGreaterThanOrEqual(4.5);
  });
});
