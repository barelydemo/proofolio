import type { ReactNode } from "react";

// Shared look of the logged-in pages.
export const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#496344]";
export const BUTTON = `inline-flex min-h-12 cursor-pointer items-center justify-center gap-2.5 rounded-full bg-[#496344] px-8 text-base font-medium text-white transition-colors hover:bg-[#3B5237] disabled:cursor-default disabled:opacity-60 ${FOCUS}`;
export const BUTTON_OUTLINE = `inline-flex min-h-12 cursor-pointer items-center justify-center gap-2.5 rounded-full border border-[#8FA088] bg-white px-7 text-base font-medium text-[#2F432B] transition-colors hover:bg-[#EEF2E8] disabled:cursor-default disabled:opacity-60 ${FOCUS}`;
export const CARD = "rounded-[20px] border border-[#E3E4DC] bg-white/70";
export const TEXT_LINK = `rounded-sm text-[#3B5237] underline underline-offset-4 hover:text-[#496344] ${FOCUS}`;
export const ERROR_TEXT = "text-sm text-[#9B3A35]";

const ICONS = {
  home: <path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1ZM9.5 21v-7h5v7" />,
  file: <path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8ZM14 3v5h5M8.5 12.5h7M8.5 16.5h7" />,
  layers: <path d="m12 3 9 4.8-9 4.8-9-4.8ZM3 12l9 4.8 9-4.8M3 16.2l9 4.8 9-4.8" />,
  code: <path d="m7.5 7-5 5 5 5M16.5 7l5 5-5 5M13.7 4.5l-3.4 15" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.2l3.2 1.9" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="7.5" r="4" />
      <path d="M4.5 20.5v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1Z" />
    </>
  ),
  users: (
    <>
      <circle cx="9.5" cy="8" r="3.8" />
      <path d="M2.8 20v-1a4.7 4.7 0 0 1 4.7-4.7h4a4.7 4.7 0 0 1 4.7 4.7v1M15.8 4.5a3.8 3.8 0 0 1 0 7M18 14.6a4.7 4.7 0 0 1 3.4 4.4v1" />
    </>
  ),
  bars: <path d="M5.5 20v-6M12 20V9.5M18.5 20V4" />,
  sparkle: (
    <path d="M10 5.5c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7ZM18.5 2.5c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3Z" />
  ),
  upload: <path d="M15 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V7ZM15 3v4h4M12 17v-6.5M9 13l3-3 3 3" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5v.1" />
    </>
  ),
  external: <path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, className = "size-6" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {ICONS[name]}
    </svg>
  );
}

export function GithubMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function IconTile({ name, children, className = "size-14" }: { name?: IconName; children?: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#EEF2E8] text-[#2F432B] ${className}`}
    >
      {name ? <Icon name={name} className="size-7" /> : children}
    </span>
  );
}
