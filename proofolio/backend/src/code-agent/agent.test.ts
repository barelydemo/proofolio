import { describe, expect, it, vi } from "vitest";
import { runCodeAgent, type CodeAgentDeps } from "./agent.js";
import { StopScan, type Repo, type RepoReader } from "./reader.js";
import type { SkillSignal } from "./signals.js";

type FakeRepo = Repo & { files: Record<string, string> };

function fakeReader(repos: FakeRepo[], opts: { stopAfterReads?: number; stopReason?: "budget" | "rate_limit" } = {}) {
  const fetched: string[] = [];
  const reader: RepoReader = {
    listRepos: vi.fn(async () => repos.map(({ name, fork, defaultBranch }) => ({ name, fork, defaultBranch }))),
    getTree: vi.fn(async (_o, repo) => {
      const r = repos.find((x) => x.name === repo)!;
      return { commitSha: `sha-${repo}`, truncated: false, files: Object.entries(r.files).map(([path, c]) => ({ path, size: c.length })) };
    }),
    getFile: vi.fn(async (_o, repo, _sha, path) => {
      if (opts.stopAfterReads !== undefined && fetched.length >= opts.stopAfterReads) throw new StopScan(opts.stopReason ?? "budget");
      fetched.push(`${repo}/${path}`);
      return repos.find((x) => x.name === repo)!.files[path] ?? null;
    }),
  };
  return { reader, fetched };
}

const limits = { maxRepos: 10, maxFiles: 150, maxFileBytes: 200_000 };
const deps = (reader: RepoReader, generatePatterns: CodeAgentDeps["generatePatterns"] = async () => ({})): CodeAgentDeps => ({
  reader,
  generatePatterns,
  limits,
  log: () => {},
});

// Joined from parts so no key-shaped literal is in the source (see secrets.test.ts).
const FAKE_DB_URL = ["postgres://admin:", "S3cretPw", "@db.example.com/app"].join("");
const FAKE_OPENAI_KEY = ["sk-", "proj-", "abcdefghijklmnopqrstuvwx"].join("");

const shop: FakeRepo = {
  name: "shop",
  fork: false,
  defaultBranch: "main",
  files: {
    "package.json": '{\n  "dependencies": {\n    "react": "^19.0.0",\n    "redis": "^4.0.0"\n  }\n}',
    "src/App.tsx": 'import { useState } from "react";\nexport function App() {\n  const [n, setN] = useState(0);\n  return n;\n}',
    "src/db.ts": `const url = "${FAKE_DB_URL}";\nconst apiKey = "${FAKE_OPENAI_KEY}";\nimport { Pool } from "pg";`,
    ".env": "SECRET=hunter2",
    ".env.local": "TOKEN=abc",
    "node_modules/react/index.js": "module.exports = {}",
  },
};

describe("runCodeAgent", () => {
  it("strong when used in code, weak when only a dependency, none when missing", async () => {
    const { reader } = fakeReader([shop]);
    const out = await runCodeAgent({ login: "me", skills: ["React", "Redis", "Django"] }, deps(reader));
    const by = Object.fromEntries(out.results.map((r) => [r.skill, r]));

    expect(by.React!.status).toBe("strong");
    expect(by.React!.evidence[0]).toMatchObject({ repo: "shop", path: "src/App.tsx", kind: "code", line_start: 1 });
    expect(by.React!.evidence[0]!.url).toBe("https://github.com/me/shop/blob/sha-shop/src/App.tsx#L1-L5");
    expect(by.Redis!.status).toBe("weak");
    expect(by.Redis!.evidence[0]!.kind).toBe("dependency");
    expect(by.Django!.status).toBe("none");
    expect(out.partial).toBe(false);
  });

  it("never fetches .env files or node_modules", async () => {
    const { reader, fetched } = fakeReader([shop]);
    await runCodeAgent({ login: "me", skills: ["React", "PostgreSQL"] }, deps(reader));
    expect(fetched.some((p) => p.includes(".env"))).toBe(false);
    expect(fetched.some((p) => p.includes("node_modules"))).toBe(false);
  });

  it("masks secrets in saved snippets", async () => {
    const { reader } = fakeReader([shop]);
    const out = await runCodeAgent({ login: "me", skills: ["PostgreSQL"] }, deps(reader));
    const pg = out.results[0]!;
    expect(pg.status).toBe("strong");
    const snippet = pg.evidence.map((e) => e.snippet).join("\n");
    expect(snippet).not.toContain("S3cretPw");
    expect(snippet).not.toContain(FAKE_OPENAI_KEY);
    expect(snippet).toContain("[secret]");
  });

  it("skips forked repos", async () => {
    const fork: FakeRepo = { ...shop, name: "forked", fork: true };
    const { reader } = fakeReader([fork]);
    const out = await runCodeAgent({ login: "me", skills: ["React"] }, deps(reader));
    expect(out.forks_skipped).toBe(1);
    expect(out.results[0]!.status).toBe("none");
    expect(reader.getTree).not.toHaveBeenCalled();
  });

  it("stops early as partial and keeps what it found", async () => {
    const { reader } = fakeReader([shop], { stopAfterReads: 2, stopReason: "rate_limit" });
    const out = await runCodeAgent({ login: "me", skills: ["React", "PostgreSQL"] }, deps(reader));
    expect(out.partial).toBe(true);
    expect(out.stop_reason).toBe("rate_limit");
    expect(out.results.find((r) => r.skill === "React")!.status).not.toBe("none");
  });

  it("asks AI only for unknown skills, with names only, and matches its patterns as plain text", async () => {
    const repo: FakeRepo = {
      name: "game",
      fork: false,
      defaultBranch: "main",
      files: { "src/main.lua": "local x = 1\nlove.graphics.print('(hi)', 10, 10)\n" },
    };
    const { reader } = fakeReader([repo]);
    const generatePatterns = vi.fn(async (skills: string[]): Promise<Record<string, SkillSignal>> => {
      expect(skills).toEqual(["LÖVE2D"]);
      return { "löve2d": { extensions: [".lua"], codePatterns: ["print('(hi)'"] } };
    });
    // .lua is not in SOURCE_EXT, so the AI extension decides which files are read.
    const out = await runCodeAgent({ login: "me", skills: ["React", "LÖVE2D"] }, deps(reader, generatePatterns));
    expect(generatePatterns).toHaveBeenCalledTimes(1);
    expect(out.results.find((r) => r.skill === "LÖVE2D")!.status).toBe("strong");
  });

  it("language skills are strong from source files even when also listed as a dependency", async () => {
    const repo: FakeRepo = {
      name: "poly",
      fork: false,
      defaultBranch: "main",
      files: {
        "package.json": '{\n  "devDependencies": {\n    "typescript": "^5.9.0"\n  }\n}',
        "src/index.ts": "export const x: number = 1;",
        "web/app.js": "console.log(1);",
        "api/main.py": "print('hi')",
        "svc/main.go": "package main",
        "Main.java": "class Main {}",
      },
    };
    const { reader } = fakeReader([repo]);
    const out = await runCodeAgent({ login: "me", skills: ["TypeScript", "JavaScript", "Python", "Go", "Java"] }, deps(reader));
    for (const r of out.results) expect([r.skill, r.status]).toEqual([r.skill, "strong"]);
    const ts = out.results.find((r) => r.skill === "TypeScript")!;
    expect(ts.evidence[0]).toMatchObject({ path: "src/index.ts", kind: "file" });
  });

  it("matches aliases like React.js and Express.js to the built-in list", async () => {
    const { reader } = fakeReader([shop]);
    const generatePatterns = vi.fn(async () => ({}));
    const out = await runCodeAgent({ login: "me", skills: ["React.js", "HTML5"] }, deps(reader, generatePatterns));
    expect(generatePatterns).not.toHaveBeenCalled();
    expect(out.results.find((r) => r.skill === "React.js")!.status).toBe("strong");
  });

  it("gives a reason for skills it could not search", async () => {
    const { reader } = fakeReader([shop]);
    const out = await runCodeAgent(
      { login: "me", skills: ["System Design", "Kafka Streams"] },
      deps(reader, async () => ({ "system design": null })),
    );
    const by = Object.fromEntries(out.results.map((r) => [r.skill, r]));
    expect(by["System Design"]).toMatchObject({ checked: false, reason: "not_in_code" });
    expect(by["Kafka Streams"]).toMatchObject({ checked: false, reason: "not_checked" });
  });

  it("marks unknown skills as not checked when AI is unavailable", async () => {
    const { reader } = fakeReader([shop]);
    const out = await runCodeAgent(
      { login: "me", skills: ["React", "Kafka Streams"] },
      deps(reader, async () => {
        throw new Error("busy");
      }),
    );
    const k = out.results.find((r) => r.skill === "Kafka Streams")!;
    expect(k.checked).toBe(false);
    expect(k.status).toBe("none");
    expect(out.results.find((r) => r.skill === "React")!.status).toBe("strong");
  });
});

const repoWith = (name: string, files: Record<string, string>): FakeRepo => ({ name, fork: false, defaultBranch: "main", files });
const scan = async (repos: FakeRepo[], skills: string[], gen: CodeAgentDeps["generatePatterns"] = async () => ({})) => {
  const { reader } = fakeReader(repos);
  const out = await runCodeAgent({ login: "me", skills }, deps(reader, gen));
  return Object.fromEntries(out.results.map((r) => [r.skill, r]));
};

describe("evidence quality: real source before config", () => {
  it("TypeScript: app source file before next.config.ts", async () => {
    const by = await scan(
      [repoWith("web", { "next.config.ts": "const c = {};\nexport default c;", "src/app/page.tsx": "export default function Page() { return null; }" })],
      ["TypeScript"],
    );
    expect(by.TypeScript!.evidence[0]!.path).toBe("src/app/page.tsx");
    expect(by.TypeScript!.status).toBe("strong");
  });

  it("JavaScript: app source file before eslint.config.mjs", async () => {
    const by = await scan(
      [repoWith("api", { "eslint.config.mjs": "export default [];", "src/index.js": "console.log('hi');" })],
      ["JavaScript"],
    );
    expect(by.JavaScript!.evidence[0]!.path).toBe("src/index.js");
  });

  it("Python: app module before setup.py", async () => {
    const by = await scan([repoWith("py", { "setup.py": "from setuptools import setup", "app/main.py": "print('hi')" })], ["Python"]);
    expect(by.Python!.evidence[0]!.path).toBe("app/main.py");
  });

  it("a better file replaces config evidence when the list is full", async () => {
    const by = await scan(
      [
        repoWith("a", { "vite.config.ts": "export default {};" }),
        repoWith("b", { "jest.config.ts": "export default {};" }),
        repoWith("c", { "types/global.d.ts": "declare const x: number;" }),
        repoWith("d", { "src/server.ts": "export const port = 1;" }),
      ],
      ["TypeScript"],
    );
    expect(by.TypeScript!.evidence[0]!.path).toBe("src/server.ts");
    expect(by.TypeScript!.status).toBe("strong");
  });

  it("only config files: config is shown, but yellow (weak)", async () => {
    const by = await scan([repoWith("cfg", { "next.config.ts": "const c = {};\nexport default c;" })], ["TypeScript"]);
    expect(by.TypeScript!.evidence[0]!.path).toBe("next.config.ts");
    expect(by.TypeScript!.status).toBe("weak");
  });
});

describe("evidence quality: Tailwind", () => {
  const files = {
    "postcss.config.mjs": 'const config = {\n  plugins: { "@tailwindcss/postcss": {} },\n};\nexport default config;',
    "app/globals.css": '@import "tailwindcss";\nbody { margin: 0; }',
    "app/ui/card.tsx": 'export function Card() {\n  return <div className="flex items-center gap-2 rounded-xl px-4 text-sm">hi</div>;\n}',
  };

  it("files using Tailwind classes come before config and setup lines", async () => {
    const by = await scan([repoWith("ui", files)], ["Tailwind CSS"]);
    const t = by["Tailwind CSS"]!;
    expect(t.status).toBe("strong");
    expect(t.evidence[0]).toMatchObject({ path: "app/ui/card.tsx", kind: "code", line_start: 1 });
    expect(t.evidence[0]!.snippet).toContain('className="flex items-center');
  });

  it("only setup (postcss + @import): yellow, not green", async () => {
    const { "app/ui/card.tsx": _card, ...setupOnly } = files;
    const by = await scan([repoWith("ui", setupOnly)], ["Tailwind CSS"]);
    expect(by["Tailwind CSS"]!.status).toBe("weak");
    expect(by["Tailwind CSS"]!.evidence.length).toBeGreaterThan(0);
  });

  it("Bootstrap-like classes are not Tailwind", async () => {
    const by = await scan(
      [repoWith("bs", { "src/App.jsx": 'export const A = () => <div className="btn btn-primary container">x</div>;' })],
      ["Tailwind CSS"],
    );
    expect(by["Tailwind CSS"]!.status).toBe("none");
  });

  it("Next.js: next.config or a bare next/ import is yellow, real use is green", async () => {
    const cfg = { "next.config.ts": "const c = {};\nexport default c;" };
    expect((await scan([repoWith("n", cfg)], ["Next.js"]))["Next.js"]!.status).toBe("weak");
    const importOnly = { ...cfg, "app/page.tsx": 'import Link from "next/link";\nexport default function P() { return null; }' };
    expect((await scan([repoWith("n", importOnly)], ["Next.js"]))["Next.js"]!.status).toBe("weak");
    const used = { ...cfg, "app/page.tsx": 'import Link from "next/link";\nexport default function P() {\n  return <Link href="/login">Log in</Link>;\n}' };
    const by = await scan([repoWith("n", used)], ["Next.js"]);
    expect(by["Next.js"]!.status).toBe("strong");
    expect(by["Next.js"]!.evidence[0]!.path).toBe("app/page.tsx");
  });
});

describe("evidence quality: config file is the work (stays green)", () => {
  it.each([
    ["Docker", "Dockerfile", "FROM node:22\nRUN npm ci"],
    ["GitHub Actions", ".github/workflows/ci.yml", "jobs:\n  test:\n    runs-on: ubuntu-latest"],
    ["Nginx", "deploy/nginx.conf", "server {\n  listen 80;\n}"],
    ["Vercel", "vercel.json", '{ "rewrites": [] }'],
    ["Netlify", "netlify.toml", "[build]\n  command = \"npm run build\""],
    ["Fly.io", "fly.toml", 'app = "x"'],
    ["Heroku", "Procfile", "web: node server.js"],
    ["Postman", "docs/api.postman_collection.json", '{ "info": { "name": "API" } }'],
  ])("%s from %s is strong", async (skill, path, content) => {
    const by = await scan([repoWith("ops", { [path]: content })], [skill]);
    expect(by[skill]!.status).toBe("strong");
    expect(by[skill]!.evidence[0]!.path).toBe(path);
  });
});

describe("evidence quality: services provable by dependency or config", () => {
  it("MariaDB: dependency only is yellow; compose image is green; no AI call", async () => {
    const gen = vi.fn(async () => ({}));
    const dep = await scan([repoWith("m", { "package.json": '{\n  "dependencies": {\n    "mariadb": "^3.0.0"\n  }\n}' })], ["MariaDB"], gen);
    expect(dep.MariaDB!).toMatchObject({ checked: true, status: "weak" });
    const compose = await scan([repoWith("m", { "docker-compose.yml": "services:\n  db:\n    image: mariadb:11" })], ["MariaDB"], gen);
    expect(compose.MariaDB!.status).toBe("strong");
    expect(gen).not.toHaveBeenCalled();
  });

  it("Vercel: @vercel package used in code is green", async () => {
    const by = await scan(
      [repoWith("v", { "app/layout.tsx": 'import { Analytics } from "@vercel/analytics/react";\nexport default function L() { return <Analytics />; }' })],
      ["Vercel"],
    );
    expect(by.Vercel!.status).toBe("strong");
  });

  it("AI says not in code, but a dependency with the skill's name exists: checked and yellow", async () => {
    const by = await scan(
      [repoWith("t", { "package.json": '{\n  "dependencies": {\n    "turso": "^1.0.0"\n  }\n}' })],
      ["Turso"],
      async () => ({ turso: null }),
    );
    expect(by.Turso!).toMatchObject({ checked: true, reason: null, status: "weak" });
  });

  it("AI says not in code and nothing is found: stays grey, never red", async () => {
    const by = await scan([shop], ["Communication"], async () => ({ communication: null }));
    expect(by.Communication!).toMatchObject({ checked: false, reason: "not_in_code", status: "none", evidence: [] });
  });
});

describe("snippets show usage, RBAC role checks", () => {
  it("evidence snippet points at the route handler, not the import", async () => {
    const by = await scan(
      [repoWith("api", { "src/server.ts": 'import express from "express";\nimport cors from "cors";\n\nconst port = 4000;\n\nconst app = express();\napp.get("/health", (_req, res) => res.json({ ok: true }));' })],
      ["Express"],
    );
    const e = by.Express!.evidence[0]!;
    // Usage is line 6 (express()), shown with 2 lines of context; the import on line 1 is left out.
    expect(e.line_start).toBe(4);
    expect(e.snippet).toContain("const app = express();");
    expect(e.snippet).not.toContain("import express");
  });

  it("RBAC is green from a role check in a guard, ignoring chat message roles", async () => {
    const by = await scan(
      [
        repoWith("app", {
          "src/chat.ts": "const msgs = [{ role: 'user', content: q }];\nconst a = msgs.filter((m) => m.role === 'assistant');",
          "src/consent.ts": 'export function requireCandidate(profile, res) {\n  if (profile.role !== "candidate") {\n    return res.status(403).end();\n  }\n}',
        }),
      ],
      ["RBAC"],
    );
    expect(by.RBAC!.status).toBe("strong");
    expect(by.RBAC!.evidence.map((e) => e.path)).toEqual(["src/consent.ts"]);
  });

  it("reads auth / guard files first so a small file budget still finds role checks", async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 30; i++) files[`src/a${i}.ts`] = `export const v${i} = ${i};`;
    files["src/deep/auth/roles.guard.ts"] = "export class RolesGuard implements CanActivate {\n  canActivate(c) { return c.user.role === 'admin'; }\n}";
    const { reader } = fakeReader([repoWith("big", files)]);
    const out = await runCodeAgent({ login: "me", skills: ["RBAC"] }, { ...deps(reader), limits: { ...limits, maxFiles: 5 } });
    expect(out.results[0]!.status).toBe("strong");
  });
});

describe("RBAC: enforcement vs UI checks", () => {
  const ui = {
    "frontend/lib/auth.ts": 'export async function getUser() {\n  if (user.role === "candidate" && !user.hasConsent) redirect("/consent");\n}',
    "frontend/app/admin/page.tsx": "export default function P() {\n  return user.role === 'admin' ? <Admin /> : null;\n}",
  };
  const enforce = {
    "backend/src/consent.ts": 'export function requireCandidate(req, res, next) {\n  if (req.profile.role !== "candidate") {\n    res.status(403).json({ error: "Only candidates can do this" });\n    return;\n  }\n  next();\n}',
  };

  it("only frontend role comparisons: yellow", async () => {
    const by = await scan([repoWith("web", ui)], ["RBAC"]);
    expect(by.RBAC!.status).toBe("weak");
    expect(by.RBAC!.evidence.length).toBeGreaterThan(0);
  });

  it("a backend check that returns 403: green, shown before UI checks", async () => {
    const by = await scan([repoWith("app", { ...ui, ...enforce })], ["RBAC"]);
    expect(by.RBAC!.status).toBe("strong");
    expect(by.RBAC!.evidence[0]!.path).toBe("backend/src/consent.ts");
    expect(by.RBAC!.evidence[0]!.snippet).toContain("res.status(403)");
  });

  it("a NestJS @Roles decorator: green", async () => {
    const by = await scan(
      [repoWith("api", { "src/users/users.controller.ts": "@Controller('users')\n@UseGuards(RolesGuard)\nexport class UsersController {\n  @Roles('admin')\n  @Delete(':id') remove() {}\n}" })],
      ["RBAC"],
    );
    expect(by.RBAC!.status).toBe("strong");
  });
});

describe("RBAC: Next.js server code", () => {
  it("a role check returning 403 in frontend/app/api/**/route.ts is green", async () => {
    const by = await scan(
      [
        repoWith("next-app", {
          "frontend/components/nav.tsx": "export const Nav = () => (user.role === 'admin' ? <Admin /> : null);",
          "frontend/app/api/admin/route.ts":
            "export async function POST() {\n  if (session.role !== 'admin') {\n    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });\n  }\n}",
        }),
      ],
      ["RBAC"],
    );
    expect(by.RBAC!.status).toBe("strong");
    expect(by.RBAC!.evidence[0]!.path).toBe("frontend/app/api/admin/route.ts");
  });

  it("a \"use server\" action that throws on the wrong role is green", async () => {
    const by = await scan(
      [repoWith("next-app", { "frontend/app/admin/actions.ts": "\"use server\";\nexport async function del() {\n  if (me.role !== 'admin') throw new Error('Not allowed');\n}" })],
      ["RBAC"],
    );
    expect(by.RBAC!.status).toBe("strong");
  });
});

describe("RBAC: unrelated throw after a role check", () => {
  it("a role check that only sets a variable, followed by an unrelated throw, stays yellow", async () => {
    const by = await scan(
      [
        repoWith("api", {
          "src/orders.ts":
            "export function create(user, input) {\n  const isAdmin = user.role === 'admin';\n  if (!input.items.length) throw new Error('Empty order');\n  return save(input, isAdmin);\n}",
        }),
      ],
      ["RBAC"],
    );
    expect(by.RBAC!.status).toBe("weak");
  });
});

// Exact cases from the real scan (2026-12-28) that were wrongly green.
const SUPABASE_AUTH_TS = [
  'import { createClient, type SupabaseClient } from "@supabase/supabase-js";',
  'import type { RequestHandler, Response } from "express";',
  'import { z } from "zod";',
  'import { env } from "./env.js";',
  "",
  "// A Supabase client that acts as this user, so RLS applies to every query.",
  "function createUserClient(token: string) {",
  "  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {",
  "    global: { headers: { Authorization: `Bearer ${token}` } },",
  "    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },",
  "  });",
  "}",
].join("\n");
const JARVIS_STT_PY = [
  "import httpx",
  "",
  "class GroqStt:",
  "    def transcribe(self, audio):",
  "        try:",
  "            resp = self._post(",
  "                GROQ_URL,",
  '                headers={"Authorization": f"Bearer {self._key}"},',
  '                files={"file": ("speech.wav", audio, "audio/wav")},',
  '                data={"model": GROQ_MODEL, "temperature": "0"},',
  "                timeout=15,",
  "            )",
  "        except (OSError, httpx.HTTPError):",
  "            return None",
].join("\n");
const EMBEDDINGS_TS = [
  "export async function getEmbedding(text: string): Promise<number[]> {",
  "  const apiKey = process.env.JINA_API_KEY",
  "  const res = await fetch(JINA_URL, {",
  "    method: 'POST',",
  "    headers: {",
  "      Authorization: `Bearer ${apiKey}`,",
  "      'Content-Type': 'application/json',",
  "      Accept: 'application/json',",
  "    },",
  "    body: JSON.stringify({ model: JINA_MODEL, input: [text] }),",
  "  })",
  "  return (await res.json()).data[0].embedding",
  "}",
].join("\n");
const AUTH_CARD_TSX = [
  'import type { ReactNode } from "react";',
  'import { Source_Serif_4 } from "next/font/google";',
  'import Image from "next/image";',
  'import Link from "next/link";',
  "",
  'const serif = Source_Serif_4({ subsets: ["latin"] });',
  "",
  "type Props = { title: string; children: ReactNode };",
  "",
  "export function AuthCard({ title, children }: Props) {",
  '  return <main className="flex"><h1>{title}</h1>{children}</main>;',
  "}",
].join("\n");
const DB_CONFIG_TS = [
  'import type { ClientConfig } from "pg";',
  "",
  '// Shared by src/lib/db.ts and scripts/*, so no "server-only" import here.',
  "export function getPgConfig(): ClientConfig {",
  "  const url = new URL(process.env.DATABASE_URL ?? \"\");",
  '  url.searchParams.delete("sslmode");',
  "  return { connectionString: url.toString(), ssl: { rejectUnauthorized: false } };",
  "}",
].join("\n");
const CHECK_DB_TS = [
  "// Run before the hackathon: npm run db:check",
  'import { config } from "dotenv";',
  'import { Client } from "pg";',
  'import { getPgConfig } from "../src/lib/db-config";',
  "",
  'config({ path: ".env.local" });',
  "",
  "async function main() {",
  "  const client = new Client(getPgConfig());",
  "  await client.connect();",
  "}",
].join("\n");

describe("false greens from the real scan", () => {
  it("Redis: a Supabase createClient is not Redis", async () => {
    const by = await scan([repoWith("proofolio", { "proofolio/backend/src/auth.ts": SUPABASE_AUTH_TS })], ["Redis"]);
    expect(by.Redis!.status).toBe("none");
  });
  it("Redis: createClient from the redis package, and ioredis, are green", async () => {
    const nodeRedis = 'import { createClient } from "redis";\n\nexport const client = createClient({ url: process.env.REDIS_URL });';
    const ioredis = 'import Redis from "ioredis";\nexport const redis = new Redis(process.env.REDIS_URL);';
    for (const code of [nodeRedis, ioredis]) {
      const by = await scan([repoWith("cache", { "src/cache.ts": code })], ["Redis"]);
      expect(by.Redis!.status).toBe("strong");
      expect(by.Redis!.evidence[0]!.snippet).toMatch(/createClient\(\{|new Redis\(/);
    }
  });

  it("JWT: a Bearer API key header is not JWT", async () => {
    const by = await scan(
      [repoWith("x", { "jarvis/assistant/stt.py": JARVIS_STT_PY, "unifiedops-brain/lib/embeddings.ts": EMBEDDINGS_TS, "src/auth.ts": SUPABASE_AUTH_TS })],
      ["JWT"],
    );
    expect(by.JWT!.status).toBe("none");
  });
  it("JWT: signing or verifying a token is green", async () => {
    for (const code of [
      'import jwt from "jsonwebtoken";\nexport const issue = (id: string) => jwt.sign({ sub: id }, SECRET, { expiresIn: "1h" });',
      'import { jwtVerify } from "jose";\nexport async function check(t: string) {\n  const { payload } = await jwtVerify(t, KEY);\n  return payload;\n}',
    ]) {
      const by = await scan([repoWith("auth", { "src/token.ts": code })], ["JWT"]);
      expect(by.JWT!.status).toBe("strong");
    }
  });

  it("React: only `import type { ReactNode }` is yellow, not green", async () => {
    const by = await scan([repoWith("proofolio", { "proofolio/frontend/app/auth/auth-card.tsx": AUTH_CARD_TSX })], ["React.js"]);
    expect(by["React.js"]!.status).toBe("weak");
  });
  it("React: a component using hooks is green, shown before the import-only file", async () => {
    const hooks = 'import { useState } from "react";\nexport function Counter() {\n  const [n, setN] = useState(0);\n  return <button onClick={() => setN(n + 1)}>{n}</button>;\n}';
    const by = await scan([repoWith("ui", { "app/auth-card.tsx": AUTH_CARD_TSX, "app/counter.tsx": hooks })], ["React.js"]);
    expect(by["React.js"]!.status).toBe("strong");
    expect(by["React.js"]!.evidence[0]!.path).toBe("app/counter.tsx");
  });

  it("PostgreSQL: only `import type { ClientConfig } from \"pg\"` is yellow", async () => {
    const by = await scan([repoWith("kavach", { "src/lib/db-config.ts": DB_CONFIG_TS })], ["PostgreSQL"]);
    expect(by.PostgreSQL!.status).toBe("weak");
  });
  it("PostgreSQL: new Client() from pg (kavach/scripts/check-db.ts) is green", async () => {
    const by = await scan([repoWith("kavach", { "src/lib/db-config.ts": DB_CONFIG_TS, "scripts/check-db.ts": CHECK_DB_TS })], ["PostgreSQL"]);
    expect(by.PostgreSQL!.status).toBe("strong");
    expect(by.PostgreSQL!.evidence[0]!.path).toBe("scripts/check-db.ts");
    expect(by.PostgreSQL!.evidence[0]!.snippet).toContain("new Client(getPgConfig())");
  });
});

describe("REST APIs", () => {
  it.each([
    ["Express route", "src/routes.ts", 'import { Router } from "express";\nconst router = Router();\nrouter.get("/users", list);'],
    ["FastAPI route", "api/main.py", 'from fastapi import FastAPI\napp = FastAPI()\n\n@app.get("/items")\ndef items():\n    return []'],
    ["Next.js route handler", "app/api/users/route.ts", "export async function GET() {\n  return Response.json([]);\n}"],
  ])("%s is green", async (_n, path, code) => {
    const by = await scan([repoWith("api", { [path]: code })], ["REST APIs"]);
    expect(by["REST APIs"]!).toMatchObject({ checked: true, status: "strong" });
  });
  it("calling an API with fetch is not building one", async () => {
    const by = await scan([repoWith("web", { "src/load.ts": EMBEDDINGS_TS })], ["REST APIs"]);
    expect(by["REST APIs"]!.status).toBe("none");
  });
});

describe("signals whose patterns were only imports still turn green on real use", () => {
  it.each([
    ["numpy", "ml/stats.py", "import numpy as np\n\ndef norm(v):\n    return np.linalg.norm(np.array(v))"],
    ["PyTorch", "ml/model.py", "import torch\nfrom torch import nn\n\nclass Net(nn.Module):\n    pass"],
    ["TensorFlow", "ml/train.py", "import tensorflow as tf\n\nmodel = tf.keras.Sequential([])"],
    ["SQLite", "src/db.js", 'import Database from "better-sqlite3";\nconst db = new Database("app.db");'],
    ["MariaDB", "src/db.js", 'import mariadb from "mariadb";\nconst pool = mariadb.createPool({ host: "db" });'],
    ["MySQL", "src/db.js", 'import mysql from "mysql2/promise";\nconst conn = await mysql.createConnection({ host: "db" });'],
    ["AWS", "src/s3.ts", 'import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";\nconst s3 = new S3Client({ region: "ap-south-1" });'],
    ["GCP", "src/storage.ts", 'import { Storage } from "@google-cloud/storage";\nconst storage = new Storage();'],
    ["Azure", "src/blob.ts", 'import { BlobServiceClient } from "@azure/storage-blob";\nconst client = BlobServiceClient.fromConnectionString(conn);'],
    ["Vercel", "app/layout.tsx", 'import { Analytics } from "@vercel/analytics/react";\nexport default function L({ children }) {\n  return <body>{children}<Analytics /></body>;\n}'],
    ["Netlify", "netlify/functions/hello.ts", 'import type { Handler } from "@netlify/functions";\nexport const handler: Handler = async () => ({ statusCode: 200 });'],
    ["Cloudflare", "src/worker.ts", 'import type { ExportedHandler } from "@cloudflare/workers-types";\nexport default { async fetch() { return new Response("ok"); } } satisfies ExportedHandler;'],
    ["Node.js", "server/index.js", 'const http = require("http");\nhttp.createServer((req, res) => res.end("ok")).listen(3000);'],
  ])("%s", async (skill, path, code) => {
    const by = await scan([repoWith("r", { [path]: code })], [skill]);
    expect(by[skill]!.status).toBe("strong");
    // And the import line alone is only yellow.
    const importOnly = code.split("\n")[0]!;
    expect((await scan([repoWith("r", { [path]: importOnly })], [skill]))[skill]!.status).not.toBe("strong");
  });
});

describe("Supabase: createClient only counts with a @supabase import", () => {
  const NODE_REDIS = 'import { createClient } from "redis";\n\nexport const client = createClient({ url: process.env.REDIS_URL });\nawait client.connect();';

  it("a node-redis createClient is not Supabase", async () => {
    const by = await scan([repoWith("cache", { "src/cache.ts": NODE_REDIS })], ["Supabase"]);
    expect(by.Supabase!.status).toBe("none");
  });

  it("Redis and Supabase each get only their own file", async () => {
    const by = await scan([repoWith("app", { "src/cache.ts": NODE_REDIS, "src/auth.ts": SUPABASE_AUTH_TS })], ["Supabase", "Redis"]);
    expect(by.Supabase!.evidence.map((e) => e.path)).toEqual(["src/auth.ts"]);
    expect(by.Redis!.evidence.map((e) => e.path)).toEqual(["src/cache.ts"]);
  });

  it.each([
    ["supabase-js createClient (proofolio/backend/src/auth.ts)", "src/auth.ts", SUPABASE_AUTH_TS, "createClient(env.SUPABASE_URL"],
    ["@supabase/ssr createServerClient", "lib/supabase/server.ts", 'import { createServerClient } from "@supabase/ssr";\nexport const client = () => createServerClient(URL, KEY, { cookies });', "createServerClient(URL"],
    ["Python create_client", "app/db.py", 'from supabase import create_client\n\nsupabase = create_client(url, key)', "create_client(url"],
    ["a query on the client", "src/data.ts", 'export async function list(supabase) {\n  return supabase.from("resumes").select("*");\n}', 'supabase.from("resumes")'],
  ])("%s is green", async (_n, path, code, line) => {
    const by = await scan([repoWith("app", { [path]: code })], ["Supabase"]);
    expect(by.Supabase!.status).toBe("strong");
    expect(by.Supabase!.evidence[0]!.snippet).toContain(line);
  });

  it("only importing @supabase is yellow", async () => {
    const by = await scan([repoWith("app", { "src/x.ts": 'import { createClient } from "@supabase/supabase-js";' })], ["Supabase"]);
    expect(by.Supabase!.status).toBe("weak");
  });
});

describe("evidence strength is saved for the proof map", () => {
  it.each([
    ["React", "src/App.tsx", 'import { useState } from "react";\nexport const A = () => useState(0);', "use"],
    ["TypeScript", "src/server.ts", "export const port = 1;", "source"],
    ["TypeScript", "next.config.ts", "export default {};", "setup"],
    ["Tailwind CSS", "app/globals.css", '@import "tailwindcss";', "setup"],
    ["React", "src/types.ts", 'import type { ReactNode } from "react";\nexport type P = { c: ReactNode };', "import"],
    ["RBAC", "frontend/lib/auth.ts", 'if (user.role === "candidate") redirect("/consent");', "ui_check"],
    ["Redis", "package.json", '{\n  "dependencies": {\n    "redis": "^4.0.0"\n  }\n}', "dependency"],
    ["Docker", "Dockerfile", "FROM node:22", "use"],
  ])("%s in %s -> %s", async (skill, path, content, strength) => {
    const by = await scan([repoWith("r", { [path]: content })], [skill]);
    expect(by[skill]!.evidence[0]!.strength).toBe(strength);
  });
});
