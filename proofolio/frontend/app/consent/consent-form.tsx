"use client";

import { useActionState, useId } from "react";
import { logout } from "@/app/auth/actions";
import { BUTTON, BUTTON_OUTLINE, ERROR_TEXT, FOCUS } from "@/components/app/ui";
import { giveConsent } from "./actions";

export function ConsentForm() {
  const [state, formAction, pending] = useActionState(giveConsent, {});
  const logoutId = useId();

  return (
    <>
      <form action={formAction} className="mt-7 flex flex-col gap-6">
        <label className="flex cursor-pointer items-start gap-3.5 text-lg">
          <input
            type="checkbox"
            name="agree"
            required
            className={`mt-0.5 size-6 shrink-0 cursor-pointer accent-[#496344] ${FOCUS}`}
          />
          <span>
            I have read the above and agree that Proofolio may store and process my data as described.
          </span>
        </label>

        {state.error && (
          <p role="alert" className={ERROR_TEXT}>
            {state.error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={pending} className={`${BUTTON} min-h-14 px-12 text-lg`}>
            {pending ? (
              "Saving..."
            ) : (
              <>
                Give consent <span aria-hidden="true">→</span>
              </>
            )}
          </button>
          <button type="submit" form={logoutId} className={`${BUTTON_OUTLINE} min-h-14 px-12 text-lg`}>
            Cancel
          </button>
          <span className="text-sm text-[#5F665E]">Cancel logs you out.</span>
        </div>
      </form>
      <form id={logoutId} action={logout} />
    </>
  );
}
