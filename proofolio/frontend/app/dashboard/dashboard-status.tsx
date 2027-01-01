"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { VerifiedArt } from "@/components/app/art";
import { BUTTON, CARD, Icon, IconTile, type IconName } from "@/components/app/ui";
import { scanFinished, useCandidateStatus, type CandidateStatus, type StatusState } from "@/lib/use-candidate-status";

const SCAN_LABEL = { running: "In progress", done: "Generated", partial: "Generated", failed: "Scan failed" } as const;

export function DashboardStatus() {
  const state = useCandidateStatus();

  const show = (read: (s: CandidateStatus) => { text: string; done: boolean }) => {
    if (state.kind === "ready") {
      const { text, done } = read(state.status);
      return <Status done={done}>{text}</Status>;
    }
    return <span className="text-[#5F665E]">{state.kind === "loading" ? "Checking..." : "Not available"}</span>;
  };

  return (
    <>
      {state.kind === "error" && (
        <p role="alert" className="mt-6 rounded-xl border border-[#F0D5D3] bg-[#F8EBEA] px-4 py-3 text-sm text-[#9B3A35]">
          Could not load your progress. {state.message}
        </p>
      )}

      <ul className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatusCard icon="user" title="Account">
          <span className="inline-block rounded-full bg-[#E6EDDC] px-3 py-0.5 font-medium">Candidate</span>
        </StatusCard>
        <StatusCard icon="file" title="Resume">
          {show((s) => ({ done: s.resume !== null, text: s.resume ? "Uploaded" : "Not uploaded" }))}
        </StatusCard>
        <StatusCard icon="code" title="GitHub">
          {show((s) => ({ done: s.github !== null, text: s.github ? `@${s.github.login}` : "Not connected" }))}
        </StatusCard>
        <StatusCard icon="bars" title="Proof map">
          {show((s) => ({ done: scanFinished(s.scan), text: s.scan ? SCAN_LABEL[s.scan.status] : "Not generated" }))}
        </StatusCard>
      </ul>

      <div className="mt-7 grid gap-6 xl:grid-cols-[1.45fr_1fr]">
        <StartCard state={state} />
        <Progress state={state} />
      </div>
    </>
  );
}

function StatusCard({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <li className={`${CARD} flex min-w-0 items-center gap-5 p-4`}>
      <IconTile name={icon} />
      <div className="min-w-0">
        <p className="text-[15px]">{title}</p>
        <div className="mt-1 truncate">{children}</div>
      </div>
    </li>
  );
}

function Status({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${done ? "bg-[#496344]" : "bg-[#B4C09F]"}`} />
      <span className="truncate">{children}</span>
    </span>
  );
}

function StartCard({ state }: { state: StatusState }) {
  const status = state.kind === "ready" ? state.status : null;
  const finished = status !== null && scanFinished(status.scan);
  const started = status !== null && (status.resume !== null || status.github !== null);
  return (
    <section className="flex items-center justify-between gap-4 overflow-hidden rounded-[22px] bg-[#F2F4EC] p-7 sm:p-10">
      <div className="max-w-[24rem]">
        <h2 className="font-serif text-[34px] leading-[1.15] tracking-[-0.02em] text-[#233A20] sm:text-[42px]">
          Get your
          <br />
          skills verified
        </h2>
        <p className="mt-4 text-[17px] text-[#3F463E]">
          Upload your resume, connect your GitHub and see a proof-backed view of your skills.
        </p>
        <Link href={finished ? "/proof-map" : "/resume"} className={`${BUTTON} mt-6`}>
          {finished ? "See your proof map" : started ? "Continue" : "Start now"} <span aria-hidden="true">→</span>
        </Link>
      </div>
      <VerifiedArt className="hidden w-[330px] min-w-0 shrink sm:block" />
    </section>
  );
}

function Progress({ state }: { state: StatusState }) {
  const s = state.kind === "ready" ? state.status : null;
  const steps = [
    // This page is only shown after consent.
    { label: "Give consent", done: true },
    { label: "Upload resume", done: s?.resume != null },
    { label: "Find your skills", done: s?.skills != null },
    { label: "Connect GitHub", done: s?.github != null },
    { label: "Generate proof map", done: s !== null && scanFinished(s.scan) },
  ];
  const percent = (steps.filter((x) => x.done).length / steps.length) * 100;
  const next = s ? steps.findIndex((x) => !x.done) : -1;

  return (
    <section aria-labelledby="progress-title" className={`${CARD} p-7`}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="progress-title" className="font-serif text-[26px]">
          Your progress
        </h2>
        {s && (
          <p className="text-[15px] text-[#5F665E]">
            <strong className="font-medium text-[#242824]">{percent}%</strong> complete
          </p>
        )}
      </div>
      <div aria-hidden="true" className="mt-4 h-2.5 overflow-hidden rounded-full bg-[#E4E5DE]">
        <div className="h-full rounded-full bg-[#496344] transition-[width] motion-reduce:transition-none" style={{ width: s ? `${percent}%` : 0 }} />
      </div>
      <ol className="mt-5">
        {steps.map((step, i) => (
          <li key={step.label} aria-current={i === next ? "step" : undefined} className="relative flex items-center gap-5 pb-3.5 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden="true" className="absolute left-[11px] top-6 h-[calc(100%-22px)] w-px bg-[#CDD3C4]" />}
            <span
              aria-hidden="true"
              className={`flex size-[23px] shrink-0 items-center justify-center rounded-full border-2 ${
                s && step.done ? "border-[#496344] bg-[#496344] text-white" : i === next ? "border-[#496344]" : "border-[#CDD3C4]"
              }`}
            >
              {s && step.done && <Icon name="check" className="size-3.5" />}
            </span>
            <span className={i === next ? "font-medium" : "text-[#4B524A]"}>
              {step.label}
              {s && step.done && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
