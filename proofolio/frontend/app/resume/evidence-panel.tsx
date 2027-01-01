"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { PanelCard } from "@/components/app/panel-card";
import { BUTTON, CARD, ERROR_TEXT, Icon, TEXT_LINK } from "@/components/app/ui";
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
  strong: { icon: "🟢", label: "Found in code", className: "text-green-700" },
  weak: { icon: "🟡", label: "Only in setup or dependencies", className: "text-[#7D5A12]" },
  none: { icon: "🔴", label: "No evidence found", className: "text-red-700" },
};

// Grey, not red: these skills were not searched, so "no evidence" would be wrong.
const UNCHECKED_VIEW = {
  not_checked: { icon: "⚪", label: "Could not check this skill", className: "text-[#5F665E]" },
  not_in_code: { icon: "⚪", label: "Not something code can show", className: "text-[#5F665E]" },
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
    <>
      <PanelCard
        icon={<Icon name="layers" className="size-7" />}
        title="Evidence in your code"
        text="We read your own public repositories (not forks) and look for code that uses each skill. Your code is only read, never run. Anything that looks like a password or key is hidden."
      >
        {error && (
          <p role="alert" className={ERROR_TEXT}>
            {error}
          </p>
        )}
        {scan?.stale && <p className="text-sm text-[#7D5A12]">Your skills changed since this scan. Find evidence again.</p>}
        {scan?.status === "partial" && (
          <p className="text-sm text-[#7D5A12]">
            The scan stopped early to stay within GitHub limits. Results below are from the part that was read.
          </p>
        )}
        {scan?.status === "failed" && <p className={ERROR_TEXT}>{scan.error ?? "The scan failed. Try again."}</p>}

        <button type="button" onClick={start} disabled={starting || running} className={BUTTON}>
          {running ? "Reading your repositories..." : starting ? "Starting..." : scan ? "Find evidence again" : "Find evidence"}
        </button>
      </PanelCard>

      {results.length > 0 && !running && (
        <section className={`${CARD} min-w-0 p-6 lg:order-2 lg:col-span-3`}>
          <h2 className="font-serif text-2xl">What we found</h2>
          <ul className="mt-4 space-y-3">
            {results.map((r) => (
              <SkillRow key={r.skill} result={r} />
            ))}
          </ul>
          <p className="mt-4 text-sm text-[#5F665E]">
            Yellow means we only found setup files or a package list, not code that uses the skill. Red means no evidence in your public repos, not that the claim is false. Grey means the skill was not searched. A person reviews every result.
          </p>
        </section>
      )}
    </>
  );
}

function SkillRow({ result }: { result: Result }) {
  const view = viewFor(result);
  return (
    <li className="rounded-2xl border border-[#E3E4DC] bg-white p-4">
      <details>
        <summary className="flex min-h-8 cursor-pointer flex-wrap items-center gap-2">
          <span aria-hidden>{view.icon}</span>
          <span className="font-medium">{result.skill}</span>
          <span className={`text-sm ${view.className}`}>{view.label}</span>
          {result.evidence.length > 0 && (
            <span className="text-xs text-[#5F665E]">
              {result.evidence.length} {result.evidence.length === 1 ? "place" : "places"}
            </span>
          )}
        </summary>
        {result.evidence.length === 0 ? (
          <p className="mt-2 text-sm text-[#5F665E]">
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
                <a href={e.url} target="_blank" rel="noopener noreferrer" className={`${TEXT_LINK} text-sm wrap-anywhere`}>
                  {e.repo}/{e.path} (lines {e.lineStart}–{e.lineEnd})
                </a>
                <pre className="mt-1 overflow-x-auto rounded border border-[#E3E4DC] bg-[#F7F7F2] p-2 text-xs leading-relaxed text-zinc-800">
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
