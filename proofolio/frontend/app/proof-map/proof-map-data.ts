import { z } from "zod";

// Shape of GET /proof-map. Backend sends snake_case; converted to camelCase here.
const ratingSchema = z.enum(["green", "yellow", "red", "grey", "not_checked"]);
const reasonSchema = z.enum([
  "explained",
  "strong_viva_pending",
  "strong_viva_not_explained",
  "weak_setup",
  "weak_import",
  "weak_dependency",
  "weak_ui_check",
  "weak",
  "no_evidence",
  "not_in_code",
  "not_checked",
  "not_scanned",
]);

const evidenceSchema = z
  .object({
    repo: z.string(),
    path: z.string(),
    line_start: z.number(),
    line_end: z.number(),
    snippet: z.string(),
    url: z.url({ protocol: /^https$/, hostname: /^github\.com$/ }),
    kind: z.enum(["code", "file", "dependency"]),
  })
  .transform((e) => ({ repo: e.repo, path: e.path, lineStart: e.line_start, lineEnd: e.line_end, snippet: e.snippet, url: e.url, kind: e.kind }));

const skillSchema = z
  .object({
    name: z.string(),
    category: z.string(),
    quote: z.string(),
    rating: ratingSchema,
    yellow_kind: z.enum(["strong", "weak"]).nullable(),
    reason_code: reasonSchema,
    evidence: z.array(evidenceSchema),
    viva: z.object({ status: z.enum(["explained", "not_explained"]), answered_at: z.string() }).nullable(),
  })
  .transform((s) => ({
    name: s.name,
    category: s.category,
    quote: s.quote,
    rating: s.rating,
    yellowKind: s.yellow_kind,
    reasonCode: s.reason_code,
    evidence: s.evidence,
  }));

export const proofMapSchema = z
  .object({
    skills: z.array(skillSchema),
    counts: z.object({
      total: z.number(),
      green: z.number(),
      yellow: z.number(),
      yellow_strong: z.number(),
      yellow_weak: z.number(),
      red: z.number(),
      grey: z.number(),
      not_checked: z.number(),
    }),
    scan: z
      .object({
        status: z.enum(["running", "done", "partial", "failed"]),
        error: z.string().nullable(),
        finished_at: z.string().nullable(),
      })
      .nullable(),
    stale: z.boolean(),
  })
  .transform((m) => ({
    skills: m.skills,
    counts: {
      total: m.counts.total,
      green: m.counts.green,
      yellowStrong: m.counts.yellow_strong,
      yellowWeak: m.counts.yellow_weak,
      red: m.counts.red,
      grey: m.counts.grey,
      notChecked: m.counts.not_checked,
    },
    scan: m.scan && { status: m.scan.status, error: m.scan.error, finishedAt: m.scan.finished_at },
    stale: m.stale,
  }));

export type ProofMap = z.infer<typeof proofMapSchema>;
export type ProofSkill = ProofMap["skills"][number];
export type ReasonCode = ProofSkill["reasonCode"];

/** One group per filter chip and summary line. Both yellow groups share the yellow colour. */
export type Group = "green" | "yellowStrong" | "yellowWeak" | "red" | "notChecked" | "grey";

export function groupOf(s: ProofSkill): Group {
  if (s.rating === "yellow") return s.yellowKind === "weak" ? "yellowWeak" : "yellowStrong";
  if (s.rating === "not_checked") return "notChecked";
  return s.rating;
}

export const GROUPS: Group[] = ["green", "yellowStrong", "yellowWeak", "red", "notChecked", "grey"];

// fg = text on tint (4.5:1 or better), bar = swatch and stripe colour.
export const GROUP_VIEW: Record<Group, { label: string; fg: string; tint: string; bar: string; striped?: boolean; dashed?: boolean }> = {
  green: { label: "Proven", fg: "#1d6642", tint: "#e8f3ec", bar: "#247a50" },
  yellowStrong: { label: "Code found, viva pending", fg: "#7d5a12", tint: "#faf2e1", bar: "#b98220" },
  yellowWeak: { label: "Weak evidence", fg: "#7d5a12", tint: "#faf2e1", bar: "#b98220", striped: true },
  red: { label: "No evidence found", fg: "#9b3a35", tint: "#f8ebea", bar: "#b94b45" },
  notChecked: { label: "Not checked", fg: "#45596d", tint: "#eef2f6", bar: "#607b96", dashed: true },
  grey: { label: "Code can't show this", fg: "#575e56", tint: "#f1f3f0", bar: "#b8beb6" },
};

/** The badge text for one row. Only the viva-not-explained case differs from its group label. */
export function labelFor(s: ProofSkill): string {
  if (s.reasonCode === "strong_viva_not_explained") return "Code found, not explained in viva";
  return GROUP_VIEW[groupOf(s)].label;
}

export const REASON_TEXT: Record<ReasonCode, string> = {
  explained: "Found in your code, and you explained it in the viva.",
  strong_viva_pending: "We found code that uses this skill. It turns green once you explain it in the viva.",
  strong_viva_not_explained: "We found code that uses this skill, but the viva answer did not explain it.",
  weak_setup: "Only found in setup or config files, not in code that uses it.",
  weak_import: "Only imported. We did not see it used in the code we read.",
  weak_dependency: "Only listed as a dependency. We did not see it used in the code we read.",
  weak_ui_check: "Role checks only change what the screen shows. Nothing on the server blocks access.",
  weak: "Only weak signs, such as setup files or a package list.",
  no_evidence: "Nothing in your public repositories matched this skill.",
  not_in_code: "Code cannot show this skill. The viva will cover it.",
  not_checked: "We could not search for this skill this time. Find evidence again later.",
  not_scanned: "This skill was not part of the last scan. Find evidence again.",
};
