# Proofolio: Project Context

> "Prove what is written on your resume."

Last updated: 28 December 2026

## 1. What it is

Proofolio helps a **recruiter** check the skills on a candidate's resume. The recruiter creates a job with required skills and sends the candidate an invite link. The candidate agrees to share a report with that recruiter. Proofolio then finds evidence in the candidate's GitHub code, asks questions about **their own code** (text and voice), gives a small code task, and builds a **proof map**. The recruiter reads the report and makes the final decision. AI never rejects anyone.

**Current status:** Phases 1 to 3 are built and being tested. The recruiter side is planned for Phase 5.

**Time limit:** none. The full project will be built, one phase at a time.

## 2. Users

| User | What they do |
|---|---|
| Recruiter (main user) | Creates jobs with required skills, sends invite links, reads reports of their own invited candidates, makes the final decision |
| Candidate | Accepts an invite, agrees to share the report, uploads resume, connects GitHub, takes viva and task |
| Admin (platform) | Approves recruiter access requests. Does not review candidates |

### Recruiter access
- Signup always creates a `candidate`. A role sent in signup metadata is ignored.
- A user asks for recruiter access with a form (company, work email). A platform admin approves it.
- The role is changed only by a database function that only `service_role` can run. Every change is written to an audit table (who, when, old and new role).
- An account that already has candidate data (resume or consent) cannot become a recruiter. Recruiter and candidate accounts stay separate.

### Invites
- The recruiter enters the candidate's email and gets a link to copy. There is no email service.
- Only a hash of the invite token is stored. Links expire after 14 days and can be revoked.
- Accepting an invite needs a logged-in account with a **verified email that matches the invite**.
- The candidate then gives a separate consent to share the report with that recruiter, and can withdraw it at any time. Withdrawing removes the recruiter's access at once.

### What the recruiter can see
- Can see: claimed skills with quotes, proof map, code evidence, viva transcript, code task result.
- Cannot see: the full resume text, the GitHub token, or other recruiters' jobs and decisions.
- The candidate sees only "Under review" or "Reviewed", never the decision or the note.

## 3. Proof map ratings

| Rating | Meaning |
|---|---|
| 🟢 Green | Strong code evidence, and the candidate explained it in the viva |
| 🟡 Yellow: "Code found, viva pending" | Strong code evidence, but the viva is not done yet or the answer did not explain it |
| 🟡 Yellow: "Weak evidence" | Only weak signs: setup or config files, an import, a dependency, or role checks that only change the UI |
| 🔴 Red | Code was checked and no evidence was found |
| ⚪ Grey | Code cannot show this skill (soft skills, concepts). The viva covers it |
| Not checked | Could not check this skill (AI busy, or the skill is newer than the last scan) |
| Not claimed | A job's required skill that is not on the resume (recruiter view only) |

Both kinds of yellow use the same colour but have different labels. On the proof map, strong yellow is listed before weak yellow, and both counts show at the top. Until the viva exists (Phase 4), nothing can be green.

Red means "no evidence found", not "the candidate is lying". The work may be in a private or unshared repo.

### Viva and jobs
- Each candidate has **one viva record**. It is reused for every job they are invited to.
- If a job needs skills the viva did not cover, the candidate is asked to take a **short viva for only those skills**.
- Until then those skills show as **"Viva pending"**, never as failed.

## 4. Agents

| Agent | Job | Output |
|---|---|---|
| Claim Agent | Reads the resume | List of skills and features |
| Code Agent | Searches GitHub repos | Repo, file and line for each claim |
| Viva Agent | Asks questions and follow-ups on that code | Answers and transcript |
| Task Agent | Gives a small code change and checks it | Pass or fail with reason |
| Verdict Agent | Combines all evidence, checks demo video | Proof map and score |

An orchestrator (normal code, not an agent) runs them in order.

## 5. Architecture

```mermaid
flowchart LR
    R["Recruiter"] --> FE["Next.js frontend"]
    C["Candidate"] --> FE
    A["Admin"] --> FE
    FE --> BE["Node.js + Express backend"]
    BE --> O["Orchestrator (LangGraph.js)"]
    O --> A1["Claim Agent"]
    O --> A2["Code Agent"]
    O --> A3["Viva Agent"]
    O --> A4["Task Agent"]
    O --> A5["Verdict Agent"]
    A2 --> GH["GitHub REST API"]
    A1 --> AI["AI provider layer"]
    A2 --> AI
    A3 --> AI
    A4 --> AI
    A5 --> AI
    AI --> GQ["Groq: text and Whisper"]
    AI --> GM["Gemini: video and backup"]
    BE --> DB[("Supabase: database, login, files")]
```

## 6. User flow

```mermaid
sequenceDiagram
    actor R as Recruiter
    actor C as Candidate
    participant S as Proofolio
    participant G as GitHub
    R->>S: Create job with required skills
    R->>S: Create invite for candidate email
    S-->>R: Invite link (copy and send yourself)
    C->>S: Open link, log in with the verified invite email
    C->>S: Consent, and agree to share the report with this recruiter
    C->>S: Upload resume, connect GitHub
    S->>S: Claim Agent lists skills
    S->>G: Code Agent searches repos
    G-->>S: Files and lines
    S->>C: Viva question on own code (short extra viva for uncovered job skills)
    C-->>S: Text or voice answer
    S->>C: Small code task
    C-->>S: Changed code
    S->>S: Verdict Agent builds proof map
    S->>R: Report (only for own invited candidates)
    R->>S: Add notes, record decision
    S-->>C: Status only: Under review or Reviewed
```

## 7. Tech stack

| Part | Tool |
|---|---|
| Frontend | Next.js, TypeScript, Tailwind |
| Animation and proof map | Motion (Framer Motion), React Flow (optional view later) |
| Dashboard charts | Recharts (installed when Phase 5B starts) |
| Code editor | Monaco Editor |
| Backend | Node.js, Express, TypeScript |
| Agents | LangGraph.js |
| Text AI | Groq (GPT-OSS or Qwen) |
| Voice to text | Whisper on Groq |
| Video and backup AI | Gemini API |
| GitHub data | GitHub REST API |
| Database and login | Supabase |

## 8. Phases

See `PHASES.md`.

## 9. Recruiter report and dashboard

**Report for one candidate and one job:**
- Claimed skills, with the job's required skills listed first ("Not claimed" when missing)
- Proof map
- Evidence for each skill: repo, file and line
- Viva questions, answers, audio and transcript
- Code task result
- Demo video findings
- AI score with reason (a suggestion only, never a filter)
- Recruiter notes and final decision (Advance, Hold, Reject; a note is required to reject), with history

**Dashboard (Phase 5B):**
- Overview cards: jobs, invites, completed vivas, pending decisions.
- Charts:
  - candidate funnel (invited → opened → consented → scan done → viva done → decided)
  - skill match per job
  - green/yellow/red split
  - candidate comparison heatmap
  - activity over time
- Candidate table with search, filters and sort. Detail page with the proof map and viva transcript.
- Brand colours. Motion respects reduced motion. Mobile friendly, with loading and empty states.
- Charts use real data only. Any sample data is clearly labelled "Sample".

## Data access (RLS)

The pattern stays the same. Row-level security only allows reads. All writes go through the backend, after a zod check and a role check.

- **Helper functions** (security definer, empty `search_path`):
  - `is_recruiter()`
  - `shared_with_me(candidate)`: true only when the candidate has an invite from this recruiter that is not revoked, and a share consent for it that is not withdrawn.

**Who can read what:**

| Table | Read by |
|---|---|
| `profiles` | Own row only. Nobody can change their own role |
| `recruiter_requests`, `role_changes` | Own request only. Approval and the audit log are service role only |
| `jobs`, `job_skills` | The recruiter who owns them |
| `invites` | The owning recruiter, and the accepted candidate. Nobody can read the token hash |
| `share_consents` | The candidate, and the recruiter who owns the invite |
| `resume_claims`, `code_evidence`, `vivas` | The candidate, or a recruiter where `is_recruiter() and shared_with_me(user_id)` |
| `resumes` (full text, name) | The candidate only |
| `github_connections` | The candidate only, never a recruiter |
| `decisions` | The owning recruiter only. The candidate gets just "Under review" or "Reviewed" from the backend |

## 10. Deployment (free tiers)

| Part | Service | Limit |
|---|---|---|
| Frontend | Vercel Hobby | Personal, non-commercial use only |
| Backend | Render free | Sleeps after 15 minutes idle |
| Database and login | Supabase free | 500 MB, pauses after 7 days of low use |
| AI | Groq free | 10 requests/min, 100/day per chat model |
| AI backup | Gemini free | Check your exact limit in AI Studio |

Limits were checked on 24 December 2026 and can change.

## 11. Rules and risks

- Ask for consent before storing resume, audio or video.
- AI never makes the final hiring decision and never rejects anyone. Decisions are saved only from the recruiter's own action.
- A recruiter sees only their own invited candidates who agreed to share.
- Do not put other people's real resumes on free AI tiers.
- Keep API keys in environment variables, never in code.
- Run candidate code only in the browser or a sandbox, never directly on the server.
- A candidate may have copied a repo. The viva and task reduce this risk but do not remove it.

## 12. Next step

Finish testing Phase 3, then Phase 4 (text viva).
