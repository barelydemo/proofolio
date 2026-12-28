import { describe, expect, it } from "vitest";
import { BUILT_IN_SIGNALS, builtInSignal, nameOnlySignal } from "./signals.js";

describe("builtInSignal aliases", () => {
  it.each([
    ["React.js", "react"],
    ["ReactJS", "react"],
    ["Express.js", "express"],
    ["Express JS", "express"],
    ["Node.js", "node.js"],
    ["NodeJS", "node.js"],
    ["HTML5", "html"],
    ["CSS3", "css"],
    ["JavaScript (ES6)", "javascript"],
    ["Python 3", "python"],
    ["Postgres", "postgresql"],
    ["React Query", "tanstack query"],
    ["JSON Web Tokens", "jwt"],
    ["Drizzle ORM", "drizzle"],
    ["WebSocket", "websockets"],
    ["Vue.js", "vue"],
  ])("%s matches %s", (alias, canonical) => {
    expect(builtInSignal(alias)).toBeDefined();
    expect(builtInSignal(alias)).toEqual(builtInSignal(canonical));
  });

  it.each(["Zod", "TanStack Query", "JWT", "BullMQ", "Mongoose", "Drizzle", "pgvector", "WebSockets", "Vitest", "Playwright"])(
    "has a built-in signal for %s",
    (name) => expect(builtInSignal(name)).toBeDefined(),
  );

  it("does not invent matches", () => {
    expect(builtInSignal("Communication")).toBeUndefined();
    expect(builtInSignal("Kafka Streams")).toBeUndefined();
  });
});

describe("deployment and service signals", () => {
  it.each(["MariaDB", "Vercel", "Netlify", "Heroku", "Railway", "Render", "Fly.io", "Cloudflare", "GCP", "Google Cloud", "Azure", "Nginx", "Postman"])(
    "has a built-in signal for %s",
    (name) => expect(builtInSignal(name)).toBeDefined(),
  );

  it("config is the work only for deployment tools", () => {
    for (const s of ["Docker", "GitHub Actions", "Nginx", "Vercel", "Netlify", "Fly.io"]) expect(builtInSignal(s)!.setupIsWork).toBe(true);
    for (const s of ["Next.js", "Tailwind CSS", "TypeScript", "Vitest"]) expect(builtInSignal(s)!.setupIsWork).toBeFalsy();
  });

  it("nameOnlySignal searches the skill name as a package and config file only", () => {
    expect(nameOnlySignal("Turso")).toEqual({
      extensions: [],
      dependencies: ["turso"],
      files: ["turso.json", "turso.toml", "turso.yaml", "turso.yml"],
    });
    expect(nameOnlySignal("System Design")).toBeNull();
    expect(nameOnlySignal("AI")).toBeNull();
  });
});

describe("usage patterns beyond imports", () => {
  it("RBAC has a built-in signal with aliases", () => {
    for (const s of ["RBAC", "Role-Based Access Control", "Role Based Access Control"]) expect(builtInSignal(s)?.findUsage).toBeDefined();
  });
  it.each([
    ["Next.js", "NextResponse."],
    ["NestJS", "@Controller("],
    ["FastAPI", "@app.get("],
    ["Express", "router.get("],
    ["Zod", ".safeParse("],
    ["Vitest", "vi.fn("],
    ["React", "useActionState("],
  ])("%s has usage pattern %s", (skill, pattern) => expect(builtInSignal(skill)!.codePatterns).toContain(pattern));
});

describe("every built-in signal can show real use, not only imports", () => {
  // Import-shaped: an import keyword, a package path, or just a package name from `dependencies`.
  const importLike = (p: string, deps: string[]) =>
    /^(?:from |import |require\(|using )/.test(p) || /^@[\w.-]+\//.test(p) || p.endsWith("/") || deps.includes(p) || /^["']?[\w.@/-]+["']?$/.test(p) && deps.includes(p.replace(/["']/g, ""));

  it.each(Object.entries(BUILT_IN_SIGNALS))("%s", (_name, sig) => {
    if (!sig.codePatterns?.length || sig.findUsage) return;
    const usage = sig.codePatterns.filter((p) => !importLike(p, sig.dependencies ?? []) && !/^(?:from|import) /.test(p) && !/^["']?from ["']/.test(p));
    expect(usage, `usage patterns for ${_name}`).not.toEqual([]);
  });

  it("Redis and JWT no longer use the generic patterns from the false greens", () => {
    expect(builtInSignal("Redis")!.codePatterns).not.toContain("createClient(");
    expect(builtInSignal("JWT")!.codePatterns).not.toContain("Bearer ");
  });
});
