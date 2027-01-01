"use client";

import Link from "next/link";
import { BUTTON, BUTTON_OUTLINE, CARD, IconTile, type IconName } from "@/components/app/ui";
import { scanFinished, useCandidateStatus, type CandidateStatus } from "@/lib/use-candidate-status";

type Event = { icon: IconName; title: string; detail: string; at: string; href: string; action: string };

const skillCount = (n: number) => `${n} ${n === 1 ? "skill" : "skills"}`;

// The database keeps only the latest of each step, so there is at most one event per step.
function toEvents({ resume, skills, github, scan }: CandidateStatus): Event[] {
  const events: Event[] = [];
  if (resume) events.push({ icon: "file", title: "Resume uploaded", detail: resume.fileName, at: resume.at, href: "/resume", action: "View resume" });
  if (skills) events.push({ icon: "sparkle", title: "Skills found", detail: `${skillCount(skills.count)} on your resume`, at: skills.at, href: "/resume", action: "View skills" });
  if (github) events.push({ icon: "code", title: "GitHub connected", detail: `@${github.login}`, at: github.at, href: "/resume", action: "View GitHub" });
  if (scan?.at && scanFinished(scan)) {
    events.push({ icon: "layers", title: "Proof map generated", detail: `${skillCount(scan.count)} looked up`, at: scan.at, href: "/proof-map", action: "View proof map" });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

const monthOf = (iso: string) => new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date(iso));
const timeOf = (iso: string) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export function HistoryView() {
  const state = useCandidateStatus();

  if (state.kind === "loading") return <p role="status" className="mt-8 text-[#5F665E]">Loading your activity...</p>;
  if (state.kind === "error") {
    return (
      <p role="alert" className="mt-8 rounded-xl border border-[#F0D5D3] bg-[#F8EBEA] px-4 py-3 text-sm text-[#9B3A35]">
        Could not load your history. {state.message}
      </p>
    );
  }

  const events = toEvents(state.status);
  if (events.length === 0) {
    return (
      <div className={`${CARD} mt-8 flex flex-col items-center px-6 py-12 text-center`}>
        <h2 className="font-serif text-[26px]">Nothing here yet</h2>
        <p className="mt-1 text-[#5F665E]">Upload your resume to get started.</p>
        <Link href="/resume" className={`${BUTTON} mt-6`}>
          Upload resume
        </Link>
      </div>
    );
  }

  const months = new Map<string, Event[]>();
  for (const e of events) months.set(monthOf(e.at), [...(months.get(monthOf(e.at)) ?? []), e]);

  return (
    <div className="mt-8 border-t border-[#E3E4DC] pt-6">
      {[...months].map(([month, items]) => (
        <section key={month} className="mb-7">
          <h2 className="inline-block rounded-full bg-[#E6EDDC] px-5 py-1 font-medium">{month}</h2>
          <ol className="ml-2 mt-3 space-y-3 border-l-2 border-[#D3DDC6] pl-6">
            {items.map((e) => (
              <li key={e.title} className={`${CARD} relative flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3`}>
                <span aria-hidden="true" className="absolute -left-[34px] top-1/2 size-3.5 -translate-y-1/2 rounded-full border-2 border-[#71866A] bg-[#FCFAF8]" />
                <IconTile name={e.icon} />
                <div className="min-w-0 flex-1 basis-48">
                  <h3 className="text-lg font-medium">{e.title}</h3>
                  <p className="text-[#5F665E] wrap-anywhere">{e.detail}</p>
                </div>
                <time dateTime={e.at} className="text-[15px] text-[#4B524A] lg:w-56">
                  {timeOf(e.at)}
                </time>
                <Link href={e.href} className={`${BUTTON_OUTLINE} px-5 text-[15px] whitespace-nowrap lg:w-48`}>
                  {e.action} <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <p className="text-sm text-[#5F665E]">Only the latest of each step is kept. Older uploads and scans are replaced.</p>
    </div>
  );
}
