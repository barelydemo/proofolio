import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireConsentedUser } from "@/lib/auth";
import { ProofMapView } from "./proof-map-view";

export const metadata = { title: "Proof map · Proofolio" };

export default function ProofMapPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-10 sm:px-6 sm:py-12">
      <Link href="/resume" className="text-sm text-[#4b524a] underline underline-offset-2">
        Back to resume
      </Link>
      <h1 className="mt-4 text-3xl font-semibold">Proof map</h1>
      <p className="mt-3 max-w-prose text-[#4b524a]">
        Every skill on your resume, with what we found in your code and why it got its colour. A skill is proven when it is
        found in your code and you explain it in the viva.
      </p>
      <Suspense fallback={<p className="mt-8 text-sm text-[#747b73]">Loading...</p>}>
        <CandidateGate />
      </Suspense>
    </main>
  );
}

// Reads the session (request data), so it sits behind <Suspense>.
async function CandidateGate() {
  const user = await requireConsentedUser();
  if (user.role !== "candidate") redirect("/dashboard");
  return <ProofMapView />;
}
