"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BUTTON, CARD, Icon } from "@/components/app/ui";
import { apiFetch, readApiError } from "@/lib/api";
import {
  GROUP_VIEW,
  GROUPS,
  proofMapSchema,
  type Group,
  type ProofMap,
} from "./proof-map-data";
import { SkillBrowser } from "./skill-browser";
import { swatchStyle } from "./swatch";

const POLL_MS = 3000;

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "no_claims" }
  | { kind: "ready"; map: ProofMap };

export function ProofMapView() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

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

  return (
    <div className="mt-8">
      <Summary map={map} />

      <div className="mt-5 space-y-3" aria-live="polite">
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

      <SkillBrowser skills={map.skills} counts={map.counts} />

      <p className="mt-6 text-sm text-[#5F665E]">
        Red means we found nothing in your public repositories, not that the claim is false. A person reviews every result
        before any decision.
      </p>
    </div>
  );
}

// Groups that are always shown, even at 0. The others appear only when they have skills.
const ALWAYS_SHOWN: Group[] = ["green", "yellowStrong", "yellowWeak", "red"];

function Summary({ map }: { map: ProofMap }) {
  const { counts } = map;
  const groups = GROUPS.filter((g) => counts[g] > 0 || ALWAYS_SHOWN.includes(g));
  return (
    <section aria-label="Summary">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
        <StatCard label="Total skills" value={counts.total} icon={<Icon name="bars" className="size-7 text-[#496344]" />} />
        {groups.map((g) => (
          <StatCard
            key={g}
            testId={`count-${g}`}
            label={GROUP_VIEW[g].label}
            value={counts[g]}
            tint={GROUP_VIEW[g].tint}
            icon={<span className="size-5 rounded-full" style={swatchStyle(g)} />}
          />
        ))}
      </dl>
      {counts.green === 0 && (
        <p className="mt-4 text-[15px] text-[#5F665E]">
          Nothing is proven yet. A skill turns green after code evidence is found and you explain it in the viva.
        </p>
      )}
    </section>
  );
}

function StatCard({ label, value, icon, tint, testId }: { label: string; value: number; icon: ReactNode; tint?: string; testId?: string }) {
  return (
    <div data-testid={testId} className={`${CARD} flex items-center gap-4 px-4 py-3.5`} style={{ backgroundColor: tint }}>
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/80">
        {icon}
      </span>
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="text-[15px] leading-tight">{label}</dt>
        <dd className="font-serif text-2xl font-semibold tabular-nums">{value}</dd>
      </div>
    </div>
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
