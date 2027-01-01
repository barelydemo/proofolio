import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { requireConsentedUser } from "@/lib/auth";
import { ProofMapView } from "./proof-map-view";

export const metadata: Metadata = { title: "Proof map | Proofolio" };

export default function ProofMapPage() {
  return (
    <AppShell active="/proof-map">
      <PageHeader
        title="Proof map"
        subtitle="Every skill from your resume, the evidence we found in your code, and why it got its colour."
        accent="leaf"
      />
      <Suspense fallback={<p className="mt-8 text-[#5F665E]">Loading...</p>}>
        <CandidateGate />
      </Suspense>
    </AppShell>
  );
}

// Reads the session (request data), so it sits behind <Suspense>.
async function CandidateGate() {
  const user = await requireConsentedUser();
  if (user.role !== "candidate") redirect("/dashboard");
  return <ProofMapView />;
}
