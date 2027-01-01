"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { CARD, FOCUS, GithubMark, Icon } from "@/components/app/ui";
import { GROUP_VIEW, GROUPS, REASON_TEXT, groupOf, labelFor, type Group, type ProofMap, type ProofSkill } from "./proof-map-data";
import { swatchStyle } from "./swatch";

const KIND_LABEL = { code: "Code", file: "File", dependency: "Dependency" } as const;
const CONTROL = "h-12 rounded-xl border border-[#CDD3C4] bg-white outline-none focus:border-[#496344] focus:ring-1 focus:ring-[#496344]";

type Props = { skills: ProofSkill[]; counts: ProofMap["counts"] };

// Skill list on the left, the chosen skill on the right (below the list on small screens).
export function SkillBrowser({ skills, counts }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Group | "all">("all");
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);

  // A rescan can empty the chosen group; then show everything again.
  const activeFilter = filter !== "all" && counts[filter] === 0 ? "all" : filter;
  const q = query.trim().toLowerCase();
  const shown = skills.filter(
    (s) => (activeFilter === "all" || groupOf(s) === activeFilter) && s.name.toLowerCase().includes(q),
  );
  const selected = shown.find((s) => s.name === selectedName) ?? shown[0];

  function select(name: string) {
    setSelectedName(name);
    // Small screens: the details are below the list, so move there.
    if (!window.matchMedia("(min-width: 1280px)").matches) detailRef.current?.focus();
  }

  return (
    <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1.05fr_1fr]">
      <section aria-label="Skills" className={`${CARD} min-w-0 p-3 sm:p-4`}>
        <div className="flex flex-wrap gap-3">
          <label className="relative min-w-0 flex-1 basis-52">
            <span className="sr-only">Search skills</span>
            <Icon name="search" className="pointer-events-none absolute left-3.5 top-3 size-6 text-[#555C54]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search skills..."
              className={`${CONTROL} w-full pl-12 pr-3 placeholder:text-[#6A7169]`}
            />
          </label>
          <select
            aria-label="Filter skills"
            value={activeFilter}
            onChange={(e) => setFilter(GROUPS.find((g) => g === e.target.value) ?? "all")}
            className={`${CONTROL} max-w-full cursor-pointer px-3`}
          >
            <option value="all">All skills ({counts.total})</option>
            {GROUPS.filter((g) => counts[g] > 0).map((g) => (
              <option key={g} value={g}>
                {GROUP_VIEW[g].label} ({counts[g]})
              </option>
            ))}
          </select>
        </div>

        {shown.length === 0 && (
          <p role="status" className="px-3 py-10 text-center text-[#5F665E]">
            No skills match your search.
          </p>
        )}
        <ul className="mt-3 divide-y divide-[#E3E4DC]">
          {shown.map((s) => (
            <SkillRow key={s.name} skill={s} selected={s === selected} onSelect={() => select(s.name)} />
          ))}
        </ul>
      </section>

      {selected && (
        <section
          ref={detailRef}
          tabIndex={-1}
          aria-label="Skill details"
          data-testid="skill-detail"
          className={`${CARD} min-w-0 scroll-mt-4 p-5 outline-none sm:p-6`}
        >
          <SkillDetail key={selected.name} skill={selected} />
        </section>
      )}
    </div>
  );
}

function Badge({ skill }: { skill: ProofSkill }) {
  const g = groupOf(skill);
  const v = GROUP_VIEW[g];
  return (
    <span
      data-testid="badge"
      className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium"
      style={{ color: v.fg, backgroundColor: v.tint }}
    >
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={swatchStyle(g)} />
      {labelFor(skill)}
    </span>
  );
}

const pieces = (n: number) => (n === 0 ? "No evidence" : `${n} ${n === 1 ? "piece" : "pieces"} of evidence`);

function SkillRow({ skill, selected, onSelect }: { skill: ProofSkill; selected: boolean; onSelect: () => void }) {
  return (
    <li data-testid="proof-row" data-group={groupOf(skill)}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={`grid min-h-14 w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 rounded-xl px-3 py-2.5 text-left transition-colors sm:grid-cols-[1fr_1.5fr_9.5rem_auto] ${FOCUS} ${
          selected ? "bg-[#E9EEDF]" : "hover:bg-[#F4F6EF]"
        }`}
      >
        <span data-testid="skill-name" className="text-[17px] font-semibold wrap-anywhere">
          {skill.name}
        </span>
        <span className="col-start-1 sm:col-start-auto">
          <Badge skill={skill} />
        </span>
        <span className="col-start-1 text-[15px] text-[#555C54] sm:col-start-auto">{pieces(skill.evidence.length)}</span>
        <Icon name="chevronRight" className="col-start-2 row-span-3 row-start-1 size-5 sm:col-start-auto sm:row-span-1 sm:row-start-auto" />
      </button>
    </li>
  );
}

const TABS = ["evidence", "why"] as const;
type Tab = (typeof TABS)[number];

function SkillDetail({ skill }: { skill: ProofSkill }) {
  const [tab, setTab] = useState<Tab>("evidence");
  const id = useId();
  const n = skill.evidence.length;

  // Two tabs: either arrow key moves to the other one.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next: Tab = tab === "evidence" ? "why" : "evidence";
    setTab(next);
    document.getElementById(`${id}-${next}`)?.focus();
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-serif text-[32px] leading-tight wrap-anywhere">{skill.name}</h2>
        <Badge skill={skill} />
      </div>
      <p className="mt-2 text-[#555C54]">{REASON_TEXT[skill.reasonCode]}</p>

      <div role="tablist" aria-label={`Details for ${skill.name}`} onKeyDown={onKeyDown} className="mt-4 flex border-b border-[#E3E4DC]">
        {TABS.map((t) => (
          <button
            key={t}
            id={`${id}-${t}`}
            type="button"
            role="tab"
            aria-selected={tab === t}
            aria-controls={`${id}-panel`}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            className={`-mb-px min-h-12 cursor-pointer border-b-[3px] px-5 font-medium ${FOCUS} ${
              tab === t ? "border-[#496344] text-[#2F4A2A]" : "border-transparent text-[#4B524A] hover:text-[#242824]"
            }`}
          >
            {t === "evidence" ? `Evidence (${n})` : "Why this rating"}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="mt-4">
        {tab === "why" ? (
          <dl className="space-y-4">
            <div>
              <dt className="font-medium">{labelFor(skill)}</dt>
              <dd className="mt-1 text-[#555C54]">{REASON_TEXT[skill.reasonCode]}</dd>
            </div>
            <div>
              <dt className="font-medium">On your resume</dt>
              <dd className="mt-1 text-[#555C54] wrap-anywhere">
                <q>{skill.quote}</q>
              </dd>
            </div>
          </dl>
        ) : n === 0 ? (
          <p className="rounded-xl bg-[#F4F6EF] px-4 py-6 text-center text-[#555C54]">No code to show for this skill.</p>
        ) : (
          <ul className="space-y-3">
            {skill.evidence.map((e) => (
              <EvidenceCard key={`${e.repo}/${e.path}:${e.lineStart}`} evidence={e} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function EvidenceCard({ evidence: e }: { evidence: ProofSkill["evidence"][number] }) {
  return (
    <li className="min-w-0 rounded-2xl border border-[#E3E4DC] bg-white p-3">
      <div className="flex items-center gap-3">
        <GithubMark className="size-7" />
        <a
          href={e.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${e.repo}/${e.path}, lines ${e.lineStart}–${e.lineEnd} (opens GitHub in a new tab)`}
          className={`group flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md ${FOCUS}`}
        >
          <span className="min-w-0 flex-1">
            <span className="block font-medium wrap-anywhere group-hover:underline">{e.repo}</span>
            <span className="block text-sm text-[#555C54] wrap-anywhere">{e.path}</span>
          </span>
          <span className="rounded-full bg-[#EAF0E2] px-3 py-0.5 text-sm font-medium text-[#2F4A2A]">{KIND_LABEL[e.kind]}</span>
          <Icon name="external" className="size-5" />
        </a>
      </div>
      <pre className="mt-2 overflow-x-auto rounded-xl bg-[#F7F7F2] p-3 font-mono text-[13px] leading-relaxed">
        <code>
          {e.snippet.split("\n").map((line, i) => (
            <span key={i} className="block">
              <span aria-hidden="true" className="mr-4 inline-block w-8 text-right text-[#5F665E] select-none">
                {e.lineStart + i}
              </span>
              {line}
            </span>
          ))}
        </code>
      </pre>
    </li>
  );
}
