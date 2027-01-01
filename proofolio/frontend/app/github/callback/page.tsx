import { Suspense } from "react";
import { AppShell } from "@/components/app/app-shell";
import { GithubCallback } from "./github-callback";

export default function GithubCallbackPage() {
  return (
    <AppShell active="/resume">
      <h1 className="font-serif text-[34px] leading-tight sm:text-[46px]">GitHub</h1>
      {/* useSearchParams reads request data, so it sits behind <Suspense>. */}
      <Suspense fallback={<p className="mt-6">Loading...</p>}>
        <GithubCallback />
      </Suspense>
    </AppShell>
  );
}
