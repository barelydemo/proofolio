import { describe, expect, it } from "vitest";
import { buildProofMap, type ClaimsInput, type ScanInput } from "./build.js";

const T1 = "2026-12-01T10:00:00.000Z";
const T2 = "2026-12-02T10:00:00.000Z";

const ev = (strength?: string, path = "src/a.ts") => ({
  repo: "app",
  path,
  line_start: 1,
  line_end: 3,
  snippet: "x",
  url: `https://github.com/u/app/blob/sha/${path}#L1-L3`,
  kind: "code",
  ...(strength ? { strength } : {}),
});

const claims = (...names: string[]): ClaimsInput => ({
  skills: names.map((name) => ({ name, category: "framework", quote: `Built with ${name}` })),
  updated_at: T1,
});

const scan = (results: unknown[], extra: Partial<ScanInput> = {}): ScanInput => ({
  status: "done",
  error: null,
  results,
  claims_updated_at: T1,
  started_at: T1,
  finished_at: T1,
  ...extra,
});

const result = (skill: string, status: "strong" | "weak" | "none", evidence: unknown[] = [], reason: string | null = null) => ({
  skill,
  status,
  evidence,
  checked: reason === null,
  reason,
});

const one = (input: Parameters<typeof buildProofMap>[0]) => {
  const map = buildProofMap(input);
  expect(map.skills).toHaveLength(1);
  return map.skills[0]!;
};

describe("buildProofMap: ratings", () => {
  it("strong code evidence + no viva yet -> yellow, strong_viva_pending", () => {
    const s = one({ claims: claims("React"), scan: scan([result("React", "strong", [ev("use")])]), viva: null });
    expect(s).toMatchObject({ rating: "yellow", yellow_kind: "strong", reason_code: "strong_viva_pending" });
    expect(s.evidence).toHaveLength(1);
  });

  it("nothing is green while there is no viva", () => {
    const map = buildProofMap({
      claims: claims("React", "Python"),
      scan: scan([result("React", "strong", [ev("use")]), result("Python", "strong", [ev("source")])]),
      viva: null,
    });
    expect(map.counts.green).toBe(0);
    expect(map.skills.every((s) => s.rating !== "green")).toBe(true);
  });

  it.each([
    ["setup", "weak_setup"],
    ["import", "weak_import"],
    ["dependency", "weak_dependency"],
    ["ui_check", "weak_ui_check"],
  ])("weak evidence (%s) -> yellow, weak, %s", (strength, code) => {
    const s = one({ claims: claims("Redis"), scan: scan([result("Redis", "weak", [ev(strength)])]), viva: null });
    expect(s).toMatchObject({ rating: "yellow", yellow_kind: "weak", reason_code: code });
  });

  it("old scan without strength -> generic weak reason", () => {
    const s = one({ claims: claims("Redis"), scan: scan([result("Redis", "weak", [ev()])]), viva: null });
    expect(s).toMatchObject({ rating: "yellow", yellow_kind: "weak", reason_code: "weak" });
    expect(s.evidence[0]!.strength).toBeNull();
  });

  it("checked, nothing found -> red", () => {
    const s = one({ claims: claims("Kafka"), scan: scan([result("Kafka", "none")]), viva: null });
    expect(s).toMatchObject({ rating: "red", yellow_kind: null, reason_code: "no_evidence" });
  });

  it("not something code can show -> grey", () => {
    const s = one({ claims: claims("Leadership"), scan: scan([result("Leadership", "none", [], "not_in_code")]), viva: null });
    expect(s).toMatchObject({ rating: "grey", reason_code: "not_in_code" });
  });

  it("AI could not check it -> not_checked", () => {
    const s = one({ claims: claims("Zig"), scan: scan([result("Zig", "none", [], "not_checked")]), viva: null });
    expect(s).toMatchObject({ rating: "not_checked", reason_code: "not_checked" });
  });

  it("no scan at all -> every skill not_checked, not_scanned", () => {
    const map = buildProofMap({ claims: claims("React", "Go"), scan: null, viva: null });
    expect(map.skills.map((s) => [s.rating, s.reason_code])).toEqual([
      ["not_checked", "not_scanned"],
      ["not_checked", "not_scanned"],
    ]);
    expect(map.scan).toBeNull();
    expect(map.stale).toBe(false);
  });

  it("skill added after the scan -> not_checked, not_scanned, and stale", () => {
    const map = buildProofMap({
      claims: { ...claims("React", "Go"), updated_at: T2 },
      scan: scan([result("React", "strong", [ev("use")])]),
      viva: null,
    });
    expect(map.skills.find((s) => s.name === "Go")).toMatchObject({ rating: "not_checked", reason_code: "not_scanned" });
    expect(map.stale).toBe(true);
  });
});

describe("buildProofMap: viva (Phase 4)", () => {
  it("strong evidence + viva explained -> green", () => {
    const s = one({
      claims: claims("React"),
      scan: scan([result("React", "strong", [ev("use")])]),
      viva: { react: { status: "explained", answered_at: T2 } },
    });
    expect(s).toMatchObject({ rating: "green", yellow_kind: null, reason_code: "explained" });
    expect(s.viva).toEqual({ status: "explained", answered_at: T2 });
  });

  it("strong evidence + viva not explained -> yellow strong, strong_viva_not_explained", () => {
    const s = one({
      claims: claims("React"),
      scan: scan([result("React", "strong", [ev("use")])]),
      viva: { react: { status: "not_explained", answered_at: T2 } },
    });
    expect(s).toMatchObject({ rating: "yellow", yellow_kind: "strong", reason_code: "strong_viva_not_explained" });
  });

  it("viva explained cannot turn weak code evidence green", () => {
    const s = one({
      claims: claims("Redis"),
      scan: scan([result("Redis", "weak", [ev("dependency")])]),
      viva: { redis: { status: "explained", answered_at: T2 } },
    });
    expect(s).toMatchObject({ rating: "yellow", yellow_kind: "weak" });
  });

  it("viva explained cannot turn no evidence green", () => {
    const s = one({
      claims: claims("Kafka"),
      scan: scan([result("Kafka", "none")]),
      viva: { kafka: { status: "explained", answered_at: T2 } },
    });
    expect(s.rating).toBe("red");
  });
});

describe("buildProofMap: names, order and counts", () => {
  it("matches scan results ignoring case, spaces and brackets", () => {
    const s = one({ claims: claims("  JavaScript (ES6) "), scan: scan([result("javascript", "strong", [ev("source")])]), viva: null });
    expect(s.rating).toBe("yellow");
    expect(s.name).toBe("  JavaScript (ES6) ".trim());
  });

  it("matches aliases of the same built-in skill (React.js vs React)", () => {
    const s = one({ claims: claims("React.js"), scan: scan([result("React", "strong", [ev("use")])]), viva: null });
    expect(s.reason_code).toBe("strong_viva_pending");
  });

  it("merges duplicate claims into one row", () => {
    const map = buildProofMap({ claims: claims("React", "react"), scan: scan([result("React", "strong", [ev("use")])]), viva: null });
    expect(map.skills).toHaveLength(1);
  });

  it("sorts strong yellow before weak yellow, then red, not checked, grey; claim order inside a group", () => {
    const map = buildProofMap({
      claims: claims("Leadership", "Redis", "Kafka", "Zig", "React", "Python", "Docker"),
      scan: scan([
        result("Leadership", "none", [], "not_in_code"),
        result("Redis", "weak", [ev("dependency")]),
        result("Kafka", "none"),
        result("Zig", "none", [], "not_checked"),
        result("React", "strong", [ev("use")]),
        result("Python", "strong", [ev("source")]),
        result("Docker", "weak", [ev("setup")]),
      ]),
      viva: null,
    });
    expect(map.skills.map((s) => s.name)).toEqual(["React", "Python", "Redis", "Docker", "Kafka", "Zig", "Leadership"]);
    expect(map.counts).toEqual({ total: 7, green: 0, yellow: 4, yellow_strong: 2, yellow_weak: 2, red: 1, grey: 1, not_checked: 1 });
  });

  it("skips scan results with a broken shape instead of failing", () => {
    const map = buildProofMap({
      claims: claims("React", "Go"),
      scan: scan([{ skill: "React", status: "maybe" }, result("Go", "none")]),
      viva: null,
    });
    expect(map.skills.find((s) => s.name === "React")!.reason_code).toBe("not_scanned");
    expect(map.skills.find((s) => s.name === "Go")!.rating).toBe("red");
  });

  it("drops evidence links that are not GitHub https links", () => {
    const bad = { ...ev("use"), url: "javascript:alert(1)" };
    const s = one({ claims: claims("React"), scan: scan([result("React", "strong", [bad, ev("use", "src/b.ts")])]), viva: null });
    expect(s.evidence.map((e) => e.path)).toEqual(["src/b.ts"]);
  });
});

describe("buildProofMap: scan state and stale", () => {
  it("passes the scan status and times through", () => {
    const map = buildProofMap({ claims: claims("React"), scan: scan([], { status: "partial", error: "Stopped early" }), viva: null });
    expect(map.scan).toEqual({ status: "partial", error: "Stopped early", started_at: T1, finished_at: T1 });
  });

  it("stale when the claims changed after the scan", () => {
    expect(buildProofMap({ claims: { ...claims("React"), updated_at: T2 }, scan: scan([]), viva: null }).stale).toBe(true);
  });

  it("not stale when the times are the same instant in another format", () => {
    const map = buildProofMap({ claims: claims("React"), scan: scan([], { claims_updated_at: "2026-12-01T10:00:00+00:00" }), viva: null });
    expect(map.stale).toBe(false);
  });

  it("not stale while a scan is running", () => {
    const map = buildProofMap({ claims: { ...claims("React"), updated_at: T2 }, scan: scan([], { status: "running" }), viva: null });
    expect(map.stale).toBe(false);
  });

  it("no claims -> empty map", () => {
    const map = buildProofMap({ claims: null, scan: null, viva: null });
    expect(map.skills).toEqual([]);
    expect(map.counts.total).toBe(0);
  });
});
