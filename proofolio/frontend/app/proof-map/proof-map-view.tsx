"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { apiFetch, readApiError } from "@/lib/api";
import {
  GROUP_VIEW,
  GROUPS,
  REASON_TEXT,
  groupOf,
  labelFor,
  proofMapSchema,
  type Group,
  type ProofMap,
  type ProofSkill,
} from "./proof-map-data";

const POLL_MS = 3000;

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "no_claims" }
  | { kind: "ready"; map: ProofMap };

const BUTTON =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-[#496344] px-6 text-[15px] font-medium text-white shadow-sm transition-colors hover:bg-[#3B5237] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496344] disabled:cursor-default disabled:opacity-60";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496344]";

// Same yellow for both yellow groups; weak evidence is striped so the two read apart without colour.
function swatchStyle(g: Group): CSSProperties {
  const v = GROUP_VIEW[g];
  if (v.striped) return { backgroundImage: `repeating-linear-gradient(135deg, ${v.bar} 0 3px, ${v.tint} 3px 6px)` };
  return { backgroundColor: v.bar };
}

export function ProofMapView() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Group | "all">("all");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/proof-map");
      if (res.status === 404) return setState({ kind: "no_claims" });
      if (!res.ok) return setState({ kind: "error", message: await readApiError(res) });
      const parsed = proofMapSchema.safeParse(await res.json());
      setState(parsed.success ? { kind: "ready", map: parsed.data } : { kind: "error", message: "Unexpected response from the server." });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "Could not load the proof map." });
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const running = state.kind === "ready" && state.map.scan?.status === "running";
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [running, load]);

  async function findEvidence() {
    setStartError(null);
    setStarting(true);
    try {
      const res = await apiFetch("/evidence", { method: "POST" });
      if (res.status !== 202) return setStartError(await readApiError(res));
      await load();
    } catch (e) {
      setStartError(e instanceof Error ? e.message : "Could not start the scan.");
    } finally {
      setStarting(false);
    }
  }

  if (state.kind === "loading") return <Skeleton />;

  if (state.kind === "error") {
    return (
      <div role="alert" className="mt-8 rounded-[14px] border border-[#f0d5d3] bg-[#f8ebea] p-5">
        <p className="font-medium text-[#9b3a35]">Could not load your proof map.</p>
        <p className="mt-1 text-sm text-[#9b3a35]">{state.message}</p>
        <button
          type="button"
          onClick={() => {
            setState({ kind: "loading" });
            void load();
          }}
          className={`${BUTTON} mt-4`}
        >
          Try again
        </button>
      </div>
    );
  }

  if (state.kind === "no_claims" || state.map.skills.length === 0) {
    return (
      <Empty title="No skills to map yet">
        Upload your resume and find your skills first. Each skill you claim gets a row here.
        <Link href="/resume" className={`${BUTTON} mt-4 self-start`}>
          Go to resume
        </Link>
      </Empty>
    );
  }

  const { map } = state;
  const scanButton = (label: string) => (
    <button type="button" onClick={findEvidence} disabled={starting || running} className={BUTTON}>
      {running ? "Reading your repositories..." : starting ? "Starting..." : label}
    </button>
  );
  const counts = map.counts;
  const shown = filter === "all" ? map.skills : map.skills.filter((s) => groupOf(s) === filter);

  return (
    <div className="mt-8">
      <Summary map={map} />

      <div className="mt-6 space-y-3" aria-live="polite">
        {startError && (
          <p role="alert" className="text-sm text-[#9b3a35]">
            {startError}
          </p>
        )}
        {!map.scan && (
          <Notice tone="info">
            <p>We have not looked at your code yet, so every skill is &ldquo;Not checked&rdquo;.</p>
            <div className="mt-3">{scanButton("Find evidence")}</div>
          </Notice>
        )}
        {running && (
          <Notice tone="info">
            <p>Reading your repositories. This page updates by itself when the scan is done.</p>
          </Notice>
        )}
        {map.stale && (
          <Notice tone="warn">
            <p>Your skills changed after the last scan, so some rows may be out of date.</p>
            <div className="mt-3">{scanButton("Find evidence again")}</div>
          </Notice>
        )}
        {map.scan?.status === "partial" && (
          <Notice tone="warn">
            <p>The last scan stopped early to stay within GitHub limits. Rows below come from the part that was read.</p>
          </Notice>
        )}
        {map.scan?.status === "failed" && (
          <Notice tone="error">
            <p>{map.scan.error ?? "The last scan failed."}</p>
            <div className="mt-3">{scanButton("Find evidence again")}</div>
          </Notice>
        )}
      </div>

      <div role="group" aria-label="Filter skills" className="mt-6 flex flex-wrap gap-2">
        <Chip pressed={filter === "all"} onClick={() => setFilter("all")} label="All" count={counts.total} />
        {GROUPS.filter((g) => counts[g] > 0).map((g) => (
          <Chip key={g} group={g} pressed={filter === g} onClick={() => setFilter(g)} label={GROUP_VIEW[g].label} count={counts[g]} />
        ))}
      </div>

      <ul className="mt-4 space-y-3">
        {shown.map((s) => (
          <SkillRow key={s.name} skill={s} />
        ))}
      </ul>

      <p className="mt-6 text-sm text-[#747b73]">
        Red means we found nothing in your public repositories, not that the claim is false. A person reviews every result
        before any decision.
      </p>
    </div>
  );
}

function Summary({ map }: { map: ProofMap }) {
  const { counts } = map;
  return (
    <section aria-labelledby="summary-title" className="rounded-[14px] border border-[#e6ebe3] bg-[#f6f8f5] p-5">
      <h2 id="summary-title" className="text-base font-semibold">
        {counts.total} {counts.total === 1 ? "skill" : "skills"} on your resume
      </h2>
      <div aria-hidden className="mt-4 flex h-3 overflow-hidden rounded-full bg-[#e6ebe3]">
        {GROUPS.map((g) =>
          counts[g] > 0 ? <span key={g} style={{ ...swatchStyle(g), width: `${(counts[g] / counts.total) * 100}%` }} /> : null,
        )}
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {GROUPS.map((g) => (
          <div key={g} className="flex items-center gap-2" data-testid={`count-${g}`}>
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-[3px]" style={swatchStyle(g)} />
            <dt className="text-[#242824]">{GROUP_VIEW[g].label}</dt>
            <dd className="ml-auto font-semibold tabular-nums sm:ml-0">{counts[g]}</dd>
          </div>
        ))}
      </dl>
      {counts.green === 0 && (
        <p className="mt-4 text-sm text-[#747b73]">
          Nothing is proven yet. A skill turns green after code evidence is found and you explain it in the viva.
        </p>
      )}
    </section>
  );
}

function Chip({ pressed, onClick, label, count, group }: { pressed: boolean; onClick: () => void; label: string; count: number; group?: Group }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm transition-colors ${FOCUS} ${
        pressed ? "border-[#496344] bg-[#eaf0e6] font-medium text-[#242824]" : "border-[#e6ebe3] bg-white text-[#4b524a] hover:border-[#d4ddd0]"
      }`}
    >
      {group && <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={swatchStyle(group)} />}
      {label}
      <span className="tabular-nums text-[#747b73]">{count}</span>
    </button>
  );
}

function SkillRow({ skill }: { skill: ProofSkill }) {
  const g = groupOf(skill);
  const v = GROUP_VIEW[g];
  const n = skill.evidence.length;
  return (
    <li
      data-testid="proof-row"
      data-group={g}
      className="min-w-0 rounded-[10px] border border-[#e6ebe3] bg-white p-4"
      style={{ borderLeft: `4px ${v.dashed ? "dashed" : "solid"} ${v.bar}` }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="font-semibold break-words">{skill.name}</h3>
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-medium"
          style={{ color: v.fg, backgroundColor: v.tint }}
        >
          <span aria-hidden className="h-2 w-2 rounded-[2px]" style={swatchStyle(g)} />
          {labelFor(skill)}
        </span>
        <span className="text-xs text-[#747b73] capitalize">{skill.category}</span>
      </div>
      <p className="mt-2 text-sm text-[#242824]">{REASON_TEXT[skill.reasonCode]}</p>
      <p className="mt-1 text-sm text-[#747b73] break-words">
        On your resume: <q>{skill.quote}</q>
      </p>
      {n > 0 && (
        <details className="group mt-3">
          <summary className={`inline-flex min-h-11 cursor-pointer items-center rounded-md text-sm font-medium text-[#496344] underline underline-offset-2 ${FOCUS}`}>
            {n} {n === 1 ? "place" : "places"} in your code
          </summary>
          <ul className="mt-2 space-y-3">
            {skill.evidence.map((e) => (
              <li key={`${e.repo}/${e.path}`} className="min-w-0">
                <a
                  href={e.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-block min-h-11 py-2 text-sm break-all text-[#242824] underline underline-offset-2 ${FOCUS}`}
                >
                  {e.repo}/{e.path}, lines {e.lineStart}–{e.lineEnd}
                  <span className="sr-only"> (opens GitHub in a new tab)</span>
                </a>
                <pre className="overflow-x-auto rounded-[6px] border border-zinc-200 bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-800">
                  <code>{e.snippet}</code>
                </pre>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function Notice({ tone, children }: { tone: "info" | "warn" | "error"; children: ReactNode }) {
  const style = {
    info: "border-[#d8e1ea] bg-[#eef2f6] text-[#45596d]",
    warn: "border-[#efdfba] bg-[#faf2e1] text-[#7d5a12]",
    error: "border-[#f0d5d3] bg-[#f8ebea] text-[#9b3a35]",
  }[tone];
  return <div className={`rounded-[10px] border p-4 text-sm ${style}`}>{children}</div>;
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-8 flex flex-col rounded-[14px] border border-dashed border-[#d4ddd0] p-6 text-sm text-[#4b524a]">
      <h2 className="mb-1 text-base font-semibold text-[#242824]">{title}</h2>
      {children}
    </div>
  );
}

function Skeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading your proof map" className="mt-8 space-y-3">
      <div className="h-40 rounded-[14px] bg-[#f1f3f0] motion-safe:animate-pulse" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 rounded-[10px] bg-[#f6f8f5] motion-safe:animate-pulse" />
      ))}
    </div>
  );
}
