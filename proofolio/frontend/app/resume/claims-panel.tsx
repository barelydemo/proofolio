"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { PanelCard } from "@/components/app/panel-card";
import { BUTTON, CARD, ERROR_TEXT, FOCUS, Icon } from "@/components/app/ui";
import { apiFetch, readApiError } from "@/lib/api";

// The card shows a few skills; the block below shows all of them.
const CARD_SKILLS = 5;

const CATEGORY_LABEL: Record<string, string> = {
  language: "Languages",
  framework: "Frameworks",
  library: "Libraries",
  database: "Databases",
  tool: "Tools",
  cloud: "Cloud",
  concept: "Concepts",
  other: "Other",
};

// Backend sends snake_case; convert to camelCase at the boundary.
const claimsSchema = z
  .object({
    skills: z.array(z.object({ name: z.string(), category: z.string(), quote: z.string() })),
    features: z.array(
      z.object({ title: z.string(), description: z.string(), skills: z.array(z.string()), quote: z.string() }),
    ),
    truncated: z.boolean(),
    stale: z.boolean(),
    updated_at: z.string(),
  })
  .transform((c) => ({
    skills: c.skills,
    features: c.features,
    truncated: c.truncated,
    stale: c.stale,
    updatedAt: c.updated_at,
  }));

type Claims = z.infer<typeof claimsSchema>;

const busySchema = z.object({ retry_after_seconds: z.number() });

// `version` changes after each resume upload, so saved claims are reloaded (and marked stale).
export function ClaimsPanel({ version }: { version: number }) {
  const [claims, setClaims] = useState<Claims | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/claims");
        if (cancelled) return;
        if (res.ok) {
          const parsed = claimsSchema.safeParse(await res.json());
          setClaims(parsed.success ? parsed.data : null);
        } else if (res.status === 404) {
          setClaims(null);
        } else {
          setError(await readApiError(res));
        }
      } catch {
        // Loading saved claims is optional; the button still works.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [version]);

  async function findSkills() {
    setError(null);
    setRunning(true);
    try {
      const res = await apiFetch("/claims", { method: "POST" });
      if (res.status === 503) {
        const body = busySchema.safeParse(await res.clone().json().catch(() => null));
        const secs = body.success ? body.data.retry_after_seconds : Number(res.headers.get("Retry-After"));
        return setError(`AI is busy. Try again in ${Number.isFinite(secs) && secs > 0 ? secs : 60} seconds.`);
      }
      if (!res.ok) return setError(await readApiError(res));
      const parsed = claimsSchema.safeParse(await res.json());
      if (!parsed.success) return setError("Unexpected response from the server.");
      setClaims(parsed.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not find skills. Try again.");
    } finally {
      setRunning(false);
    }
  }

  const byCategory = new Map<string, Claims["skills"]>();
  for (const s of claims?.skills ?? []) {
    byCategory.set(s.category, [...(byCategory.get(s.category) ?? []), s]);
  }

  const skills = claims?.skills ?? [];
  const features = claims?.features ?? [];

  return (
    <>
      <PanelCard
        tinted
        icon={<Icon name="code" className="size-7" />}
        title="Your skills"
        text="AI reads your resume (without your personal details) and lists the skills and projects you mention."
      >
        {skills.length > 0 && (
          <ul className="flex flex-wrap gap-2 rounded-xl bg-white/80 p-3">
            {skills.slice(0, CARD_SKILLS).map((s) => (
              <li key={s.name} className="rounded-full bg-[#E6EDDC] px-4 py-1 text-[15px] font-medium">
                {s.name}
              </li>
            ))}
            {skills.length > CARD_SKILLS && (
              <li className="rounded-full border border-[#CDD3C4] px-4 py-1 text-[15px]">+{skills.length - CARD_SKILLS} more</li>
            )}
          </ul>
        )}
        {claims && skills.length === 0 && <p className="text-[15px] text-[#5F665E]">No skills found in your resume.</p>}
        {claims?.stale && (
          <p className="rounded-xl bg-[#FAF2E1] px-4 py-2 text-sm text-[#7D5A12]">
            Your resume changed. Click &quot;Find my skills&quot; again.
          </p>
        )}
        {error && (
          <p role="alert" className={ERROR_TEXT}>
            {error}
          </p>
        )}
        <button type="button" onClick={findSkills} disabled={running} className={BUTTON}>
          {running ? "Reading your resume..." : "Find my skills"}
        </button>
      </PanelCard>

      {claims && skills.length + features.length > 0 && (
        <section aria-live="polite" className={`${CARD} p-6 lg:order-1 lg:col-span-3`}>
          <h2 className="font-serif text-2xl">What your resume says</h2>
          <p className="mt-1 text-[15px] text-[#555C54]">Click a skill to see the line it came from.</p>
          {claims.truncated && (
            <p className="mt-3 rounded-xl bg-[#F4F6EF] px-4 py-2 text-sm">
              Your resume is long; only the first part was read. Skills near the end may be missing.
            </p>
          )}

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {[...byCategory].map(([category, list]) => (
              <div key={category}>
                <h3 className="text-sm font-semibold">{CATEGORY_LABEL[category] ?? category}</h3>
                <ul className="mt-2 flex flex-wrap items-start gap-2">
                  {list.map((s) => (
                    <li key={s.name}>
                      <details className="rounded-2xl border border-[#D5D8CB] bg-white px-4 py-1.5 text-[15px]">
                        <summary className={`cursor-pointer rounded-sm ${FOCUS}`}>{s.name}</summary>
                        <p className="mt-1 max-w-xs text-sm text-[#555C54]">&ldquo;{s.quote}&rdquo;</p>
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {features.length > 0 && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold">Things you built</h3>
              <ul className="mt-2 grid gap-3 md:grid-cols-2">
                {features.map((f) => (
                  <li key={f.title} className="rounded-2xl border border-[#E3E4DC] bg-white p-4">
                    <p className="font-medium">{f.title}</p>
                    <p className="mt-1 text-[15px] text-[#555C54]">{f.description}</p>
                    {f.skills.length > 0 && <p className="mt-2 text-sm text-[#5F665E]">Skills: {f.skills.join(", ")}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </>
  );
}
