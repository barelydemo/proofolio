import { z } from "zod";
import { builtInSignal, normalizeSkillName } from "../code-agent/signals.js";

/**
 * Proof map: one row per claimed skill, with a rating and the reason for it.
 * green       strong code evidence AND explained in the viva
 * yellow      strong code evidence but viva pending / not explained, OR only weak evidence
 * red         checked the code, found nothing
 * grey        not something code can show (soft skills, concepts)
 * not_checked we could not check it (AI busy, or the skill is not in the latest scan)
 * Pure function: no database, no network.
 */
export type Rating = "green" | "yellow" | "red" | "grey" | "not_checked";
export type YellowKind = "strong" | "weak";
export type ReasonCode =
  | "explained"
  | "strong_viva_pending"
  | "strong_viva_not_explained"
  | "weak_setup"
  | "weak_import"
  | "weak_dependency"
  | "weak_ui_check"
  | "weak"
  | "no_evidence"
  | "not_in_code"
  | "not_checked"
  | "not_scanned";

export type VivaResult = { status: "explained" | "not_explained"; answered_at: string };
export type ScanStatus = "running" | "done" | "partial" | "failed";

export type ClaimsInput = { skills: { name: string; category: string; quote: string }[]; updated_at: string };
export type ScanInput = {
  status: ScanStatus;
  error: string | null;
  results: unknown[];
  claims_updated_at: string | null;
  started_at: string;
  finished_at: string | null;
};

const strengthSchema = z.enum(["use", "source", "setup", "import", "ui_check", "dependency"]);
const evidenceSchema = z.object({
  repo: z.string(),
  path: z.string(),
  line_start: z.number().int(),
  line_end: z.number().int(),
  snippet: z.string(),
  // Only GitHub https links reach the page.
  url: z.string().startsWith("https://github.com/"),
  kind: z.enum(["code", "file", "dependency"]),
  // Scans saved before the proof map have no strength.
  strength: strengthSchema.optional(),
});
const resultSchema = z.object({
  skill: z.string(),
  status: z.enum(["strong", "weak", "none"]),
  evidence: z.array(z.unknown()),
  reason: z.enum(["not_checked", "not_in_code"]).nullable(),
});

export type ProofEvidence = Omit<z.infer<typeof evidenceSchema>, "strength"> & { strength: z.infer<typeof strengthSchema> | null };
export type ProofSkill = {
  name: string;
  category: string;
  quote: string;
  rating: Rating;
  yellow_kind: YellowKind | null;
  reason_code: ReasonCode;
  evidence: ProofEvidence[];
  viva: VivaResult | null;
};
export type ProofMap = {
  skills: ProofSkill[];
  counts: Record<Rating, number> & { total: number; yellow_strong: number; yellow_weak: number };
  scan: { status: ScanStatus; error: string | null; started_at: string; finished_at: string | null } | null;
  stale: boolean;
};

const WEAK_REASON: Record<z.infer<typeof strengthSchema>, ReasonCode> = {
  use: "weak",
  source: "weak",
  setup: "weak_setup",
  import: "weak_import",
  dependency: "weak_dependency",
  ui_check: "weak_ui_check",
};

// Sort order on the page: best proof first, things code cannot show last.
const GROUP = (s: ProofSkill) =>
  s.rating === "green" ? 0 : s.yellow_kind === "strong" ? 1 : s.yellow_kind === "weak" ? 2 : s.rating === "red" ? 3 : s.rating === "not_checked" ? 4 : 5;

const sameTime = (a: string | null, b: string | null) => a !== null && b !== null && new Date(a).getTime() === new Date(b).getTime();

function rate(
  result: z.infer<typeof resultSchema> | undefined,
  evidence: ProofEvidence[],
  viva: VivaResult | null,
): Pick<ProofSkill, "rating" | "yellow_kind" | "reason_code"> {
  if (!result) return { rating: "not_checked", yellow_kind: null, reason_code: "not_scanned" };
  if (result.reason === "not_in_code") return { rating: "grey", yellow_kind: null, reason_code: "not_in_code" };
  if (result.reason === "not_checked") return { rating: "not_checked", yellow_kind: null, reason_code: "not_checked" };
  if (result.status === "strong") {
    if (viva?.status === "explained") return { rating: "green", yellow_kind: null, reason_code: "explained" };
    const reason_code = viva?.status === "not_explained" ? "strong_viva_not_explained" : "strong_viva_pending";
    return { rating: "yellow", yellow_kind: "strong", reason_code };
  }
  if (result.status === "weak" && evidence.length > 0) {
    // Evidence is saved best first, so the first item says why the skill is only weak.
    const best = evidence[0]!.strength;
    return { rating: "yellow", yellow_kind: "weak", reason_code: best ? WEAK_REASON[best] : "weak" };
  }
  return { rating: "red", yellow_kind: null, reason_code: "no_evidence" };
}

export function buildProofMap(input: {
  claims: ClaimsInput | null;
  scan: ScanInput | null;
  /** Viva results keyed by normalized skill name. null until Phase 4. */
  viva: Record<string, VivaResult> | null;
}): ProofMap {
  const { claims, scan, viva } = input;

  // Scan results by normalized name, plus by built-in signal so "React.js" finds "React".
  const byName = new Map<string, z.infer<typeof resultSchema>>();
  const bySignal = new Map<object, z.infer<typeof resultSchema>>();
  for (const raw of scan?.results ?? []) {
    const r = resultSchema.safeParse(raw);
    if (!r.success) continue;
    byName.set(normalizeSkillName(r.data.skill), r.data);
    const sig = builtInSignal(r.data.skill);
    if (sig && !bySignal.has(sig)) bySignal.set(sig, r.data);
  }

  const seen = new Set<string>();
  const skills: ProofSkill[] = [];
  for (const claim of claims?.skills ?? []) {
    const key = normalizeSkillName(claim.name);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    const sig = builtInSignal(claim.name);
    const result = byName.get(key) ?? (sig ? bySignal.get(sig) : undefined);
    const evidence: ProofEvidence[] = (result?.evidence ?? []).flatMap((e) => {
      const p = evidenceSchema.safeParse(e);
      return p.success ? [{ ...p.data, strength: p.data.strength ?? null }] : [];
    });
    const v = viva?.[key] ?? null;
    skills.push({
      name: claim.name.trim(),
      category: claim.category,
      quote: claim.quote,
      ...rate(result, evidence, v),
      evidence,
      viva: v,
    });
  }
  // Stable sort keeps the resume's order inside each group.
  skills.sort((a, b) => GROUP(a) - GROUP(b));

  const count = (f: (s: ProofSkill) => boolean) => skills.filter(f).length;
  const counts = {
    total: skills.length,
    green: count((s) => s.rating === "green"),
    yellow: count((s) => s.rating === "yellow"),
    yellow_strong: count((s) => s.yellow_kind === "strong"),
    yellow_weak: count((s) => s.yellow_kind === "weak"),
    red: count((s) => s.rating === "red"),
    grey: count((s) => s.rating === "grey"),
    not_checked: count((s) => s.rating === "not_checked"),
  };

  return {
    skills,
    counts,
    scan: scan ? { status: scan.status, error: scan.error, started_at: scan.started_at, finished_at: scan.finished_at } : null,
    stale: !!claims && !!scan && scan.status !== "running" && !sameTime(scan.claims_updated_at, claims.updated_at),
  };
}
