import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { CARD, Icon, IconTile, type IconName } from "@/components/app/ui";
import { requireConsentedUser } from "@/lib/auth";
import { DashboardStatus } from "./dashboard-status";

export const metadata: Metadata = { title: "Dashboard | Proofolio" };

const SUBTITLE = "Let’s verify your skills and build your Proofolio.";

export default function DashboardPage() {
  return (
    <AppShell active="/dashboard">
      <Suspense fallback={<PageHeader title="Welcome back." subtitle={SUBTITLE} accent="leaf" />}>
        <UserDashboard />
      </Suspense>
    </AppShell>
  );
}

// Reads the session cookie (request data), so it must sit behind <Suspense>.
// Candidates without consent are sent to /consent; admins skip it.
async function UserDashboard() {
  const user = await requireConsentedUser();
  const firstName = user.name?.split(/\s+/)[0];
  const title = firstName ? `Welcome back, ${firstName}.` : "Welcome back.";

  if (user.role !== "candidate") {
    return (
      <>
        <PageHeader title={title} subtitle="You are logged in as an admin." accent="leaf" />
        <p className={`${CARD} mt-8 p-6`}>There is nothing to do here yet. Resume and proof map pages are for candidates.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader title={title} subtitle={SUBTITLE} accent="leaf" />
      <DashboardStatus />
      <HowItWorks />
    </>
  );
}

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: "file", title: "1. Upload", text: "Share your resume and connect your GitHub." },
  { icon: "code", title: "2. Verify", text: "We find real evidence in your code and projects." },
  { icon: "sparkle", title: "3. Get your Proofolio", text: "A skill-wise report backed by your own work." },
];

function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="mt-8 border-t border-[#E3E4DC] pt-5">
      <h2 id="how-title" className="font-serif text-[26px]">
        How it works
      </h2>
      <ol className="mt-4 grid gap-6 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex items-center gap-5">
            <IconTile name={s.icon} className="size-16" />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-medium">{s.title}</h3>
              <p className="mt-0.5 max-w-[15rem] text-[15px] text-[#5F665E]">{s.text}</p>
            </div>
            {i < STEPS.length - 1 && <Icon name="chevronRight" className="hidden size-5 text-[#5F665E] md:block" />}
          </li>
        ))}
      </ol>
    </section>
  );
}
