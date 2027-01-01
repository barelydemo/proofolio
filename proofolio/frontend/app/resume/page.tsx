import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { BUTTON_OUTLINE, Icon, TEXT_LINK } from "@/components/app/ui";
import { requireConsentedUser } from "@/lib/auth";
import { ResumeWorkspace } from "./resume-workspace";

export const metadata: Metadata = { title: "Resume & Skills | Proofolio" };

export default function ResumePage() {
  return (
    <AppShell active="/resume">
      <p className="mb-3">
        <span aria-hidden="true">← </span>
        <Link href="/dashboard" className={TEXT_LINK}>
          Back to dashboard
        </Link>
      </p>
      <PageHeader
        title="Upload your resume"
        subtitle="We read the text from your PDF to find the skills you claim. Upload a text-based PDF, not a scanned image."
      />
      <Suspense fallback={<p className="mt-8">Loading...</p>}>
        <CandidateGate />
      </Suspense>
    </AppShell>
  );
}

// Reads the session (request data), so it sits behind <Suspense>.
// Candidates without consent go to /consent; admins don't upload resumes.
async function CandidateGate() {
  const user = await requireConsentedUser();
  if (user.role !== "candidate") redirect("/dashboard");
  return (
    <>
      <ResumeWorkspace />
      <Link href="/proof-map" className={`${BUTTON_OUTLINE} mt-10 self-center px-14`}>
        <Icon name="bars" className="size-5" /> See your proof map <span aria-hidden="true">→</span>
      </Link>
    </>
  );
}
