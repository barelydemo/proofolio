import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { BUTTON, CARD, IconTile, type IconName } from "@/components/app/ui";
import { requireConsentedUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Assessments | Proofolio" };

const PARTS: { icon: IconName; title: string; text: string }[] = [
  { icon: "code", title: "Your own code", text: "Questions about code you wrote" },
  { icon: "file", title: "Small code task", text: "Change a few lines and explain" },
  { icon: "users", title: "Human decision", text: "AI only suggests, a person decides" },
];

// The viva (Phase 4) and code task (Phase 7) are not built yet, so nothing here is clickable.
export default function AssessmentsPage() {
  return (
    <AppShell active="/assessments">
      <PageHeader title="Assessments" subtitle="Show that you understand the code behind your skills." accent="rays" />
      <Suspense fallback={<p className="mt-8 text-[#5F665E]">Loading...</p>}>
        <CandidateAssessments />
      </Suspense>
    </AppShell>
  );
}

// Reads the session (request data), so it sits behind <Suspense>.
async function CandidateAssessments() {
  const user = await requireConsentedUser();
  if (user.role !== "candidate") redirect("/dashboard");
  return (
    <>
      <section className={`${CARD} mt-8 p-6 sm:p-8`}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-serif text-[30px] leading-tight">Start a new assessment</h2>
          <span className="rounded-full bg-[#E6EDDC] px-3 py-1 text-sm font-medium text-[#2F432B]">Coming soon</span>
        </div>
        <p className="mt-2 text-lg text-[#555C54]">Soon you will be able to choose skills and get tested on them.</p>
        <ul className="mt-7 grid gap-6 md:grid-cols-3">
          {PARTS.map((p) => (
            <li key={p.title} className="flex items-center gap-4">
              <IconTile name={p.icon} />
              <div>
                <p className="font-medium">{p.title}</p>
                <p className="text-[15px] text-[#5F665E]">{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" disabled className={`${BUTTON} mt-8`}>
          Start assessment
        </button>
      </section>

      <section className="mt-9 border-t border-[#E3E4DC] pt-6">
        <h2 className="font-serif text-[30px]">Your assessments</h2>
        <p className={`${CARD} mt-4 px-6 py-10 text-center text-[#5F665E]`}>No assessments yet. Your results will show here.</p>
      </section>
    </>
  );
}
