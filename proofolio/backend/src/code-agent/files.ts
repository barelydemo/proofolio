// Which repo files the Code Agent may read. Files are only read as text; nothing is ever run.

const SKIP_DIRS = new Set([
  "node_modules", "vendor", "dist", "build", "out", ".next", ".nuxt", "coverage", "target",
  "bin", "obj", ".git", ".venv", "venv", "env", "__pycache__", ".idea", ".vscode", "bower_components",
]);

const LOCKFILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "poetry.lock", "Pipfile.lock",
  "composer.lock", "Gemfile.lock", "Cargo.lock", "go.sum",
]);

const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|svg|bmp|pdf|zip|gz|tgz|rar|7z|jar|war|exe|dll|so|dylib|wasm|mp3|mp4|mov|avi|woff2?|ttf|eot|otf|psd|sqlite|db|bin|class|pyc)$/i;

// Never read these, even if a skill pattern would match: they hold secrets, not skills.
export function isSecretFile(path: string): boolean {
  const name = path.split("/").pop() ?? "";
  return (
    /^\.env(\..*)?$/i.test(name) || // .env, .env.local, .env.production
    /\.env$/i.test(name) ||
    /\.(pem|key|p12|pfx|keystore|jks|crt|cer)$/i.test(name) ||
    /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i.test(name) ||
    /^(\.npmrc|\.pypirc|\.netrc|\.git-credentials|credentials(\.json)?|secrets?\.(json|ya?ml|toml))$/i.test(name) ||
    /(^|\/)\.aws\//.test(path)
  );
}

export function shouldSkipPath(path: string): boolean {
  const parts = path.split("/");
  const name = parts[parts.length - 1] ?? "";
  if (parts.slice(0, -1).some((p) => SKIP_DIRS.has(p))) return true;
  if (LOCKFILES.has(name)) return true;
  if (BINARY_EXT.test(name)) return true;
  if (/\.min\.(js|css)$/i.test(name) || /\.map$/i.test(name)) return true;
  return isSecretFile(path);
}

export const SOURCE_EXT = [
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py", ".go", ".java", ".kt", ".rb", ".php", ".cs",
  ".rs", ".cpp", ".cc", ".c", ".h", ".hpp", ".swift", ".vue", ".svelte", ".sql", ".dart", ".scala",
  ".sh", ".tf", ".yml", ".yaml", ".toml", ".gradle", ".prisma", ".graphql", ".gql", ".css", ".scss", ".html",
];

export const MANIFESTS = new Set([
  "package.json", "requirements.txt", "pyproject.toml", "Pipfile", "setup.py", "go.mod", "pom.xml",
  "build.gradle", "build.gradle.kts", "Cargo.toml", "Gemfile", "composer.json", "pubspec.yaml",
]);

export const extOf = (path: string) => {
  const name = path.split("/").pop() ?? "";
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i).toLowerCase() : "";
};

export const baseName = (path: string) => path.split("/").pop() ?? "";

const CONFIG_NAMES = new Set(["setup.py", "conftest.py", "gulpfile.js", "gruntfile.js", "next-env.d.ts"]);

// Tool setup files (bundler, linter, test runner, type declarations). They show a project was set up,
// not that the candidate wrote code in that language, so they are used only when nothing better exists.
export function isConfigFile(path: string): boolean {
  const name = baseName(path).toLowerCase();
  return (
    CONFIG_NAMES.has(name) ||
    /\.config\.[a-z0-9]+$/.test(name) || // next.config.ts, postcss.config.mjs, vite.config.js
    /^\.(eslintrc|prettierrc|babelrc|stylelintrc|swcrc)/.test(name) ||
    name.endsWith(".d.ts")
  );
}
