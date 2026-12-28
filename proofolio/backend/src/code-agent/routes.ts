import { Router } from "express";
import { z } from "zod";
import { getAuth, requireAuth } from "../auth.js";
import { requireConsent } from "../consent.js";
import { supabaseAdmin } from "../supabase-admin.js";
import { runCodeAgent } from "./agent.js";
import { loadCodeAgentConfig } from "./config.js";
import { generatePatterns } from "./patterns-ai.js";
import { createGithubReader } from "./reader.js";

const MAX_GLOBAL_RUNS = 2;
const RUN_TIMEOUT_MS = 10 * 60 * 1000;

// Runs in this server process. On restart they are gone, so a "running" row without one here is treated as failed.
const activeRuns = new Set<string>();

export const COLUMNS = "status, results, github_login, repos_scanned, error, claims_updated_at, started_at, finished_at";

export const rowSchema = z.object({
  status: z.enum(["running", "done", "partial", "failed"]),
  results: z.array(z.unknown()),
  github_login: z.string(),
  repos_scanned: z.unknown(),
  error: z.string().nullable(),
  claims_updated_at: z.string().nullable(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
});
const claimsSchema = z.object({ skills: z.array(z.object({ name: z.string() })), updated_at: z.string() });
const connectionSchema = z.object({ github_login: z.string() });

const sameTime = (a: string | null, b: string | null) => a !== null && b !== null && new Date(a).getTime() === new Date(b).getTime();

export function effectiveStatus(userId: string, row: z.infer<typeof rowSchema>, now = Date.now()) {
  if (row.status !== "running") return { status: row.status, error: row.error };
  const tooOld = now - new Date(row.started_at).getTime() > RUN_TIMEOUT_MS;
  if (!activeRuns.has(userId) || tooOld) return { status: "failed" as const, error: "The scan was interrupted. Try again." };
  return { status: row.status, error: row.error };
}

export const evidenceRouter = Router();

// Latest scan for the logged-in candidate. The frontend polls this while status is "running".
evidenceRouter.get("/", requireAuth, requireConsent, async (_req, res) => {
  const { user, supabase } = getAuth(res);
  const [evRes, claimsRes] = await Promise.all([
    supabase.from("code_evidence").select(COLUMNS).eq("user_id", user.id).maybeSingle(),
    supabase.from("resume_claims").select("updated_at").eq("user_id", user.id).maybeSingle(),
  ]);
  if (evRes.error || claimsRes.error) {
    console.error("GET /evidence failed:", evRes.error?.message ?? claimsRes.error?.message);
    res.status(500).json({ error: "Could not load evidence" });
    return;
  }
  const row = rowSchema.safeParse(evRes.data);
  if (!row.success) {
    res.status(404).json({ error: "No evidence scan yet" });
    return;
  }
  const { status, error } = effectiveStatus(user.id, row.data);
  const claimsUpdatedAt = claimsRes.data?.updated_at ?? null;
  res.json({
    status,
    error,
    results: row.data.results,
    github_login: row.data.github_login,
    repos_scanned: row.data.repos_scanned,
    started_at: row.data.started_at,
    finished_at: row.data.finished_at,
    stale: status !== "running" && claimsUpdatedAt !== null && !sameTime(row.data.claims_updated_at, claimsUpdatedAt),
  });
});

// Start a scan in the background. Reply 202 at once; the result is saved to code_evidence.
evidenceRouter.post("/", requireAuth, requireConsent, async (_req, res) => {
  const { user, supabase } = getAuth(res);

  let config;
  try {
    config = loadCodeAgentConfig();
  } catch (err) {
    console.error(err instanceof Error ? err.message : "Code Agent config error");
    res.status(500).json({ error: "Code Agent is not set up on the server." });
    return;
  }

  if (activeRuns.has(user.id)) {
    res.status(409).json({ error: "A scan is already running." });
    return;
  }
  if (activeRuns.size >= MAX_GLOBAL_RUNS) {
    res.set("Retry-After", "60").status(503).json({ error: "Too many scans right now. Try again in a minute.", retry_after_seconds: 60 });
    return;
  }

  const [claimsRes, ghRes] = await Promise.all([
    supabase.from("resume_claims").select("skills, updated_at").eq("user_id", user.id).maybeSingle(),
    supabase.from("github_connections").select("github_login").eq("user_id", user.id).maybeSingle(),
  ]);
  if (claimsRes.error || ghRes.error) {
    console.error("POST /evidence lookup failed:", claimsRes.error?.message ?? ghRes.error?.message);
    res.status(500).json({ error: "Could not start the scan" });
    return;
  }
  const claims = claimsSchema.safeParse(claimsRes.data);
  if (!claims.success || claims.data.skills.length === 0) {
    res.status(409).json({ error: "Find your skills first." });
    return;
  }
  const gh = connectionSchema.safeParse(ghRes.data);
  if (!gh.success) {
    res.status(409).json({ error: "Connect your GitHub account first." });
    return;
  }

  activeRuns.add(user.id); // claim the slot before any await below
  const startedAt = new Date().toISOString();
  const { error: insertError } = await supabaseAdmin.from("code_evidence").upsert(
    {
      user_id: user.id,
      status: "running",
      results: [],
      github_login: gh.data.github_login,
      repos_scanned: {},
      error: null,
      claims_updated_at: claims.data.updated_at,
      started_at: startedAt,
      finished_at: null,
    },
    { onConflict: "user_id" },
  );
  if (insertError) {
    activeRuns.delete(user.id);
    console.error("POST /evidence save failed:", insertError.message);
    res.status(500).json({ error: "Could not start the scan" });
    return;
  }

  res.status(202).json({ status: "running", started_at: startedAt });

  const userId = user.id;
  const reader = createGithubReader({
    token: config.GITHUB_READ_TOKEN,
    maxRequests: config.CODE_AGENT_MAX_REQUESTS,
    minRateRemaining: config.CODE_AGENT_MIN_RATE_REMAINING,
  });
  void runCodeAgent(
    { login: gh.data.github_login, skills: claims.data.skills.map((s) => s.name) },
    {
      reader,
      generatePatterns,
      limits: {
        maxRepos: config.CODE_AGENT_MAX_REPOS,
        maxFiles: config.CODE_AGENT_MAX_FILES,
        maxFileBytes: config.CODE_AGENT_MAX_FILE_BYTES,
      },
    },
  )
    .then(async (result) => {
      const { error } = await supabaseAdmin
        .from("code_evidence")
        .update({
          status: result.partial ? "partial" : "done",
          results: result.results,
          repos_scanned: {
            repos: result.repos,
            forks_skipped: result.forks_skipped,
            stop_reason: result.stop_reason,
            requests_used: reader.requestsUsed(),
          },
          finished_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
      if (error) console.error("Saving evidence failed:", error.message);
      console.info(`[code-agent] finished status=${result.partial ? "partial" : "done"} requests=${reader.requestsUsed()}`);
    })
    .catch(async (err: unknown) => {
      console.error("[code-agent] failed:", err instanceof Error ? err.message : "unknown");
      await supabaseAdmin
        .from("code_evidence")
        .update({ status: "failed", error: "The scan failed. Try again later.", finished_at: new Date().toISOString() })
        .eq("user_id", userId);
    })
    .finally(() => activeRuns.delete(userId));
});
