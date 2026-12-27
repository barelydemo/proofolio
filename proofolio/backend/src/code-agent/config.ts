import "dotenv/config";
import { z } from "zod";

const int = (def: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(def);

const schema = z.object({
  // Fine-grained PAT: "Public repositories (read-only)", no permissions. Raises the limit to 5,000 requests/hour.
  GITHUB_READ_TOKEN: z.string().min(1),
  CODE_AGENT_MAX_REPOS: int(10, 1, 30),
  CODE_AGENT_MAX_FILES: int(150, 10, 500),
  CODE_AGENT_MAX_FILE_BYTES: int(200_000, 10_000, 1_000_000),
  CODE_AGENT_MAX_REQUESTS: int(250, 20, 1000),
  CODE_AGENT_MIN_RATE_REMAINING: int(300, 0, 4000),
});

export type CodeAgentConfig = z.infer<typeof schema>;
let cached: CodeAgentConfig | undefined;

// Read lazily so the server starts without these until the Code Agent is used.
export function loadCodeAgentConfig(): CodeAgentConfig {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))];
    throw new Error(`Missing or invalid Code Agent env variables in backend/.env: ${names.join(", ")}`);
  }
  cached = parsed.data;
  return cached;
}
