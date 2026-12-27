import { z } from "zod";
import { AiError, AiUnavailableError, generateJson, type GenerateJsonRequest, type GenerateJsonResult } from "../ai/index.js";
import { SOURCE_EXT } from "./files.js";
import { normalizeSkillName, type SkillSignal } from "./signals.js";

// Small batches keep each answer short (no cut-off output) and one bad batch doesn't lose all skills.
export const BATCH_SIZE = 12;
const MAX_BATCHES = 4; // 48 names: more than the Claim Agent's 40-skill cap

// Short plain-text patterns only. No regex, nothing to execute.
const literal = (min: number) => z.string().trim().min(min).max(60);
const list = (max: number, min = 3) =>
  z
    .array(z.unknown())
    .default([])
    .transform((xs) =>
      xs
        .flatMap((x) => {
          const p = literal(min).safeParse(x);
          return p.success ? [p.data] : [];
        })
        .slice(0, max),
    );

const itemSchema = z.object({
  skill: z.string().trim().min(1),
  extensions: list(8, 1),
  dependencies: list(8, 1),
  code_patterns: list(8),
  files: list(5),
});
const outputSchema = z.object({ skills: z.array(z.unknown()).default([]) });

const SYSTEM = `You help find evidence of programming skills in source code.
For each skill name, give plain-text strings that appear in code using that skill.
Reply with only JSON: {"skills":[{"skill":string,"extensions":string[],"dependencies":string[],"code_patterns":string[],"files":string[]}]}
- skill: copy the name exactly as given.
- extensions: file extensions like ".py" where this skill appears.
- dependencies: package names as written in package.json / requirements.txt / go.mod.
- code_patterns: exact substrings (3-60 chars) such as import lines or API calls. Plain text, not regex.
- files: file names that prove the skill on their own (e.g. "Dockerfile", "vercel.json"). Often empty.
Databases, hosting, cloud services and tools usually leave a trace: a dependency (e.g. "mariadb"), a connection string, a docker image, or a config file (e.g. "netlify.toml"). Give those.
Return empty lists only for soft skills or pure concepts (e.g. "communication", "teamwork").`;

export type PatternsDeps = {
  generateJson: <T>(req: GenerateJsonRequest<T>) => Promise<GenerateJsonResult<T>>;
  log?: (line: string) => void;
};

/**
 * Keyed by normalized skill name:
 * - SkillSignal: patterns to search for
 * - null: AI says this skill is not visible in code
 * - missing: not checked (AI busy or answer unusable)
 */
export type PatternsResult = Record<string, SkillSignal | null>;

function toSignal(item: z.infer<typeof itemSchema>): SkillSignal | null {
  const extensions = [...new Set(item.extensions.map((e) => (e.startsWith(".") ? e : `.${e}`).toLowerCase()))].filter((e) =>
    SOURCE_EXT.includes(e),
  );
  const sig = { extensions, dependencies: item.dependencies, codePatterns: item.code_patterns, files: item.files };
  const useful = sig.dependencies.length + sig.codePatterns.length + sig.files.length > 0;
  return useful ? sig : null;
}

// One AI call per batch. Sends only skill names (no resume text, no personal data).
export async function generatePatterns(skills: string[], deps: PatternsDeps = { generateJson }): Promise<PatternsResult> {
  const log = deps.log ?? console.info;
  const names = [...new Set(skills.map((s) => s.trim().slice(0, 60)).filter(Boolean))].slice(0, BATCH_SIZE * MAX_BATCHES);
  const out: PatternsResult = {};

  for (let i = 0; i < names.length; i += BATCH_SIZE) {
    const batch = names.slice(i, i + BATCH_SIZE);
    const wanted = new Set(batch.map(normalizeSkillName));
    try {
      const { data } = await deps.generateJson({
        system: SYSTEM,
        prompt: JSON.stringify({ skills: batch }),
        schema: outputSchema,
        temperature: 0.1,
        maxTokens: 4096,
      });
      for (const raw of data.skills) {
        const item = itemSchema.safeParse(raw);
        if (!item.success) continue;
        const key = normalizeSkillName(item.data.skill);
        if (wanted.has(key) && !(key in out)) out[key] = toSignal(item.data);
      }
    } catch (err) {
      // Keep going: other batches may still work. Skills in this batch stay "not checked".
      const why = err instanceof AiError ? err.kind : err instanceof AiUnavailableError ? "unavailable" : "error";
      log(`[code-agent] AI patterns batch failed why=${why} skills=${batch.length}`);
    }
  }

  const values = Object.values(out);
  log(
    `[code-agent] AI patterns asked=${names.length} usable=${values.filter(Boolean).length} not_in_code=${values.filter((v) => v === null).length} missing=${names.length - values.length}`,
  );
  return out;
}
