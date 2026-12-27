"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { apiFetch, readApiError } from "@/lib/api";

const POLL_MS = 3000;

const evidenceSchema = z
  .object({
    repo: z.string(),
    path: z.string(),
    line_start: z.number(),
    line_end: z.number(),
    snippet: z.string(),
    url: z.url(),
    kind: z.enum(["code", "file", "dependency"]),
  })
  .transform((e) => ({ repo: e.repo, path: e.path, lineStart: e.line_start, lineEnd: e.line_end, snippet: e.snippet, url: e.url, kind: e.kind }));

const resultSchema = z.object({
  skill: z.string(),
  status: z.enum(["strong", "weak", "none"]),
  evidence: z.array(evidenceSchema),
  checked: z.boolean(),
  // Older scans have no reason; treat unchecked ones as "not_checked".
  reason: z.enum(["not_checked", "not_in_code"]).nullable().optional(),
});

// Backend sends snake_case; convert to camelCase at the boundary.
const scanSchema = z
  .object({
    status: z.enum(["running", "done", "partial", "failed"]),
    error: z.string().nullable(),
    results: z.array(resultSchema),
    github_login: z.string(),
    stale: z.boolean(),
    finished_at: z.string().nullable(),
  })
  .transform((s) => ({
    status: s.status,
    error: s.error,
    results: s.results,
    githubLogin: s.github_login,
    stale: s.stale,
    finishedAt: s.finished_at,
  }));

type Scan = z.infer<typeof scanSchema>;
type Result = z.infer<typeof resultSchema>;

const STATUS_VIEW: Record<Result["status"], { icon: string; label: string; className: string }> = {
  strong: { icon: "🟢", label: "Found in code", className: "text-green-700 dark:text-green-400" },
  weak: { icon: "🟡", label: "Only in setup or dependencies", className: "text-yellow-700 dark:text-yellow-400" },
  none: { icon: "🔴", label: "No evidence found", className: "text-red-700 dark:text-red-400" },
};

// Grey, not red: these skills were not searched, so "no evidence" would be wrong.
const UNCHECKED_VIEW = {
  not_checked: { icon: "⚪", label: "Could not check this skill", className: "text-zinc-500" },
  not_in_code: { icon: "⚪", label: "Not something code can show", className: "text-zinc-500" },
} as const;

function viewFor(r: Result) {
  if (r.checked) return STATUS_VIEW[r.status];
  return UNCHECKED_VIEW[r.reason ?? "not_checked"];
}

const rank = (r: Result) => (r.checked ? { strong: 0, weak: 1, none: 2 }[r.status] : 3);

export function EvidencePanel() {
  const [scan, setScan] = useState<Scan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/evidence");
      if (res.status === 404) return setScan(null);
      if (!res.ok) return setError(await readApiError(res));
      const parsed = scanSchema.safeParse(await res.json());
      if (parsed.success) setScan(parsed.data);
      else setError("Unexpected response from the server.");
    } catch {
      // Optional on load; the button still works.
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  // Poll while a scan is running.
  const running = scan?.status === "running";
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [running, load]);

  async function start() {
    setError(null);
    setStarting(true);
    try {
      const res = await apiFetch("/evidence", { method: "POST" });
      if (res.status !== 202) return setError(await readApiError(res));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the scan.");
    } finally {
      setStarting(false);
    }
  }

  const results = scan ? [...scan.results].sort((a, b) => rank(a) - rank(b)) : [];

  return (
    <section className="mt-12 border-t border-zinc-200 pt-8 dark:border-zinc-800">
      <h2 className="text-2xl font-semibold">Evidence in your code</h2>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        We read your own public repositories (not forks) and look for code that uses each skill. Your code is only
        read, never run. Anything that looks like a password or key is hidden.
      </p>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      {scan?.stale && <p className="mt-3 text-sm text-amber-700">Your skills changed since this scan. Find evidence again.</p>}
      {scan?.status === "partial" && (
        <p className="mt-3 text-sm text-amber-700">
          The scan stopped early to stay within GitHub limits. Results below are from the part that was read.
        </p>
      )}
      {scan?.status === "failed" && <p className="mt-3 text-sm text-red-600">{scan.error ?? "The scan failed. Try again."}</p>}

      <div className="mt-4">
        <button
          type="button"
          onClick={start}
          disabled={starting || running}
          className="inline-flex h-11 cursor-pointer items-center rounded-full bg-[#496344] px-6 text-[15px] font-medium text-white shadow-sm transition-colors hover:bg-[#3B5237] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496344] disabled:cursor-default disabled:opacity-60"
        >
          {running ? "Reading your repositories..." : starting ? "Starting..." : scan ? "Find evidence again" : "Find evidence"}
        </button>
      </div>

      {results.length > 0 && !running && (
        <>
          <ul className="mt-6 space-y-3">
            {results.map((r) => (
              <SkillRow key={r.skill} result={r} />
            ))}
          </ul>
          <p className="mt-4 text-xs text-zinc-500">
            Yellow means we only found setup files or a package list, not code that uses the skill. Red means no evidence in your public repos, not that the claim is false. Grey means the skill was not searched. A person reviews every result.
          </p>
        </>
      )}
    </section>
  );
}

function SkillRow({ result }: { result: Result }) {
  const view = viewFor(result);
  return (
    <li className="rounded border border-zinc-200 p-3 dark:border-zinc-800">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center gap-2">
          <span aria-hidden>{view.icon}</span>
          <span className="font-medium">{result.skill}</span>
          <span className={`text-sm ${view.className}`}>{view.label}</span>
          {result.evidence.length > 0 && (
            <span className="text-xs text-zinc-500">
              {result.evidence.length} {result.evidence.length === 1 ? "place" : "places"}
            </span>
          )}
        </summary>
        {result.evidence.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">
            {!result.checked
              ? result.reason === "not_in_code"
                ? "This skill is not visible in code. The viva will cover it."
                : "We could not search for this skill this time. Run the scan again later."
              : "Nothing matched in the files we read."}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {result.evidence.map((e) => (
              <li key={`${e.repo}/${e.path}`}>
                <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">
                  {e.repo}/{e.path} (lines {e.lineStart}–{e.lineEnd})
                </a>
                <pre className="mt-1 overflow-x-auto rounded border border-zinc-200 bg-zinc-50 p-2 text-xs leading-relaxed text-zinc-800">
                  <code>{e.snippet}</code>
                </pre>
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}
