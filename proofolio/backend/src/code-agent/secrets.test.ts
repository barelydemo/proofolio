import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONNECTION_STRING, maskSecrets, TOKEN_PATTERNS } from "./secrets.js";

// Fake keys are joined from parts at runtime, so no key-shaped literal is in the source.
// Secret scanners (e.g. GitHub push protection) then have nothing to flag.
const fake = (...parts: string[]) => parts.join("");
const AWS = fake("AKIA", "IOSFODNN7", "EXAMPLE");
const GHP = fake("ghp", "_", "aBcDeFgHiJkLmNoPqRsTuVwXyZ", "0123456789");
const GH_PAT = fake("github", "_pat_", "11ABCDEFG0123456789", "_abcdefghijklmnopqrstuvwxyz");
const STRIPE = fake("sk", "_live_", "51Habcdefghij", "klmnopqrstuv");
const GOOGLE = fake("AI", "zaSyD-", "abcdefghijklmnopqrstuvwxyz12345");
const GROQ = fake("gsk", "_", "abcdefghijklmnopqrstuvwxyz", "0123456789");
const OPENAI = fake("sk-", "proj-", "abcdefghijklmnopqrstuvwx");
const SUPABASE = fake("sb_", "secret_", "abcdefghijklmnop1234");
const SLACK = fake("xox", "b-", "123456789012-", "abcdefghijkl");
const JWT_BODY = fake("ey", "JzdWIiOiIxMjM0NTY3ODkwIn0");
const JWT = fake("ey", "JhbGciOiJIUzI1NiJ9", ".", JWT_BODY, ".", "dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U");

describe("maskSecrets", () => {
  it.each([
    ["AWS key", `const key = "${AWS}";`, AWS],
    ["GitHub token", `token: ${GHP}`, GHP],
    ["fine-grained PAT", GH_PAT, GH_PAT],
    ["Stripe key", `stripe(${STRIPE})`, STRIPE],
    ["Google key", `apiKey: '${GOOGLE}'`, GOOGLE],
    ["Groq key", `GROQ=${GROQ}`, GROQ],
    ["OpenAI key", `new OpenAI({ apiKey: '${OPENAI}' })`, OPENAI],
    ["Supabase secret", `createClient(url, "${SUPABASE}")`, SUPABASE],
    ["Slack token", SLACK, SLACK],
    ["JWT", `Bearer ${JWT}`, JWT_BODY],
  ])("masks %s", (_name, input, secret) => {
    const out = maskSecrets(input);
    expect(out).not.toContain(secret);
    expect(out).toContain("[secret]");
  });

  it("masks the password in connection strings but keeps the rest", () => {
    const out = maskSecrets(`const db = "${fake("postgres://admin:", "S3cr3tPass", "@db.example.com:5432/app")}";`);
    expect(out).not.toContain("S3cr3tPass");
    expect(out).toContain("postgres://admin:[secret]@db.example.com:5432/app");
    expect(maskSecrets(fake("mongodb+srv://me:", "hunter22", "@cluster0.x.mongodb.net"))).not.toContain("hunter22");
    expect(maskSecrets(fake("redis://:", "redispass", "@localhost:6379"))).not.toContain("redispass");
  });

  it("masks values assigned to secret-looking names", () => {
    const cases = [
      'password = "hunter2"',
      "DB_PASSWORD: 'mypw123'",
      'const apiKey = "abc123def456";',
      "client_secret=xyz987",
      '"auth_token": "t0ken-value"',
    ];
    for (const c of cases) {
      const out = maskSecrets(c);
      expect(out).toContain("[secret]");
      expect(out).not.toMatch(/hunter2|mypw123|abc123def456|xyz987|t0ken-value/);
    }
  });

  it("masks private key blocks", () => {
    const pem = fake("-----BEGIN RSA ", "PRIVATE KEY-----", "\nMIIEowIBAAKCAQEA\nabc\n", "-----END RSA ", "PRIVATE KEY-----");
    const out = maskSecrets(pem);
    expect(out).not.toContain("MIIEowIBAAKCAQEA");
    expect(out).toContain("[secret]");
  });

  it("leaves normal code unchanged", () => {
    const code = [
      'import { createClient } from "redis";',
      "const [cart, dispatch] = useReducer(cartReducer, []);",
      "const password = process.env.DB_PASSWORD;",
      "if (!token) return res.status(401).end();",
      "FROM node:22-alpine",
    ].join("\n");
    expect(maskSecrets(code)).toBe(code);
  });

  it("still masks broad auth names: BASIC_AUTH, AUTH_PASSWORD, auth", () => {
    const cases: [code: string, value: string][] = [
      ['BASIC_AUTH = "dXNlcjpwYXNzd29yZA=="', "dXNlcjpwYXNzd29yZA=="],
      ["AUTH_PASSWORD: 'hunter2x'", "hunter2x"],
      ['auth = "abc123def"', "abc123def"],
      ['const authToken = "tok-998877"', "tok-998877"],
      ['author_token = "zz-112233"', "zz-112233"],
      ['AUTH_KEY = "certs/server.pem"', "certs/server.pem"], // not a listed extension
      ['AUTH_FILE = "secret.json"', "secret.json"], // no folder: not clearly a path
    ];
    for (const [code, value] of cases) {
      const out = maskSecrets(code);
      expect(out, code).toContain("[secret]");
      expect(out, code).not.toContain(value);
    }
  });

  it("does not mask author names or file paths with a known extension", () => {
    for (const code of [
      'author = "Sagar Jain"',
      '"author": "Jane Doe"',
      "authors: 'A, B'",
      'package.author = "Someone"',
      'export const AUTH_FILE = "e2e/.auth/user.json";',
      "AUTH_CONFIG = './config/auth.ts'",
      'TOKEN_PATH = "/tmp/tokens/list.txt"',
      'AUTH_SCRIPT = "../scripts/auth.js"',
    ]) {
      expect(maskSecrets(code)).toBe(code);
    }
  });
});

describe("test files contain no real-looking secrets", () => {
  // Every test file in this folder, this one included: key-shaped literals would be flagged by
  // secret scanning and could be mistaken for leaked keys.
  const dir = dirname(fileURLToPath(import.meta.url));
  const files = readdirSync(dir).filter((f) => f.endsWith(".test.ts"));

  it.each(files)("%s", (file) => {
    const source = readFileSync(join(dir, file), "utf8");
    const found = [...TOKEN_PATTERNS, CONNECTION_STRING]
      .flatMap((re) => source.match(new RegExp(re.source, re.flags)) ?? [])
      .filter((m) => !m.includes("[secret]")); // expected outputs are already masked
    expect(found).toEqual([]);
  });
});
