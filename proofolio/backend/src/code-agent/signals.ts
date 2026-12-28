// How to recognise a skill in code. All patterns are plain text (matched literally, not as regex).
import { findRoleCheck, findTailwindClasses, usageAfterImport, type LineMatch } from "./matcher.js";

export type SkillSignal = {
  /** Files with these extensions count as evidence of a language skill and are searched for codePatterns. */
  extensions?: string[];
  /** Package names in manifest files (package.json, requirements.txt, go.mod, ...): weak evidence. */
  dependencies?: string[];
  /** Text that shows real use in source code: strong evidence. */
  codePatterns?: string[];
  /** File names or path parts (e.g. "Dockerfile", ".github/workflows/") that are evidence on their own. */
  files?: string[];
  /** For language skills: a file with a matching extension is enough. */
  languageOnly?: boolean;
  /** Text that only shows the tool was set up (config, imports of a build plugin): yellow on its own. */
  setupPatterns?: string[];
  /** Built-in only (AI answers are data, never code): finds real use better than plain patterns. */
  findUsage?: (content: string, path: string) => LineMatch | null;
  /** The config file is itself the work (Dockerfile, CI workflow, vercel.json): it counts as green. */
  setupIsWork?: boolean;
  /** Path parts where this skill usually lives (e.g. "auth", "guard"): such files are read first. */
  pathHints?: string[];
};

const JS_TS = [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"];

const TAILWIND: SkillSignal = {
  extensions: [...JS_TS, ".css", ".html", ".vue", ".svelte"],
  dependencies: ["tailwindcss"],
  findUsage: findTailwindClasses,
  setupPatterns: ["@tailwind", "tailwindcss"],
  files: ["tailwind.config."],
};

// Imports are listed too: findFirstMatch uses them only when no usage line matches.
const NEXT: SkillSignal = {
  extensions: [...JS_TS],
  dependencies: ["next"],
  codePatterns: ['from "next/', "from 'next/", "NextResponse.", "NextRequest", "<Link href=", "usePathname(", "useSearchParams(", "export const metadata", "generateMetadata(", "revalidatePath(", "notFound()", '"use server"', "'use server'"],
  files: ["next.config."],
};

const NODE: SkillSignal = {
  extensions: [...JS_TS],
  codePatterns: ["process.env", "http.createServer(", "module.exports", "process.argv", "__dirname", "require(", 'from "node:', "from 'node:"],
  files: ["package.json"],
};

const REST_API: SkillSignal = {
  extensions: [...JS_TS, ".py", ".java", ".kt", ".go"],
  // Defining routes, not calling someone else's API with fetch().
  codePatterns: [
    "app.get(", "app.post(", "app.put(", "app.patch(", "app.delete(",
    "router.get(", "router.post(", "router.put(", "router.patch(", "router.delete(",
    "@app.get(", "@app.post(", "@app.put(", "@app.delete(", "@router.get(", "@router.post(", "@app.route(",
    "@Get(", "@Post(", "@Put(", "@Patch(", "@Delete(", "@RestController", "@GetMapping(", "@PostMapping(",
    "export async function GET(", "export async function POST(", "export function GET(",
    "http.HandleFunc(", "r.GET(", "e.GET(",
  ],
};

const BUILT_IN: Record<string, SkillSignal> = {
  javascript: { extensions: [".js", ".jsx", ".mjs", ".cjs"], languageOnly: true },
  typescript: { extensions: [".ts", ".tsx"], languageOnly: true, dependencies: ["typescript"] },
  python: { extensions: [".py"], languageOnly: true },
  java: { extensions: [".java"], languageOnly: true },
  go: { extensions: [".go"], languageOnly: true },
  golang: { extensions: [".go"], languageOnly: true },
  rust: { extensions: [".rs"], languageOnly: true },
  "c++": { extensions: [".cpp", ".cc", ".hpp"], languageOnly: true },
  "c#": { extensions: [".cs"], languageOnly: true },
  kotlin: { extensions: [".kt"], languageOnly: true },
  php: { extensions: [".php"], languageOnly: true },
  ruby: { extensions: [".rb"], languageOnly: true },
  swift: { extensions: [".swift"], languageOnly: true },
  dart: { extensions: [".dart"], languageOnly: true },
  sql: { extensions: [".sql"], languageOnly: true, codePatterns: ["SELECT ", "CREATE TABLE"] },

  react: { extensions: [...JS_TS], dependencies: ["react"], codePatterns: ['from "react"', "from 'react'", "useState(", "useEffect(", "useRef(", "useMemo(", "useCallback(", "useContext(", "useReducer(", "useTransition(", "useActionState("] },
  "next.js": NEXT,
  nextjs: NEXT,
  vue: { extensions: [".vue", ...JS_TS], dependencies: ["vue"], codePatterns: ['from "vue"', "from 'vue'", "<template>"] },
  angular: { extensions: [".ts"], dependencies: ["@angular/core"], codePatterns: ["@angular/core", "@Component("] },
  svelte: { extensions: [".svelte", ...JS_TS], dependencies: ["svelte"], codePatterns: ["<script"] },
  "node.js": NODE,
  nodejs: NODE,
  "rest apis": REST_API,
  express: { extensions: [...JS_TS], dependencies: ["express"], codePatterns: ["express()", "express.Router(", "router.get(", "router.post(", "app.listen(", "express.json(", 'from "express"', "require('express')", 'require("express")'] },
  nestjs: { extensions: [".ts"], dependencies: ["@nestjs/core"], codePatterns: ["@Controller(", "@Injectable(", "@Module(", "@Get(", "@Post(", "@UseGuards(", "@nestjs/"] },
  "tailwind css": TAILWIND,
  tailwind: TAILWIND,
  redux: { extensions: [...JS_TS], dependencies: ["redux", "@reduxjs/toolkit"], codePatterns: ["createSlice(", "configureStore(", "useSelector("] },
  graphql: { extensions: [...JS_TS, ".graphql", ".gql", ".py"], dependencies: ["graphql", "@apollo/client", "apollo-server", "graphene"], codePatterns: ["gql`", "type Query", "ApolloServer"] },
  jest: { extensions: [...JS_TS], dependencies: ["jest"], codePatterns: ["describe(", "expect("] },
  "socket.io": { extensions: [...JS_TS], dependencies: ["socket.io", "socket.io-client"], codePatterns: ["socket.io", "io.on(", "socket.emit("] },

  django: { extensions: [".py"], dependencies: ["django"], codePatterns: ["models.Model", "def get(self, request", "urlpatterns", "from django", "import django"] },
  flask: { extensions: [".py"], dependencies: ["flask"], codePatterns: ["@app.route(", "Flask(__name__)", "from flask import"] },
  fastapi: { extensions: [".py"], dependencies: ["fastapi"], codePatterns: ["@app.get(", "@app.post(", "@router.get(", "@router.post(", "APIRouter(", "FastAPI(", "from fastapi import"] },
  pandas: { extensions: [".py"], dependencies: ["pandas"], codePatterns: ["pd.DataFrame", "pd.read_csv(", "pd.read_excel(", "pd.concat(", "pd.merge(", "import pandas"] },
  numpy: { extensions: [".py"], dependencies: ["numpy"], codePatterns: ["np.array(", "np.zeros(", "np.ones(", "np.arange(", "np.linalg.", "np.mean(", "numpy.array(", "import numpy"] },
  pytorch: { extensions: [".py"], dependencies: ["torch"], codePatterns: ["nn.Module", "torch.tensor(", "torch.nn.", "torch.optim.", "torch.no_grad(", "import torch"] },
  tensorflow: { extensions: [".py"], dependencies: ["tensorflow"], codePatterns: ["tf.keras", "tf.constant(", "tf.Variable(", "keras.Sequential(", "import tensorflow"] },
  spring: { extensions: [".java", ".kt"], dependencies: ["spring-boot"], codePatterns: ["@RestController", "@GetMapping(", "@PostMapping(", "@SpringBootApplication", "org.springframework"] },
  "spring boot": { extensions: [".java", ".kt"], dependencies: ["spring-boot"], codePatterns: ["@RestController", "@GetMapping(", "@PostMapping(", "@SpringBootApplication", "org.springframework"] },

  postgresql: { extensions: [...JS_TS, ".py", ".go", ".java", ".sql", ".prisma", ".yml", ".yaml"], dependencies: ["pg", "postgres", "psycopg2", "psycopg2-binary", "asyncpg", "github.com/lib/pq", "github.com/jackc/pgx"], codePatterns: ['provider = "postgresql"', "postgres://", "postgresql://", 'from "pg"', "require('pg')", "psycopg2", "image: postgres", "asyncpg.connect(", "asyncpg.create_pool("], findUsage: usageAfterImport(['"pg"', "'pg'", '"postgres"', "'postgres'"], ["new Client(", "new Pool(", ".query(", "sql`"]) },
  mysql: { extensions: [...JS_TS, ".py", ".java", ".sql", ".yml", ".yaml"], dependencies: ["mysql", "mysql2", "pymysql", "mysqlclient"], codePatterns: ["mysql://", "image: mysql", "mysql.createConnection(", "mysql.createPool(", "mysql.connector.connect(", "pymysql.connect(", 'from "mysql2'] },
  mongodb: { extensions: [...JS_TS, ".py", ".yml", ".yaml"], dependencies: ["mongodb", "mongoose", "pymongo", "motor"], codePatterns: ["mongoose.connect(", "new MongoClient(", "mongodb://", "mongodb+srv://", "mongoose.Schema", "image: mongo"] },
  redis: { extensions: [...JS_TS, ".py", ".go", ".yml", ".yaml"], dependencies: ["redis", "ioredis", "@upstash/redis", "github.com/redis/go-redis"], // createClient( is also Supabase's: it counts only in files that import redis.
    codePatterns: ["new Redis(", "redis.Redis(", "Redis.fromEnv(", "redis.from_url(", "redis://", "image: redis"],
    findUsage: usageAfterImport(['"redis"', "'redis'", '"@redis/client"', "'@redis/client'"], ["createClient("]) },
  sqlite: { extensions: [...JS_TS, ".py"], dependencies: ["sqlite3", "better-sqlite3"], codePatterns: ["sqlite3.connect(", "new Database(", "new sqlite3.Database(", "sqlite3", "better-sqlite3"] },
  prisma: { extensions: [".prisma", ...JS_TS], dependencies: ["prisma", "@prisma/client"], codePatterns: ["new PrismaClient(", "datasource db"] },
  supabase: {
    extensions: [...JS_TS, ".py"],
    dependencies: ["@supabase/supabase-js", "@supabase/ssr", "supabase"],
    // createClient( is also Redis's: client factories count only in files that import Supabase.
    codePatterns: ["supabase.from(", "supabase.auth.", "supabase.storage.", "supabase.rpc(", "@supabase/"],
    findUsage: usageAfterImport(["@supabase/", "from supabase import", "import supabase"], ["createClient(", "createServerClient(", "createBrowserClient(", "create_client("]),
  },
  firebase: { extensions: [...JS_TS], dependencies: ["firebase", "firebase-admin"], codePatterns: ["initializeApp(", "firebase/"] },

  mariadb: { extensions: [...JS_TS, ".py", ".java", ".sql", ".yml", ".yaml"], dependencies: ["mariadb"], codePatterns: ["mariadb://", "image: mariadb", 'from "mariadb"', "from 'mariadb'", "require('mariadb')", 'require("mariadb")', "import mariadb", "mariadb.createPool(", "mariadb.createConnection(", "mariadb.connect("] },

  rbac: {
    extensions: [...JS_TS, ".py", ".go", ".java", ".kt", ".cs", ".rb", ".php"],
    dependencies: ["casbin", "accesscontrol", "@casl/ability", "django-guardian", "django-role-permissions"],
    findUsage: findRoleCheck,
    codePatterns: ["newEnforcer(", "defineAbility("],
    pathHints: ["auth", "guard", "role", "permission", "policy", "policies", "middleware", "consent", "admin", "access", "acl"],
  },

  // Deployment and infra: the config file is the work.
  docker: { files: ["Dockerfile", "docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"], codePatterns: ["FROM ", "services:"], setupIsWork: true },
  kubernetes: { extensions: [".yml", ".yaml"], codePatterns: ["apiVersion: apps/v1", "kind: Deployment", "kind: Service"], setupIsWork: true },
  "github actions": { files: [".github/workflows/"], codePatterns: ["runs-on:", "uses: actions/"], setupIsWork: true },
  "ci/cd": { files: [".github/workflows/", ".gitlab-ci.yml", "Jenkinsfile"], codePatterns: ["runs-on:", "stages:", "pipeline"], setupIsWork: true },
  nginx: { files: ["nginx.conf", "nginx/"], codePatterns: ["server {", "proxy_pass"], setupIsWork: true },
  vercel: { extensions: [...JS_TS], dependencies: ["vercel", "@vercel/analytics", "@vercel/speed-insights", "@vercel/og", "@vercel/postgres", "@vercel/kv", "@vercel/blob"], codePatterns: ["<Analytics", "<SpeedInsights", "@vercel/"], files: ["vercel.json"], setupIsWork: true },
  netlify: { extensions: [...JS_TS], dependencies: ["netlify-cli", "@netlify/functions"], codePatterns: ["export const handler: Handler", "getStore(", "@netlify/"], files: ["netlify.toml"], setupIsWork: true },
  heroku: { files: ["Procfile", "heroku.yml"], setupIsWork: true },
  railway: { files: ["railway.toml", "railway.json"], setupIsWork: true },
  render: { files: ["render.yaml"], setupIsWork: true },
  "fly.io": { files: ["fly.toml"], setupIsWork: true },
  cloudflare: { extensions: [...JS_TS], dependencies: ["wrangler", "@cloudflare/workers-types"], codePatterns: ["ExportedHandler", "extends DurableObject", "caches.default", "@cloudflare/"], files: ["wrangler.toml", "wrangler.json", "wrangler.jsonc"], setupIsWork: true },
  postman: { files: ["*.postman_collection.json"], setupIsWork: true },
  gcp: { extensions: [...JS_TS, ".py", ".go", ".java"], dependencies: ["@google-cloud/storage", "@google-cloud/firestore", "@google-cloud/pubsub", "google-cloud-storage", "google-cloud-firestore"], codePatterns: ["new Storage(", "new Firestore(", "new PubSub(", "new BigQuery(", "storage.Client(", "firestore.Client(", "bigquery.Client(", "@google-cloud/", "from google.cloud"] },
  azure: { extensions: [...JS_TS, ".py", ".cs", ".java"], dependencies: ["@azure/identity", "@azure/storage-blob", "azure-identity", "azure-storage-blob"], codePatterns: ["BlobServiceClient.", "new BlobServiceClient(", "DefaultAzureCredential(", "new CosmosClient(", "@azure/", "from azure.", "Azure."] },
  aws: { extensions: [...JS_TS, ".py", ".tf", ".yml", ".yaml"], dependencies: ["aws-sdk", "@aws-sdk/client-s3", "boto3", "aws-cdk-lib"], codePatterns: ["new S3Client(", "new DynamoDBClient(", "new AWS.", "boto3.client(", "boto3.resource(", 'provider "aws"', "AWS::", "@aws-sdk/", "aws-sdk", "boto3"] },
  terraform: { extensions: [".tf"], codePatterns: ["resource \"", "provider \""], setupIsWork: true },
  git: { files: [".gitignore"], setupIsWork: true },

  html: { extensions: [".html", ".jsx", ".tsx", ".vue", ".svelte"], codePatterns: ["<!DOCTYPE html", "<html", "<div", "<section"] },
  css: { extensions: [".css", ".scss"], languageOnly: true },
  zod: { extensions: [...JS_TS], dependencies: ["zod"], codePatterns: ["z.object(", ".safeParse(", "z.string(", "z.enum(", 'from "zod"', "from 'zod'"] },
  "tanstack query": { extensions: [...JS_TS], dependencies: ["@tanstack/react-query", "react-query"], codePatterns: ["@tanstack/react-query", "useQuery(", "useMutation(", "QueryClient("] },
  jwt: { extensions: [...JS_TS, ".py", ".go", ".java"], dependencies: ["jsonwebtoken", "jose", "pyjwt", "jwt", "github.com/golang-jwt/jwt"], // Not "Bearer ": that is also how API keys are sent.
    codePatterns: ["jwt.sign(", "jwt.verify(", "jwtVerify(", "new SignJWT(", "jwtDecode(", "jwtService.sign", "JwtService", "jwt.encode(", "jwt.decode("] },
  bullmq: { extensions: [...JS_TS], dependencies: ["bullmq"], codePatterns: ['from "bullmq"', "from 'bullmq'", "new Queue(", "new Worker("] },
  mongoose: { extensions: [...JS_TS], dependencies: ["mongoose"], codePatterns: ["mongoose.connect(", "mongoose.Schema", "new Schema(", "mongoose.model("] },
  drizzle: { extensions: [...JS_TS], dependencies: ["drizzle-orm", "drizzle-kit"], codePatterns: ["drizzle-orm", "pgTable(", "drizzle("], files: ["drizzle.config."] },
  pgvector: { extensions: [...JS_TS, ".py", ".sql"], dependencies: ["pgvector"], codePatterns: ["create extension vector", "CREATE EXTENSION vector", "vector(", "<=>"] },
  websockets: { extensions: [...JS_TS, ".py", ".go"], dependencies: ["ws", "socket.io", "socket.io-client", "websockets", "github.com/gorilla/websocket"], codePatterns: ["new WebSocket(", "WebSocketServer", "ws.on(", "io.on(", "websockets.serve("] },
  vitest: { extensions: [...JS_TS], dependencies: ["vitest"], codePatterns: ["vi.fn(", "vi.mock(", "vi.spyOn(", 'from "vitest"', "from 'vitest'"], files: ["vitest.config."] },
  playwright: { extensions: [...JS_TS, ".py"], dependencies: ["@playwright/test", "playwright"], codePatterns: ["page.goto(", "expect(page)", "page.getBy", "@playwright/test", "from playwright"], files: ["playwright.config."] },
};

// Other common spellings of the same skill.
const ALIASES: Record<string, string> = {
  js: "javascript",
  es6: "javascript",
  ts: "typescript",
  py: "python",
  "c plus plus": "c++",
  cpp: "c++",
  csharp: "c#",
  react: "react",
  reactjs: "react",
  "react.js": "react",
  "next js": "next.js",
  "node js": "node.js",
  node: "node.js",
  expressjs: "express",
  "express.js": "express",
  "vue.js": "vue",
  vuejs: "vue",
  "nest.js": "nestjs",
  "angular.js": "angular",
  angularjs: "angular",
  postgres: "postgresql",
  "postgre sql": "postgresql",
  psql: "postgresql",
  mongo: "mongodb",
  "mongo db": "mongodb",
  html5: "html",
  css3: "css",
  "react query": "tanstack query",
  "react-query": "tanstack query",
  "tanstack react query": "tanstack query",
  "@tanstack/react-query": "tanstack query",
  "json web token": "jwt",
  "json web tokens": "jwt",
  "jwt authentication": "jwt",
  "jwt auth": "jwt",
  bull: "bullmq",
  "drizzle orm": "drizzle",
  websocket: "websockets",
  "web sockets": "websockets",
  "web socket": "websockets",
  ws: "websockets",
  k8s: "kubernetes",
  "amazon web services": "aws",
  "github action": "github actions",
  "ci cd": "ci/cd",
  "tailwindcss": "tailwind css",
  "redux toolkit": "redux",
  torch: "pytorch",
  "socket io": "socket.io",
  "maria db": "mariadb",
  fly: "fly.io",
  flyio: "fly.io",
  "cloudflare workers": "cloudflare",
  "cloudflare pages": "cloudflare",
  "google cloud": "gcp",
  "google cloud platform": "gcp",
  "microsoft azure": "azure",
  "render.com": "render",
  "rest api": "rest apis",
  "restful api": "rest apis",
  "restful apis": "rest apis",
  "rest": "rest apis",
  "restful": "rest apis",
  "role based access control": "rbac",
  "role-based access control": "rbac",
  "role based access": "rbac",
  "role-based access": "rbac",
  "role based authorization": "rbac",
  "role-based authorization": "rbac",
};

export function normalizeSkillName(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ") // "JavaScript (ES6)" -> "javascript"
    .replace(/\s+/g, " ")
    .trim();
}

// Looks up a skill by name, trying aliases and common suffixes ("React.js", "Express JS", "HTML5", "Python 3").
export function builtInSignal(skill: string): SkillSignal | undefined {
  const name = normalizeSkillName(skill);
  const candidates = [
    name,
    name.replace(/[\s.]?js$/, ""), // react.js, express js, nodejs -> react, express, node
    name.replace(/\s?\d+(\.\d+)*$/, ""), // html5, css3, python 3 -> html, css, python
  ];
  for (const c of candidates) {
    const key = BUILT_IN[c] ? c : ALIASES[c];
    if (key && BUILT_IN[key]) return BUILT_IN[key];
  }
  return undefined;
}

// Backup when the AI says a skill is not visible in code: look for a package or a config file
// with the skill's own name (e.g. "turso" in package.json, turso.toml). Only single-word names,
// so soft skills like "System Design" are never searched. This alone can only give yellow.
export function nameOnlySignal(skill: string): SkillSignal | null {
  const name = normalizeSkillName(skill);
  if (!/^[a-z0-9][a-z0-9.+-]{2,39}$/.test(name)) return null;
  return { extensions: [], dependencies: [name], files: ["json", "toml", "yaml", "yml"].map((e) => `${name}.${e}`) };
}

/** Read-only view of the built-in list, for tests. */
export const BUILT_IN_SIGNALS: Readonly<Record<string, Readonly<SkillSignal>>> = BUILT_IN;
