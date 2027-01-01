import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { requireConsentedUser } from "@/lib/auth";
import { HistoryView } from "./history-view";

export const metadata: Metadata = { title: "History | Proofolio" };

export default function HistoryPage() {
  return (
    <AppShell active="/history">
      <PageHeader title="History" subtitle="Your latest activity on Proofolio." accent="rays" />
      <Suspense fallback={<p className="mt-8 text-[#5F665E]">Loading...</p>}>
        <CandidateHistory />
      </Suspense>
    </AppShell>
  );
}

// Reads the session (request data), so it sits behind <Suspense>.
async function CandidateHistory() {
  const user = await requireConsentedUser();
  if (user.role !== "candidate") redirect("/dashboard");
  return <HistoryView />;
}
