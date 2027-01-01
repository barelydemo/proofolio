"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { apiFetch, readApiError } from "@/lib/api";

// Backend sends snake_case; converted to camelCase here. Only the fields these pages show.
const resumeSchema = z
  .object({ file_name: z.string(), updated_at: z.string() })
  .transform((r) => ({ fileName: r.file_name, at: r.updated_at }));
const skillsSchema = z
  .object({ skills: z.array(z.unknown()), updated_at: z.string() })
  .transform((c) => ({ count: c.skills.length, at: c.updated_at }));
const githubSchema = z
  .object({ github_login: z.string(), connected_at: z.string() })
  .transform((g) => ({ login: g.github_login, at: g.connected_at }));
const scanSchema = z
  .object({
    status: z.enum(["running", "done", "partial", "failed"]),
    results: z.array(z.unknown()),
    finished_at: z.string().nullable(),
  })
  .transform((s) => ({ status: s.status, count: s.results.length, at: s.finished_at }));

export type CandidateStatus = {
  resume: z.infer<typeof resumeSchema> | null;
  skills: z.infer<typeof skillsSchema> | null;
  github: z.infer<typeof githubSchema> | null;
  scan: z.infer<typeof scanSchema> | null;
};

export type StatusState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; status: CandidateStatus };

// 404 means "not done yet".
async function load<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
  const res = await apiFetch(path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(await readApiError(res));
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Unexpected response from the server.");
  return parsed.data;
}

/** What the candidate has done so far. */
export function useCandidateStatus(): StatusState {
  const [state, setState] = useState<StatusState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [resume, skills, github, scan] = await Promise.all([
          load("/resume", resumeSchema),
          load("/claims", skillsSchema),
          load("/github", githubSchema),
          load("/evidence", scanSchema),
        ]);
        if (!cancelled) setState({ kind: "ready", status: { resume, skills, github, scan } });
      } catch (e) {
        // fetch() rejects with a TypeError when the backend cannot be reached.
        const message = e instanceof Error && !(e instanceof TypeError) ? e.message : "Could not reach the server.";
        if (!cancelled) setState({ kind: "error", message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export const scanFinished = (scan: CandidateStatus["scan"]) => scan?.status === "done" || scan?.status === "partial";
