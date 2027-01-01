"use client";

import { useState } from "react";
import { ClaimsPanel } from "./claims-panel";
import { EvidencePanel } from "./evidence-panel";
import { GithubPanel } from "./github-panel";
import { ResumeUploader } from "./resume-uploader";

// Links the uploader and the claims panel: a new upload reloads the saved claims.
// Each panel renders a card; long results go in a full-width block below the three cards.
export function ResumeWorkspace() {
  const [version, setVersion] = useState(0);
  return (
    <>
      <ResumeUploader onUploaded={() => setVersion((v) => v + 1)} />
      <div className="mt-6 grid gap-6 border-t border-[#E3E4DC] pt-6 lg:grid-cols-3">
        <ClaimsPanel version={version} />
        <GithubPanel />
        <EvidencePanel />
      </div>
    </>
  );
}
