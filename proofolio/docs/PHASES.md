# Proofolio: phases

```mermaid
flowchart TD
    P0["0. Planning (done)"] --> P1["1. Setup, login, consent"]
    P1 --> P2["2. Code evidence"]
    P2 --> P3["3. Proof map"]
    P3 --> P4["4. Text viva"]
    P4 --> P5A["5A. Recruiter basics"]
    P5A --> P5B["5B. Recruiter dashboard"]
    P5B --> P6["6. Voice viva"]
    P6 --> P7["7. Code task"]
    P7 --> P8["8. Demo video check"]
    P8 --> P9["9. Polish and launch"]
```

## Phase 0: Planning (done)
- [x] Idea, agents, stack, user flow

## Phase 1: Setup
- [ ] Next.js frontend and Express backend run locally
- [ ] Supabase project, tables, login
- [ ] Candidate and admin roles
- [ ] Consent screen

**Done when:** a user can log in and give consent locally. (Deploy moved to Phase 9.)

## Phase 2: Code evidence
- [ ] Resume upload and text extraction
- [ ] AI provider layer (Groq, Gemini backup)
- [ ] Claim Agent
- [ ] GitHub connect (read only)
- [ ] Code Agent

> **Note:** every backend route that accepts or processes candidate data (resume, GitHub data, answers, audio, video, code) must check consent on the server, not just the frontend pages. Reject with 403 if the candidate has no consent row for the current consent version.

**Done when:** each skill shows file and line, or "no evidence found".

## Phase 3: Proof map
- [ ] Proof map list page (`/proof-map`): every claimed skill with its rating, reason and evidence links
- [ ] Click a skill to see evidence
- Later, optional: a React Flow view of the same data

**Done when:** the map works on a real repo.

## Phase 4: Text viva
- [ ] Viva Agent with follow-up questions, one viva record per candidate
- [ ] First version of Verdict Agent

**Done when:** ratings change based on answers (strong yellow becomes green or "not explained").

## Phase 5A: Recruiter basics
- [ ] Recruiter access request and admin approval. The role is changed only by a service-role function, with an audit log; signup metadata is ignored
- [ ] Jobs with required skills
- [ ] Invites: copy link only, token stored as a hash, expiry and revoke
- [ ] Invite acceptance needs a verified email that matches the invite
- [ ] Share consent per recruiter, which the candidate can withdraw
- [ ] Short extra viva for a job's required skills that were not covered ("Viva pending", never failed)
- [ ] Record a decision (Advance, Hold, Reject with a note). The candidate sees only "Under review" or "Reviewed"
- [ ] RLS rules and tests: a recruiter cannot read candidates who were not invited or did not share, or another recruiter's data

**Done when:** a recruiter can invite one candidate, see their shared report and record a decision, and the RLS tests pass.

## Phase 5B: Recruiter dashboard
- [ ] Install Recharts (approved)
- [ ] Overview cards: jobs, invites, completed vivas, pending decisions
- [ ] Charts:
  - [ ] candidate funnel
  - [ ] skill match per job
  - [ ] green/yellow/red split
  - [ ] candidate comparison
  - [ ] activity over time
- [ ] Candidate table with search, filters and sort
- [ ] Candidate detail page with proof map and viva transcript
- [ ] Brand colours, smooth motion with reduced motion respected, mobile friendly, loading and empty states
- [ ] Real data only; any sample data labelled "Sample"

**Done when:** a recruiter can review and compare all candidates for a job from the dashboard, on desktop and mobile.

## Phase 6: Voice viva
- [ ] Audio recording
- [ ] Whisper transcription

**Done when:** a spoken answer gets rated.

## Phase 7: Code task
- [ ] Monaco editor
- [ ] Task Agent
- [ ] Run JS/TS tests in the browser

**Done when:** pass or fail appears in the report.

## Phase 8: Demo video check
- [ ] Video upload
- [ ] Gemini check with timestamps

**Done when:** claimed features are matched to timestamps.

## Phase 9: Polish and launch
- [ ] First deploy (Vercel and Render)
- [ ] Animations
- [ ] Error and rate-limit handling
- [ ] Full end-to-end test

**Done when:** the public link works from start to end.
