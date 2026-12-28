import { baseName, extOf, isConfigFile, MANIFESTS, shouldSkipPath, SOURCE_EXT } from "./files.js";
import { findDependency, findFirstMatch, snippetFromTop, type LineMatch } from "./matcher.js";
import { StopScan, type RepoReader, type StopReason, type TreeFile } from "./reader.js";
import type { PatternsResult } from "./patterns-ai.js";
import { builtInSignal, nameOnlySignal, normalizeSkillName, type SkillSignal } from "./signals.js";

const MAX_EVIDENCE_PER_SKILL = 3;

// How good a piece of evidence is (lower is better). Kept inside the scan, not saved.
/**
 * How strong one piece of evidence is. Saved with each evidence item so the proof map can explain
 * a yellow result. use / source = green; setup, import, ui_check, dependency = yellow.
 */
export type Strength = "use" | "source" | "setup" | "import" | "ui_check" | "dependency";
// Lower rank = better evidence. 0 real use, 1 app source file, 2 setup / import / UI check, 3 dependency.
type Rank = 0 | 1 | 2 | 3;
const RANK: Record<Strength, Rank> = { use: 0, source: 1, setup: 2, import: 2, ui_check: 2, dependency: 3 };
const GREEN_MAX: Rank = 1;

export type EvidenceKind = "code" | "file" | "dependency";
export type Evidence = {
  repo: string;
  path: string;
  line_start: number;
  line_end: number;
  snippet: string; // secrets already masked
  url: string; // pinned to the commit SHA
  kind: EvidenceKind;
  strength: Strength;
};
/** Why a skill has no search result: not_checked = AI busy/unusable answer, not_in_code = not something code can show. */
export type UncheckedReason = "not_checked" | "not_in_code";
export type SkillResult = {
  skill: string;
  status: "strong" | "weak" | "none";
  evidence: Evidence[];
  checked: boolean;
  reason: UncheckedReason | null;
};

export type CodeAgentResult = {
  results: SkillResult[];
  repos: { name: string; commit_sha: string; files_read: number; tree_truncated: boolean }[];
  forks_skipped: number;
  partial: boolean;
  stop_reason: StopReason | "ai_unavailable" | null;
};

export type CodeAgentDeps = {
  reader: RepoReader;
  /** Called once with skills missing from the built-in list. Gets skill names only. */
  generatePatterns: (skills: string[]) => Promise<PatternsResult>;
  limits: { maxRepos: number; maxFiles: number; maxFileBytes: number };
  log?: (line: string) => void;
};

const blobUrl = (login: string, repo: string, sha: string, path: string, a: number, b: number) =>
  `https://github.com/${encodeURIComponent(login)}/${encodeURIComponent(repo)}/blob/${sha}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}#L${a}-L${b}`;

// "dir/" = path part, "*.ext" = name ends with, else name starts with.
const matchesFile = (path: string, files: string[] = []) =>
  files.some((f) =>
    f.endsWith("/") ? path.includes(`/${f}`) || path.startsWith(f) : f.startsWith("*") ? baseName(path).endsWith(f.slice(1)) : baseName(path).startsWith(f),
  );

// Finds evidence for each skill in the candidate's own public repos.
// Files are read as text and searched with plain-text patterns. No code is ever run.
export async function runCodeAgent(input: { login: string; skills: string[] }, deps: CodeAgentDeps): Promise<CodeAgentResult> {
  const { reader, limits, log = console.info } = deps;
  const skills = [...new Map(input.skills.map((s) => [normalizeSkillName(s), s])).values()];

  // 1. Signals: built-in list (with aliases) first, AI (names only, in batches) for the rest.
  // undefined = not checked, null = not visible in code.
  const signals = new Map<string, SkillSignal | null | undefined>();
  const unknown: string[] = [];
  for (const s of skills) {
    const sig = builtInSignal(s);
    signals.set(s, sig);
    if (!sig) unknown.push(s);
  }
  let stopReason: CodeAgentResult["stop_reason"] = null;
  // AI said "not visible in code": still look for a package or config file with the skill's name.
  const backup = new Map<string, SkillSignal>();
  const searchSignal = (s: string) => signals.get(s) ?? backup.get(s);
  if (unknown.length > 0) {
    try {
      const ai = await deps.generatePatterns(unknown);
      for (const s of unknown) {
        const key = normalizeSkillName(s);
        signals.set(s, key in ai ? ai[key] : undefined);
        const b = ai[key] === null ? nameOnlySignal(s) : null;
        if (b) backup.set(s, b);
      }
    } catch {
      log("[code-agent] AI patterns unavailable; unknown skills not checked");
      stopReason = "ai_unavailable";
    }
  }

  type Ranked = { e: Evidence; rank: Rank };
  const evidence = new Map<string, Ranked[]>(skills.map((s) => [s, []]));
  // Keeps the best MAX_EVIDENCE_PER_SKILL items: better evidence replaces worse when full.
  const add = (skill: string, e: Evidence) => {
    const rank = RANK[e.strength];
    const list = evidence.get(skill)!;
    const same = list.findIndex((x) => x.e.repo === e.repo && x.e.path === e.path);
    if (same !== -1) {
      if (rank < list[same]!.rank) list[same] = { e, rank };
      return;
    }
    if (list.length < MAX_EVIDENCE_PER_SKILL) return void list.push({ e, rank });
    const worst = list.reduce((w, x, i) => (x.rank > list[w]!.rank ? i : w), 0);
    if (rank < list[worst]!.rank) list[worst] = { e, rank };
  };
  const hasGreen = (skill: string, repo?: string) =>
    (evidence.get(skill) ?? []).some((x) => x.rank <= GREEN_MAX && (repo === undefined || x.e.repo === repo));

  const repoInfo: CodeAgentResult["repos"] = [];
  let forksSkipped = 0;
  let filesRead = 0;

  try {
    // 2. The candidate's own repos, most recently pushed first. Forks are not their work.
    const all = await reader.listRepos(input.login);
    const own = all.filter((r) => !r.fork);
    forksSkipped = all.length - own.length;
    const repos = own.slice(0, limits.maxRepos);

    for (let ri = 0; ri < repos.length; ri++) {
      const repo = repos[ri]!;
      const tree = await reader.getTree(input.login, repo.name, repo.defaultBranch);
      const info = { name: repo.name, commit_sha: tree.commitSha, files_read: 0, tree_truncated: tree.truncated };
      repoInfo.push(info);
      if (!tree.commitSha) continue;

      // 3. Pick files: manifests, files that are evidence by name, then source files.
      const usable = tree.files.filter((f) => !shouldSkipPath(f.path) && f.size > 0 && f.size <= limits.maxFileBytes);
      const pending = skills.filter((s) => searchSignal(s) && !hasGreen(s));
      if (pending.length === 0) break;

      const wantedExt = new Set<string>();
      const wantedFiles: string[] = [];
      const hints: string[] = [];
      for (const s of pending) {
        const sig = searchSignal(s)!;
        (sig.extensions ?? SOURCE_EXT).forEach((e) => wantedExt.add(e));
        wantedFiles.push(...(sig.files ?? []));
        hints.push(...(sig.pathHints ?? []));
      }
      const hinted = (f: TreeFile) => hints.some((h) => f.path.toLowerCase().includes(h));
      const byDepth = (a: TreeFile, b: TreeFile) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path);
      const manifests = usable.filter((f) => MANIFESTS.has(baseName(f.path))).sort(byDepth);
      const named = usable.filter((f) => matchesFile(f.path, wantedFiles) && !manifests.includes(f)).sort(byDepth);
      // App source first (files in likely places like auth/ or guards first), tool config files last.
      const source = usable
        .filter((f) => wantedExt.has(extOf(f.path)) && !manifests.includes(f) && !named.includes(f))
        .sort(
          (a, b) =>
            Number(isConfigFile(a.path)) - Number(isConfigFile(b.path)) || Number(hinted(b)) - Number(hinted(a)) || byDepth(a, b),
        );

      const remainingRepos = repos.length - ri;
      const perRepo = Math.max(1, Math.ceil((limits.maxFiles - filesRead) / remainingRepos));
      const toRead = [...manifests.slice(0, 3), ...named.slice(0, 5), ...source].slice(0, perRepo);

      // 4. Read each file as text and look for every skill's patterns.
      for (const file of toRead) {
        if (filesRead >= limits.maxFiles) throw new StopScan("budget");
        const content = await reader.getFile(input.login, repo.name, tree.commitSha, file.path);
        filesRead++;
        info.files_read++;
        if (content === null) continue;

        const ext = extOf(file.path);
        const isManifest = MANIFESTS.has(baseName(file.path));
        const isConfig = isManifest || isConfigFile(file.path);
        const mk = (m: LineMatch, kind: EvidenceKind, strength: Strength): Evidence => ({
          repo: repo.name,
          path: file.path,
          line_start: m.lineStart,
          line_end: m.lineEnd,
          snippet: m.snippet,
          url: blobUrl(input.login, repo.name, tree.commitSha, file.path, m.lineStart, m.lineEnd),
          kind,
          strength,
        });

        for (const skill of skills) {
          const sig = searchSignal(skill);
          if (!sig) continue;
          const extOk = (sig.extensions ?? []).includes(ext);
          // In a config file only deployment-style skills count as real work.
          const setup: Strength = sig.setupIsWork ? "use" : "setup";

          if (matchesFile(file.path, sig.files)) {
            const m = findFirstMatch(content, sig.codePatterns ?? []) ?? snippetFromTop(content);
            add(skill, mk(m, "file", setup));
            continue;
          }
          if (extOk) {
            const used = sig.findUsage?.(content, file.path) ?? findFirstMatch(content, sig.codePatterns ?? []);
            if (used) {
              // weak = real use that is not enough for green (e.g. a role check only in UI code).
              add(skill, mk(used, "code", isConfig ? setup : used.weak ? (used.weakWhy ?? "import") : "use"));
              continue;
            }
            const setupMatch = findFirstMatch(content, sig.setupPatterns ?? []);
            if (setupMatch) {
              add(skill, mk(setupMatch, "code", "setup"));
              continue;
            }
            // A source file in the language is enough, one per repo. A config file or a dependency
            // line from the same repo must not block a real source file.
            if (sig.languageOnly && !hasGreen(skill, repo.name)) {
              add(skill, mk(snippetFromTop(content), "file", isConfig ? "setup" : "source"));
              continue;
            }
          }
          if (isManifest && sig.dependencies?.length) {
            const m = findDependency(file.path, content, sig.dependencies);
            if (m) add(skill, mk(m, "dependency", "dependency"));
          }
        }
      }
    }
  } catch (err) {
    if (!(err instanceof StopScan)) throw err;
    log(`[code-agent] stopped early: ${err.reason}`);
    stopReason = err.reason;
  }

  // 5. Status per skill: strong (real code or a source file), weak (only config, setup or a dependency), none.
  const results: SkillResult[] = skills.map((skill) => {
    const ranked = [...(evidence.get(skill) ?? [])].sort((a, b) => a.rank - b.rank);
    const list = ranked.map((x) => x.e);
    const status = ranked.some((x) => x.rank <= GREEN_MAX) ? "strong" : list.length > 0 ? "weak" : "none";
    const sig = signals.get(skill);
    // AI said "not in code" but the backup search found something: it was checked after all.
    const checked = sig !== undefined && (sig !== null || list.length > 0);
    const reason = checked ? null : sig === undefined ? "not_checked" : "not_in_code";
    return { skill, status, evidence: list, checked, reason };
  });

  return { results, repos: repoInfo, forks_skipped: forksSkipped, partial: stopReason !== null, stop_reason: stopReason };
}
