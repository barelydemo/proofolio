import { describe, expect, it } from "vitest";
import { isConfigFile, isSecretFile, shouldSkipPath } from "./files.js";

describe("isSecretFile", () => {
  it.each([".env", ".env.local", "backend/.env.production", "config/prod.env", "certs/server.pem", "deploy/key.key", "id_rsa", ".npmrc", "credentials.json", "secrets.yml", ".aws/credentials"])(
    "never reads %s",
    (p) => {
      expect(isSecretFile(p)).toBe(true);
      expect(shouldSkipPath(p)).toBe(true);
    },
  );

  it.each(["src/env.ts", "src/environment.js","README.md", "src/keys.ts"])("allows %s", (p) => {
    expect(isSecretFile(p)).toBe(false);
  });
});

describe("shouldSkipPath", () => {
  it.each(["node_modules/react/index.js", "web/dist/app.js", "vendor/lib.php", "build/out.js", "public/app.min.js", "package-lock.json", "logo.png", "web/.next/x.js"])(
    "skips %s",
    (p) => expect(shouldSkipPath(p)).toBe(true),
  );

  it.each(["src/index.ts", "package.json", "Dockerfile", ".github/workflows/ci.yml", "app/main.py"])("keeps %s", (p) =>
    expect(shouldSkipPath(p)).toBe(false),
  );
});

describe("isConfigFile", () => {
  it.each(["next.config.ts", "web/postcss.config.mjs", "eslint.config.mjs", ".eslintrc.json", ".prettierrc", "types/global.d.ts", "setup.py", "tests/conftest.py", "vite.config.js"])(
    "%s is config",
    (p) => expect(isConfigFile(p)).toBe(true),
  );
  it.each(["src/app/page.tsx", "src/config.ts", "app/main.py", "server.js", "src/configure.ts"])("%s is app source", (p) =>
    expect(isConfigFile(p)).toBe(false),
  );
});
