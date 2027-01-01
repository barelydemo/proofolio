"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

type Props = {
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  className: string;
  children: ReactNode;
};

// Native popover: the browser handles Escape and clicks outside.
export function Popover({ label, trigger, triggerClassName, className, children }: Props) {
  // Next keeps visited pages hidden in the DOM, so a fixed id would clash between pages.
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);

  // For the same reason, close it when the page is hidden.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => el?.hidePopover();
  }, []);

  return (
    <>
      <button type="button" popoverTarget={id} aria-label={label} className={triggerClassName}>
        {trigger}
      </button>
      <div ref={ref} id={id} popover="auto" className={className}>
        {children}
      </div>
    </>
  );
}
