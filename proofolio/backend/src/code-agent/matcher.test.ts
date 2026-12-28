import { describe, expect, it } from "vitest";
import { findFirstMatch, findRoleCheck, findTailwindClasses, snippetFromTop, usageAfterImport } from "./matcher.js";

describe("findTailwindClasses", () => {
  it.each([
    '<div className="flex items-center gap-2 px-4">',
    '<p class="text-sm text-zinc-600 md:text-base">',
    '<button className={cn("rounded-xl bg-[#496344] px-5", x)}>',
    '<main className="min-h-screen w-full">',
  ])("finds %s", (line) => {
    const m = findTailwindClasses(`const a = 1;\n${line}\n`);
    expect(m).not.toBeNull();
    expect(m!.line).toBe(2);
  });

  it.each([
    '<div className="btn btn-primary container">',
    '<div class="row col-md-6 d-flex">',
    "body { background-color: red; padding: 4px; }",
    'const s = "flex items-center"; // not a class attribute',
    '<div className="card">',
  ])("ignores %s", (line) => expect(findTailwindClasses(line)).toBeNull());
});

describe("findFirstMatch prefers real use over import lines", () => {
  const file = [
    'import { Body, Controller, Post } from "@nestjs/common";',
    'import { z } from "zod";',
    "",
    "const schema = z.object({ name: z.string() });",
    "",
    '@Controller("users")',
    "export class UsersController {",
    "  @Post()",
    "  create(@Body() body: unknown) { return schema.safeParse(body); }",
    "}",
  ].join("\n");

  it("skips an import when a usage line also matches", () => {
    expect(findFirstMatch(file, ['from "zod"', "z.object("])!.line).toBe(4);
    expect(findFirstMatch(file, ["@nestjs/", "@Controller("])!.line).toBe(6);
  });

  it("uses the import only if nothing else matches", () => {
    expect(findFirstMatch(file, ['from "zod"'])!.line).toBe(2);
  });

  it.each([
    "import React from 'react';",
    'import type { NextRequest } from "next/server";',
    '} from "react";',
    "from fastapi import FastAPI",
    "import pandas as pd",
    "const express = require('express');",
    'export { x } from "./x";',
  ])("treats %s as an import line", (line) => {
    expect(findFirstMatch(`${line}\nconst a = 1;`, [line.slice(0, 12)])!.line).toBe(1);
    expect(findFirstMatch(`${line}\nuse(${line.slice(0, 12)})`, [line.slice(0, 12)])!.line).toBe(2);
  });
});

describe("snippetFromTop starts at code, not imports", () => {
  it("skips the import block", () => {
    const m = snippetFromTop('import a from "a";\nimport b from "b";\n\nexport function run() {\n  return a + b;\n}');
    expect(m.lineStart).toBe(4);
    expect(m.snippet.startsWith("export function run()")).toBe(true);
  });
  it("falls back to the top when the file is only imports", () => {
    expect(snippetFromTop('import a from "a";\nimport b from "b";').lineStart).toBe(1);
  });
});

describe("findRoleCheck", () => {
  const backend = "backend/src/consent.ts";

  it.each([
    ["403 response", 'if (profile.data.role !== "candidate") {\n  res.status(403).json({ error: "Only candidates" });\n}'],
    ["ForbiddenException", "if (user.role !== 'ADMIN') {\n  throw new ForbiddenException('Admins only');\n}"],
    ["sendStatus(403)", "if (!req.user.roles.includes('admin')) return res.sendStatus(403);"],
    ["FastAPI 403", 'if user.role not in ("admin", "owner"):\n    raise HTTPException(status_code=403, detail="Forbidden")'],
    ["Django PermissionDenied", "if not request.user.has_perm('app.delete_item'):\n    raise PermissionDenied"],
    ["NestJS guard decorator", "@UseGuards(RolesGuard)\n@Roles('admin')\n@Get()\nfindAll() {}"],
    ["Spring decorator", "@PreAuthorize(\"hasRole('ADMIN')\")\npublic List<User> all() {}"],
    ["NestJS guard class", "export class RolesGuard implements CanActivate {\n  canActivate(ctx) {\n    return ctx.user.role === 'admin';\n  }\n}"],
  ])("enforcement: %s", (_name, code) => {
    const m = findRoleCheck(`const x = 1;\n${code}\n`, backend);
    expect(m).not.toBeNull();
    expect(m!.weak).toBeFalsy();
  });

  it.each([
    ["role comparison that only redirects", 'if (user.role === "candidate" && !user.hasConsent) redirect("/consent");', "frontend/lib/auth.ts"],
    ["role comparison that hides a button", "{user.role === 'admin' && <DeleteButton />}", "src/components/toolbar.tsx"],
    ["403 text inside a UI component", "if (user.role !== 'admin') {\n  return <p>403: Forbidden</p>;\n}", "app/admin/page.tsx"],
    ["backend comparison that blocks nothing", "const isAdmin = user.role === 'admin';\nlog(isAdmin);", backend],
  ])("UI or non-blocking check only (weak): %s", (_name, code, path) => {
    const m = findRoleCheck(`const x = 1;\n${code}\n`, path);
    expect(m).not.toBeNull();
    expect(m!.weak).toBe(true);
  });

  it("prefers enforcement over an earlier non-blocking check in the same file", () => {
    const code = "const isAdmin = u.role === 'admin';\n\n\n\n\n\nif (u.role !== 'admin') throw new ForbiddenException();";
    const m = findRoleCheck(code, backend)!;
    expect(m.weak).toBeFalsy();
    expect(m.line).toBe(7);
  });

  it.each([
    "{ role: 'user', content: text }",
    "messages.filter((m) => m.role === 'assistant')",
    "if (msg.role !== \"system\") continue;",
    '<p role="alert">Error</p>',
    'const profileSchema = z.object({ role: z.enum(["candidate", "admin"]) });',
    "if (!post.ownerId) throw new ForbiddenException();",
  ])("ignores %s", (line) => expect(findRoleCheck(line, backend)).toBeNull());
});

describe("findRoleCheck: Next.js server code under frontend/ counts as backend", () => {
  it.each([
    [
      "App Router API route returning 403",
      "frontend/app/api/admin/users/route.ts",
      "export async function DELETE(req: Request) {\n  if (session.user.role !== 'admin') {\n    return NextResponse.json({ error: 'Admins only' }, { status: 403 });\n  }\n}",
    ],
    [
      "route handler outside app/api",
      "web/app/dashboard/export/route.js",
      "export async function GET() {\n  if (user.role !== 'admin') return new Response('No', { status: 403 });\n}",
    ],
    [
      "pages/api handler returning 403",
      "frontend/pages/api/users.ts",
      "export default function handler(req, res) {\n  if (req.user.role !== 'admin') return res.status(403).end();\n}",
    ],
    [
      "\"use server\" action that throws",
      "frontend/app/admin/actions.ts",
      "\"use server\";\n\nexport async function removeUser(id: string) {\n  if (user.role !== 'admin') throw new Error('Not allowed');\n}",
    ],
    [
      "'use server' after a comment, using forbidden()",
      "frontend/app/admin/actions.tsx",
      "// Admin actions\n'use server';\nexport async function ban() {\n  if (me.role !== 'admin') forbidden();\n}",
    ],
  ])("enforcement: %s", (_name, path, code) => {
    const m = findRoleCheck(code, path);
    expect(m).not.toBeNull();
    expect(m!.weak).toBeFalsy();
  });

  it.each([
    ["page component that throws", "frontend/app/admin/page.tsx", "export default function P() {\n  if (user.role !== 'admin') throw new Error('No');\n}"],
    ["\"use client\" file that throws", "frontend/app/admin/client.ts", "\"use client\";\nexport function check() {\n  if (user.role !== 'admin') throw new Error('No');\n}"],
    ["lib helper that only redirects", "frontend/lib/auth.ts", 'export async function g() {\n  if (user.role === "candidate") redirect("/consent");\n}'],
    ["API route whose check blocks nothing", "frontend/app/api/me/route.ts", "export async function GET() {\n  const isAdmin = user.role === 'admin';\n  return Response.json({ isAdmin });\n}"],
    ["\"use server\" only mentioned later in the file", "frontend/app/admin/form.ts", "export function f() {\n  if (u.role !== 'admin') throw new Error('x');\n}\nconst note = \"use server\";"],
  ])("still weak: %s", (_name, path, code) => {
    const m = findRoleCheck(code, path);
    expect(m).not.toBeNull();
    expect(m!.weak).toBe(true);
  });
});

describe("findRoleCheck: the block must be guarded by the role condition", () => {
  const backend = "backend/src/admin.ts";

  it.each([
    ["role check only sets a variable, then an unrelated throw", "const isAdmin = user.role === 'admin';\nif (!input) throw new Error('bad input');"],
    ["role check only sets a variable, then an unrelated 403", "const isAdmin = user.role === 'admin';\nif (!found) return res.status(403).end();"],
    ["throw after the role block has closed", "if (user.role === 'admin') {\n  log('admin');\n}\nthrow new Error('unrelated');"],
    ["Python raise after the role block has ended", 'if user.role == "admin":\n    log("hi")\nraise ValueError("unrelated")'],
    ["one-line role condition guarding a non-blocking statement", "if (user.role === 'admin') log('admin');\nthrow new Error('unrelated');"],
  ])("weak: %s", (_name, code) => {
    const m = findRoleCheck(code, backend);
    expect(m).not.toBeNull();
    expect(m!.weak).toBe(true);
  });

  it.each([
    ["same-line throw", "if (user.role !== 'admin') throw new Error('Not allowed');"],
    ["throw inside the brace block", "if (user.role !== 'admin') {\n  audit(user);\n  throw new Error('Not allowed');\n}"],
    ["brace on the next line", "if (user.role !== 'admin')\n{\n  throw new Error('Not allowed');\n}"],
    ["no braces, statement on the next line", "if (user.role !== 'admin')\n  throw new Error('Not allowed');"],
    ["403 deep inside the block (more than 4 lines down)", "if (user.role !== 'admin') {\n  a();\n  b();\n  c();\n  d();\n  return res.status(403).end();\n}"],
    ["Python indented block", 'if user.role != "admin":\n    log("denied")\n    raise PermissionError("admins only")'],
    ["Python one-liner", 'if user.role != "admin": raise PermissionError()'],
    ["forbidden() in the block", "if (me.role !== 'admin') {\n  forbidden();\n}"],
  ])("enforcement: %s", (_name, code) => {
    const m = findRoleCheck(code, backend);
    expect(m).not.toBeNull();
    expect(m!.weak).toBeFalsy();
  });
});

describe("findFirstMatch: import-only matches are weak", () => {
  it("marks a match that is only an import line as weak", () => {
    expect(findFirstMatch('import type { ReactNode } from "react";\nconst a = 1;', ['from "react"'])!.weak).toBe(true);
    expect(findFirstMatch('const pg = require("pg");', ['require("pg")'])!.weak).toBe(true);
  });
  it("a usage line is not weak", () => {
    expect(findFirstMatch('import { useState } from "react";\nconst [a] = useState(0);', ['from "react"', "useState("])!.weak).toBeFalsy();
  });
});

describe("usageAfterImport", () => {
  const redis = usageAfterImport(['"redis"', "'redis'"], ["createClient("]);
  it("matches usage only when the file imports the package", () => {
    expect(redis('import { createClient } from "redis";\nconst c = createClient();', "a.ts")!.line).toBe(2);
    expect(redis('import { createClient } from "@supabase/supabase-js";\nconst c = createClient(url, key);', "a.ts")).toBeNull();
  });
});
