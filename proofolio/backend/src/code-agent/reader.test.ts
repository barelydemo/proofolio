import { describe, expect, it } from "vitest";
import { createGithubReader, StopScan } from "./reader.js";

function fakeFetch(routes: Record<string, { status?: number; body: unknown; remaining?: number }>) {
  const calls: { url: string; method: string | undefined }[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method });
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = key ? routes[key]! : { status: 404, body: {} };
    return new Response(JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { "x-ratelimit-remaining": String(r.remaining ?? 4000) },
    });
  };
  return { fetchFn, calls };
}

const base = { token: "t", maxRequests: 100, minRateRemaining: 300 };

describe("createGithubReader", () => {
  it("uses only GET requests and decodes files", async () => {
    const { fetchFn, calls } = fakeFetch({
      "/users/me/repos": { body: [{ name: "a", fork: false, default_branch: "main" }] },
      "/branches/main": { body: { commit: { sha: "c1", commit: { tree: { sha: "t1" } } } } },
      "/git/trees/t1": { body: { tree: [{ path: "src/a.ts", type: "blob", size: 5 }, { path: "src", type: "tree" }] } },
      "/contents/src/a.ts": { body: { encoding: "base64", content: Buffer.from("hello").toString("base64") } },
    });
    const r = createGithubReader({ ...base, fetchFn });
    expect(await r.listRepos("me")).toEqual([{ name: "a", fork: false, defaultBranch: "main" }]);
    const tree = await r.getTree("me", "a", "main");
    expect(tree).toEqual({ commitSha: "c1", truncated: false, files: [{ path: "src/a.ts", size: 5 }] });
    expect(await r.getFile("me", "a", "c1", "src/a.ts")).toBe("hello");
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(calls.at(-1)!.url).toContain("ref=c1");
  });

  it("stops when the request budget is used up", async () => {
    const { fetchFn } = fakeFetch({ "/users/me/repos": { body: [] } });
    const r = createGithubReader({ ...base, maxRequests: 1, fetchFn });
    await r.listRepos("me");
    await expect(r.listRepos("me")).rejects.toBeInstanceOf(StopScan);
  });

  it("stops when the GitHub rate limit gets low or is hit", async () => {
    const low = createGithubReader({ ...base, fetchFn: fakeFetch({ "/users/me/repos": { body: [], remaining: 100 } }).fetchFn });
    await expect(low.listRepos("me")).rejects.toMatchObject({ reason: "rate_limit" });
    const hit = createGithubReader({ ...base, fetchFn: fakeFetch({ "/users/me/repos": { status: 429, body: {} } }).fetchFn });
    await expect(hit.listRepos("me")).rejects.toMatchObject({ reason: "rate_limit" });
  });
});
