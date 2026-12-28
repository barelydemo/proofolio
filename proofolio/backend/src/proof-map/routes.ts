import { Router } from "express";
import { z } from "zod";
import { getAuth, requireAuth } from "../auth.js";
import { COLUMNS, effectiveStatus, rowSchema } from "../code-agent/routes.js";
import { requireConsent } from "../consent.js";
import { buildProofMap } from "./build.js";

const claimsSchema = z.object({
  skills: z.array(z.object({ name: z.string(), category: z.string(), quote: z.string() })),
  updated_at: z.string(),
});

export const proofMapRouter = Router();

// The proof map for the logged-in candidate: claims joined with the latest code scan.
// Viva results come in Phase 4; until then nothing can be green.
proofMapRouter.get("/", requireAuth, requireConsent, async (_req, res) => {
  const { user, supabase } = getAuth(res);
  const [claimsRes, evRes] = await Promise.all([
    supabase.from("resume_claims").select("skills, updated_at").eq("user_id", user.id).maybeSingle(),
    supabase.from("code_evidence").select(COLUMNS).eq("user_id", user.id).maybeSingle(),
  ]);
  if (claimsRes.error || evRes.error) {
    console.error("GET /proof-map failed:", claimsRes.error?.message ?? evRes.error?.message);
    res.status(500).json({ error: "Could not load the proof map" });
    return;
  }

  const claims = claimsSchema.safeParse(claimsRes.data);
  if (!claims.success) {
    res.status(404).json({ error: "No skills found yet. Upload your resume and find your skills first." });
    return;
  }

  const row = rowSchema.safeParse(evRes.data);
  const scan = row.success
    ? {
        ...effectiveStatus(user.id, row.data),
        results: row.data.results,
        claims_updated_at: row.data.claims_updated_at,
        started_at: row.data.started_at,
        finished_at: row.data.finished_at,
      }
    : null;

  res.json(buildProofMap({ claims: claims.data, scan, viva: null }));
});
