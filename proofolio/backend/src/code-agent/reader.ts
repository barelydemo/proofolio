import { z } from "zod";
import { githubGet, type FetchFn } from "../github/client.js";

export type Repo = { name: string; fork: boolean; defaultBranch: string };
export type TreeFile = { path: string; size: number };
export type RepoTree = { commitSha: string; files: TreeFile[]; truncated: boolean };

// What the agent needs from GitHub. Read-only by design.
export type RepoReader = {
  listRepos(login: string): Promise<Repo[]>;
  getTree(owner: string, repo: string, branch: string): Promise<RepoTree>;
  /** Text content, or null if the file is binary/unreadable. */
  getFile(owner: string, repo: string, commitSha: string, path: string): Promise<string | null>;
};

export type StopReason = "budget" | "rate_limit";

// Thrown to stop the scan early; the agent saves what it found so far as "partial".
export class StopScan extends Error {
  constructor(readonly reason: StopReason) {
    super(`scan stopped: ${reason}`);
    this.name = "StopScan";
  }
}

const reposSchema = z.array(z.object({ name: z.string(), fork: z.boolean(), default_branch: z.string() }));
const branchSchema = z.object({ commit: z.object({ sha: z.string(), commit: z.object({ tree: z.object({ sha: z.string() }) }) }) });
const treeSchema = z.object({
  truncated: z.boolean().optional(),
  tree: z.array(z.object({ path: z.string(), type: z.string(), size: z.number().optional() })),
});
const fileSchema = z.object({ encoding: z.string(), content: z.string() });

const enc = (s: string) => encodeURIComponent(s);
const encPath = (p: string) => p.split("/").map(enc).join("/");

export function createGithubReader(opts: {
  token: string;
  maxRequests: number;
  minRateRemaining: number;
  fetchFn?: FetchFn;
}): RepoReader & { requestsUsed: () => number } {
  let used = 0;

  async function get(path: string): Promise<unknown | null> {
    if (used >= opts.maxRequests) throw new StopScan("budget");
    used++;
    const res = await githubGet(path, { token: opts.token, ...(opts.fetchFn ? { fetchFn: opts.fetchFn } : {}) });

    const remaining = Number(res.headers.get("x-ratelimit-remaining"));
    if (res.status === 429 || (res.status === 403 && remaining === 0)) throw new StopScan("rate_limit");
    if (Number.isFinite(remaining) && res.headers.has("x-ratelimit-remaining") && remaining < opts.minRateRemaining) {
      throw new StopScan("rate_limit");
    }
    if (res.status === 404 || res.status === 409) return null; // missing or empty repo
    if (!res.ok) throw new Error(`GitHub GET failed with ${res.status}`);
    return res.json();
  }

  return {
    requestsUsed: () => used,

    async listRepos(login) {
      const data = await get(`/users/${enc(login)}/repos?type=owner&sort=pushed&per_page=100`);
      const parsed = reposSchema.safeParse(data ?? []);
      return parsed.success ? parsed.data.map((r) => ({ name: r.name, fork: r.fork, defaultBranch: r.default_branch })) : [];
    },

    async getTree(owner, repo, branch) {
      const b = branchSchema.safeParse(await get(`/repos/${enc(owner)}/${enc(repo)}/branches/${enc(branch)}`));
      if (!b.success) return { commitSha: "", files: [], truncated: false };
      const t = treeSchema.safeParse(
        await get(`/repos/${enc(owner)}/${enc(repo)}/git/trees/${b.data.commit.commit.tree.sha}?recursive=1`),
      );
      if (!t.success) return { commitSha: b.data.commit.sha, files: [], truncated: false };
      return {
        commitSha: b.data.commit.sha,
        truncated: t.data.truncated ?? false,
        files: t.data.tree.filter((e) => e.type === "blob").map((e) => ({ path: e.path, size: e.size ?? 0 })),
      };
    },

    async getFile(owner, repo, commitSha, path) {
      const f = fileSchema.safeParse(
        await get(`/repos/${enc(owner)}/${enc(repo)}/contents/${encPath(path)}?ref=${enc(commitSha)}`),
      );
      if (!f.success || f.data.encoding !== "base64") return null;
      const text = Buffer.from(f.data.content, "base64").toString("utf8");
      return text.includes("\u0000") ? null : text; // binary
    },
  };
}
