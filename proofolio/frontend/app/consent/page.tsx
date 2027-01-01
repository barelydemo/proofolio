import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Accent, WindowArt } from "@/components/app/art";
import { CARD, IconTile, type IconName } from "@/components/app/ui";
import { getCurrentUser } from "@/lib/auth";
import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Before you start | Proofolio" };

// If the meaning of this text changes, bump CONSENT_VERSION in lib/consent.ts.
const SECTIONS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "file",
    title: "What we store",
    text: "Your resume and the text we read from it, files and code from the public GitHub repos you connect (we only read, we never change anything), your typed and spoken viva answers with recordings and transcripts, demo videos, and any code you submit for a task.",
  },
  {
    icon: "users",
    title: "Who can see it",
    text: "An admin can see your full report: your resume, the evidence found, your answers, audio, video and the results. AI only suggests a score. A person makes the final decision.",
  },
  {
    icon: "sparkle",
    title: "AI processing",
    text: "To check your skills, your resume, code, answers, audio and video are sent to AI services (Groq and Gemini). We use their free tiers. Data sent to free-tier AI services may be used by the provider to improve their products.",
  },
];

export default function ConsentPage() {
  return (
    <AppShell active="/dashboard">
      <div className="grid flex-1 items-center gap-12 xl:grid-cols-[minmax(0,420px)_1fr]">
        <WindowArt className="hidden w-full xl:block" />
        <div>
          <div className="flex items-start gap-3">
            <h1 className="font-serif text-[38px] leading-tight tracking-[-0.02em] sm:text-[52px]">Before you start</h1>
            <Accent kind="rays" />
          </div>
          <p className="mt-2 max-w-[48rem] text-lg text-[#555C54] sm:text-xl">
            Proofolio checks the skills on your resume. To do that, we need to store and process some of your data.
            Please read this and give your consent.
          </p>

          <div className="mt-7 space-y-4">
            {SECTIONS.map((s) => (
              <section key={s.title} className={`${CARD} flex items-start gap-5 p-5 sm:items-center sm:gap-7 sm:px-6`}>
                <IconTile name={s.icon} className="size-14 rounded-full sm:size-[76px]" />
                <div>
                  <h2 className="text-xl font-semibold">{s.title}</h2>
                  <p className="mt-1 text-[#4B524A]">{s.text}</p>
                </div>
              </section>
            ))}
          </div>

          <Suspense fallback={<p className="mt-8">Loading...</p>}>
            <ConsentGate />
          </Suspense>
        </div>
      </div>
    </AppShell>
  );
}

// Reads the session (request data), so it sits behind <Suspense>.
async function ConsentGate() {
  const user = await getCurrentUser();
  if (user.role === "admin" || user.hasConsent) redirect("/dashboard");
  return <ConsentForm />;
}
