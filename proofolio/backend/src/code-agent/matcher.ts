import { maskSecrets } from "./secrets.js";

const SNIPPET_BEFORE = 2;
const SNIPPET_AFTER = 7; // at most 10 lines in total

export type LineMatch = {
  line: number;
  lineStart: number;
  lineEnd: number;
  snippet: string;
  /** Real use, but not enough for green (e.g. a role check that only changes the UI). */
  weak?: boolean;
  /** Why it is weak: only an import line, or a role check that does not block access on the server. */
  weakWhy?: "import" | "ui_check";
};

// Import / include lines: they name a package but do not show it being used.
const IMPORT_LINE =
  /^\s*(?:import\b|export\s+(?:\*|\{[^}]*\}|type\b)[^;]*\bfrom\b|\}?\s*from\s+["'`][^"'`]+["'`]|from\s+[\w.]+\s+import\b|(?:const|let|var)\s+[\w{}\s,:]+=\s*require\(|require\(|#include\b|using\s+[\w.]+;|package\s+[\w.]+;?\s*$)/;
const isImport = (line: string) => IMPORT_LINE.test(line);

// Finds the first line containing any of the patterns (plain text, case-sensitive).
// A line that uses the skill wins over an import line. If only an import matches, it is returned
// as weak: importing a package (or only its types) does not show it being used.
// Returns a short snippet around it, with secrets masked.
export function findFirstMatch(content: string, patterns: string[]): LineMatch | null {
  if (patterns.length === 0) return null;
  const lines = content.split(/\r?\n/);
  let firstImport = -1;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (!patterns.some((p) => p.length > 0 && text.includes(p))) continue;
    if (!isImport(text)) return snippetAt(lines, i);
    if (firstImport === -1) firstImport = i;
  }
  return firstImport === -1 ? null : { ...snippetAt(lines, firstImport), weak: true, weakWhy: "import" };
}

// For generic names shared by several packages (Supabase and Redis both have createClient):
// the usage patterns count only in a file that imports one of the given packages.
export function usageAfterImport(importMarkers: string[], patterns: string[]) {
  return (content: string, _path: string): LineMatch | null => {
    const imported = content.split(/\r?\n/).some((l) => isImport(l) && importMarkers.some((m) => l.includes(m)));
    if (!imported) return null;
    const m = findFirstMatch(content, patterns);
    return m && !m.weak ? m : null;
  };
}

// Snippet from the start of the code (used when the file itself is the evidence): skips blank
// lines and the import block, falling back to the top if the file is only imports.
export function snippetFromTop(content: string): LineMatch {
  const lines = content.split(/\r?\n/);
  const code = lines.findIndex((l) => l.trim().length > 0 && !isImport(l));
  const first = code !== -1 ? code : Math.max(0, lines.findIndex((l) => l.trim().length > 0));
  return snippetAt(lines, first, 0);
}

// Chat APIs use role: "user" / "assistant"; those are not access control.
const LLM_ROLES = new Set(["user", "assistant", "system", "tool", "function", "model", "developer"]);
const ROLE_CMP = [
  /\broles?\s*(?:===?|!==?)\s*["'`]([\w-]+)["'`]/i, // user.role !== "admin"
  /["'`]([\w-]+)["'`]\s*(?:===?|!==?)\s*(?:[\w?]+\.)*roles?\b/i, // "admin" == user.role
  /\broles?\s+(?:not\s+)?in\s*[[(]\s*["'`]([\w-]+)/i, // role in ("admin", ...)
  /\broles?\.includes\(\s*["'`]([\w-]+)/i, // roles.includes("admin")
];
// A role or permission check, in any form.
const ROLE_API = /hasRole\(|hasAnyRole\(|requireRole\(|checkRole\(|hasAuthority\(|has_perm\(|has_permission\(/;
// Decorators and guards: on their own they block access on the server.
const ROLE_ENFORCER = /RolesGuard|@Roles\(|@PreAuthorize|@Secured\(|@RolesAllowed|@permission_required|implements\s+CanActivate/;
// What a check does when the role is wrong: refuse the request (403, or throw on the server).
// Only counted inside the code the role condition guards (see guardedCode).
const BLOCKS = /\b403\b|Forbidden|PermissionDenied|AccessDenied|StatusForbidden|\bforbidden\(\)|\bthrow\b|\braise\b/;
const MAX_BLOCK_LINES = 40;

const indentOf = (line: string) => line.length - line.trimStart().length;

// Text from `open` (index of "{" in lines[from]) to its matching "}". Braces in strings are not
// special-cased; good enough for short guard blocks.
function braceBlock(lines: string[], from: number, open: number): string {
  let depth = 0;
  const out: string[] = [];
  for (let i = from; i < Math.min(lines.length, from + MAX_BLOCK_LINES); i++) {
    const line = i === from ? (lines[i] ?? "").slice(open) : (lines[i] ?? "");
    for (let c = 0; c < line.length; c++) {
      if (line[c] === "{") depth++;
      else if (line[c] === "}" && --depth === 0) return [...out, line.slice(0, c)].join("\n");
    }
    out.push(line);
  }
  return out.join("\n");
}

// The code that runs only when the condition on lines[i] holds, or null if lines[i] is not an
// `if` / `elif` / `unless`. Handles: same-line statement, { block } (same or next line),
// a single statement on the next line, and Python's indented block or one-liner.
// Conditions spread over several lines are not followed.
function guardedCode(lines: string[], i: number): string | null {
  const line = lines[i] ?? "";
  const kw = /\b(?:if|elif|unless)\b/.exec(line);
  if (!kw) return null;
  let rest = line.slice(kw.index + kw[0].length);
  let python = false;
  const open = rest.indexOf("(");
  if (open !== -1 && rest.slice(0, open).trim() === "") {
    let depth = 0;
    let end = -1;
    for (let c = open; c < rest.length; c++) {
      if (rest[c] === "(") depth++;
      else if (rest[c] === ")" && --depth === 0) {
        end = c;
        break;
      }
    }
    if (end === -1) return null; // condition continues on the next line
    rest = rest.slice(end + 1);
    if (rest.trimStart().startsWith(":")) {
      python = true;
      rest = rest.trimStart().slice(1);
    }
  } else {
    const colon = rest.lastIndexOf(":");
    if (colon === -1) return null;
    python = true;
    rest = rest.slice(colon + 1);
  }

  if (python) {
    if (rest.trim() !== "") return rest; // if x: raise Y
    const out: string[] = [];
    for (let j = i + 1; j < Math.min(lines.length, i + MAX_BLOCK_LINES); j++) {
      const l = lines[j] ?? "";
      if (l.trim() === "") continue;
      if (indentOf(l) <= indentOf(line)) break;
      out.push(l);
    }
    return out.join("\n");
  }

  const brace = rest.indexOf("{");
  if (brace !== -1 && rest.slice(0, brace).trim() === "") {
    return braceBlock(lines, i, line.length - rest.length + brace);
  }
  if (rest.trim() !== "") return rest; // if (x) throw y;
  // Nothing after the condition: the block or statement starts on the next non-blank line.
  for (let j = i + 1; j < lines.length; j++) {
    const next = lines[j] ?? "";
    if (next.trim() === "") continue;
    return next.trimStart().startsWith("{") ? braceBlock(lines, j, next.indexOf("{")) : next;
  }
  return "";
}

// True if the role check on lines[i] refuses access in the code it guards.
const guardBlocks = (lines: string[], i: number) => BLOCKS.test(guardedCode(lines, i) ?? "");
// UI code: a role check here only shows, hides or redirects; it does not protect data.
const UI_EXT = new Set([".tsx", ".jsx", ".vue", ".svelte", ".html"]);
const UI_DIRS = new Set(["frontend", "client", "components", "ui"]);

function isUiFile(path: string): boolean {
  const name = path.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return UI_EXT.has(dot > 0 ? name.slice(dot).toLowerCase() : "") || path.split("/").slice(0, -1).some((d) => UI_DIRS.has(d.toLowerCase()));
}

// Next.js code that runs on the server even inside a frontend folder: route handlers
// (app/**/route.ts, pages/api/**) and files that start with the "use server" directive.
const ROUTE_HANDLER = /(^|\/)app\/(?:.+\/)?route\.(?:ts|js|mjs)$/;
const PAGES_API = /(^|\/)pages\/api\//;

function startsWithUseServer(content: string): boolean {
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("//")) continue;
    return /^["']use server["'];?$/.test(line);
  }
  return false;
}

const isServerFile = (path: string, content: string) => ROUTE_HANDLER.test(path) || PAGES_API.test(path) || startsWithUseServer(content);

const isRoleCheck = (text: string) =>
  ROLE_API.test(text) ||
  ROLE_CMP.some((re) => {
    const value = re.exec(text)?.[1]?.toLowerCase();
    return value !== undefined && !LLM_ROLES.has(value);
  });

// First role or permission check (access control, not chat message roles).
// Green only when it is enforced on the server: a guard or decorator, or a check followed by a
// 403 / Forbidden / throw inside the code its condition guards. A check in UI code, or one that
// blocks nothing (e.g. only sets a variable), comes back as weak.
export function findRoleCheck(content: string, path = ""): LineMatch | null {
  const lines = content.split(/\r?\n/);
  const ui = isUiFile(path) && !isServerFile(path, content);
  const guardFile = /implements\s+CanActivate/.test(content);
  let firstWeak = -1;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (isImport(text)) continue;
    const enforcer = ROLE_ENFORCER.test(text);
    if (!enforcer && !isRoleCheck(text)) continue;
    const blocks = enforcer || guardFile || guardBlocks(lines, i);
    if (!ui && blocks) return snippetAt(lines, i);
    if (firstWeak === -1) firstWeak = i;
  }
  return firstWeak === -1 ? null : { ...snippetAt(lines, firstWeak), weak: true, weakWhy: "ui_check" };
}

function snippetAt(lines: string[], index: number, before = SNIPPET_BEFORE): LineMatch {
  const start = Math.max(0, index - before);
  const end = Math.min(lines.length - 1, index + SNIPPET_AFTER);
  const snippet = maskSecrets(
    lines
      .slice(start, end + 1)
      .map((l) => (l.length > 200 ? `${l.slice(0, 200)}…` : l))
      .join("\n"),
  );
  return { line: index + 1, lineStart: start + 1, lineEnd: end + 1, snippet };
}

// Tailwind utilities, with optional variants (md:, hover:) and important (!).
const UTILITY =
  /^(?:[a-z0-9-]+:)*!?-?(?:flex|grid|hidden|block|inline-flex|inline-block|relative|absolute|fixed|sticky|truncate|(?:p|m)[xytrbl]?-\S+|gap(?:-[xy])?-\S+|space-[xy]-\S+|[wh]-\S+|size-\S+|min-[wh]-\S+|max-[wh]-\S+|text-\S+|bg-\S+|border(?:-\S+)?|rounded(?:-\S+)?|shadow(?:-\S+)?|font-\S+|leading-\S+|tracking-\S+|items-\S+|justify-\S+|grid-cols-\S+|col-span-\S+|z-\S+|opacity-\S+|inset-\S+)$/;
// Classes Bootstrap does not have, so the match is really Tailwind.
const TAILWIND_ONLY =
  /[:[]|^(?:items|gap|space-[xy]|size|min-[wh]|max-[wh]|tracking|leading|inset)-|^[wh]-(?:full|screen|fit|auto)$|^text-(?:xs|sm|base|lg|\d?xl)$|^(?:bg|text|border)-[a-z]+-\d{2,3}$|^font-(?:light|medium|semibold|bold)$|^rounded-(?:sm|md|lg|xl|2xl|3xl|full)$/;
// class="..." / className="..." / className={cn("...")}
const CLASS_ATTR = /\bclass(?:Name)?\s*=\s*\{?\s*(?:[\w.]+\()?\s*["'`]([^"'`]+)/;

// First line whose class attribute uses Tailwind utilities (real use, not setup).
export function findTailwindClasses(content: string): LineMatch | null {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const classes = CLASS_ATTR.exec(lines[i] ?? "")?.[1]?.split(/\s+/).filter(Boolean) ?? [];
    const utilities = classes.filter((c) => UTILITY.test(c));
    if (utilities.length >= 2 && utilities.some((c) => TAILWIND_ONLY.test(c))) return snippetAt(lines, i);
  }
  return null;
}

// Dependency name inside a manifest file. Returns the line, or null.
export function findDependency(path: string, content: string, deps: string[]): LineMatch | null {
  if (deps.length === 0) return null;
  const name = path.split("/").pop() ?? "";
  if (name === "package.json" || name === "composer.json") {
    // Only real dependency keys: "react": "^19"
    return findFirstMatch(content, deps.map((d) => `"${d}":`));
  }
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const text = (lines[i] ?? "").toLowerCase();
    for (const d of deps) {
      const dep = d.toLowerCase();
      const at = text.indexOf(dep);
      if (at === -1) continue;
      const before = text[at - 1] ?? " ";
      const after = text[at + dep.length] ?? " ";
      // Whole name only: "redis" matches "redis==5" or `"redis"`, not "redis-commander-x".
      if (/[\s"'=:,[(]/.test(before) || at === 0) {
        if (/[\s"'=<>~!;,\])@]/.test(after) || at + dep.length === text.length) return snippetAt(lines, i);
      }
    }
  }
  return null;
}
