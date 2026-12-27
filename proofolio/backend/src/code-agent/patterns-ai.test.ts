import { describe, expect, it } from "vitest";
import { AiUnavailableError, type GenerateJsonRequest, type GenerateJsonResult } from "../ai/index.js";
import { BATCH_SIZE, generatePatterns } from "./patterns-ai.js";

type Reply = (names: string[]) => unknown;

function fakeAi(reply: Reply, failOnCall?: number) {
  const prompts: string[][] = [];
  const generateJson = async <T,>(req: GenerateJsonRequest<T>): Promise<GenerateJsonResult<T>> => {
    const names = (JSON.parse(req.prompt) as { skills: string[] }).skills;
    prompts.push(names);
    if (failOnCall === prompts.length) throw new AiUnavailableError(1000);
    return { data: req.schema.parse(reply(names)), provider: "groq", model: "m" };
  };
  return { generateJson, prompts, log: () => {} };
}

const patternsFor = (names: string[]) => ({
  skills: names.map((n) => ({ skill: n, extensions: [".ts"], dependencies: [n.toLowerCase()], code_patterns: [`use${n}(`], files: [] })),
});

describe("generatePatterns", () => {
  it("sends only skill names and keeps valid plain-text patterns", async () => {
    const ai = fakeAi(() => ({
      skills: [
        { skill: "Kafka", extensions: ["java", ".exe"], dependencies: ["kafkajs"], code_patterns: ["new Kafka(", "x"], files: [] },
        { skill: "Not asked", code_patterns: ["abc"] },
      ],
    }));
    const out = await generatePatterns(["Kafka"], ai);
    expect(ai.prompts).toEqual([["Kafka"]]);
    expect(out).toEqual({ kafka: { extensions: [".java"], dependencies: ["kafkajs"], codePatterns: ["new Kafka("], files: [] } });
  });

  it("splits many skills into batches so every skill is asked", async () => {
    const names = Array.from({ length: 30 }, (_, i) => `Skill${i}`);
    const ai = fakeAi(patternsFor);
    const out = await generatePatterns(names, ai);
    expect(ai.prompts).toHaveLength(Math.ceil(30 / BATCH_SIZE));
    expect(ai.prompts.every((p) => p.length <= BATCH_SIZE)).toBe(true);
    expect(Object.keys(out)).toHaveLength(30);
  });

  it("a failed batch only affects its own skills", async () => {
    const names = Array.from({ length: 20 }, (_, i) => `Skill${i}`);
    const out = await generatePatterns(names, fakeAi(patternsFor, 1));
    expect(Object.keys(out)).toEqual(names.slice(BATCH_SIZE).map((n) => n.toLowerCase()));
  });

  it("marks skills with no code patterns as not visible in code (null)", async () => {
    const ai = fakeAi(() => ({ skills: [{ skill: "System Design", extensions: [], dependencies: [], code_patterns: [], files: [] }] }));
    expect(await generatePatterns(["System Design"], ai)).toEqual({ "system design": null });
  });

  it("tells the AI that databases, hosting and tools leave dependencies or config files", async () => {
    let system = "";
    const generateJson = async <T,>(req: GenerateJsonRequest<T>): Promise<GenerateJsonResult<T>> => {
      system = req.system ?? "";
      return { data: req.schema.parse({ skills: [] }), provider: "groq", model: "m" };
    };
    await generatePatterns(["MariaDB"], { generateJson, log: () => {} });
    expect(system).toMatch(/databases, hosting, cloud services and tools/i);
    expect(system).toMatch(/only for soft skills or pure concepts/i);
  });

  it("matches AI names ignoring case and spacing", async () => {
    const ai = fakeAi(() => ({ skills: [{ skill: "rest  apis", code_patterns: ["res.json("] }] }));
    expect(Object.keys(await generatePatterns(["REST APIs"], ai))).toEqual(["rest apis"]);
  });
});
