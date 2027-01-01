import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logout } from "@/app/auth/actions";
import { getCurrentUser } from "@/lib/auth";
import { Accent, CornerLeaves, DeskArt } from "./art";
import { Popover } from "./popover";
import { FOCUS, Icon, type IconName } from "./ui";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "home" },
  { href: "/resume", label: "Resume & Skills", icon: "file" },
  { href: "/proof-map", label: "Proof map", icon: "layers" },
  { href: "/assessments", label: "Assessments", icon: "code" },
  { href: "/history", label: "History", icon: "clock" },
] as const satisfies readonly { href: string; label: string; icon: IconName }[];

export type NavHref = (typeof NAV)[number]["href"];

const PANEL = "fixed inset-auto m-0 rounded-2xl border border-[#E3E4DC] bg-white p-3 text-[#242824] shadow-[0_12px_32px_rgba(36,40,36,0.12)]";

// Sidebar, top bar and page area for every logged-in page.
export function AppShell({ active, children }: { active: NavHref; children: ReactNode }) {
  return (
    <div className="flex flex-1 bg-[#FCFAF8] text-[#242824]">
      <aside className="sticky top-0 hidden h-dvh w-[250px] shrink-0 overflow-hidden border-r border-[#E3E4DC] bg-[#FAF9F5] lg:block">
        <Logo className="ml-10 mt-5 inline-block" />
        <nav aria-label="Main" className="mt-12 px-3.5">
          <NavLinks active={active} />
          <hr className="mx-2 mt-8 border-[#D5D8CB]" />
        </nav>
        <CornerLeaves />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[#E3E4DC] px-4 sm:px-6 lg:h-20 lg:px-10">
          <div className="flex items-center gap-2 lg:hidden">
            <Popover
              label="Open menu"
              trigger={<Icon name="menu" />}
              triggerClassName={`flex size-11 cursor-pointer items-center justify-center rounded-lg ${FOCUS}`}
              className={`${PANEL} left-4 top-16 w-64`}
            >
              <nav aria-label="Main">
                <NavLinks active={active} />
              </nav>
            </Popover>
            <Logo />
          </div>
          <div className="ml-auto">
            <Suspense fallback={<span className="block size-11 rounded-full bg-[#E3E9DB]" />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 pb-14 pt-8 sm:px-8 lg:px-12">{children}</main>
      </div>
    </div>
  );
}

function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/dashboard" className={`rounded-sm font-serif text-[28px] tracking-tight ${FOCUS} ${className}`}>
      Proofolio.
    </Link>
  );
}

function NavLinks({ active }: { active: NavHref }) {
  return (
    <ul className="space-y-1.5">
      {NAV.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            aria-current={item.href === active ? "page" : undefined}
            className={`flex min-h-12 items-center gap-4 rounded-xl px-5 text-base font-medium transition-colors ${FOCUS} ${
              item.href === active ? "bg-[#E3E9D8]" : "hover:bg-[#F0F2EA]"
            }`}
          >
            <Icon name={item.icon} />
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Reads the session (request data), so it sits behind <Suspense>.
async function UserMenu() {
  const user = await getCurrentUser();
  const initial = (user.name ?? user.email ?? "?").charAt(0).toUpperCase();
  return (
    <Popover
      label="Account menu"
      trigger={
        <>
          <span className="flex size-11 items-center justify-center rounded-full bg-[#5A7350] text-lg font-medium text-white">{initial}</span>
          <Icon name="chevronDown" className="size-5" />
        </>
      }
      triggerClassName={`flex cursor-pointer items-center gap-3 rounded-full ${FOCUS}`}
      className={`${PANEL} right-4 top-16 w-64 lg:right-10 lg:top-[72px]`}
    >
      <div className="px-3 py-2">
        {user.name && <p className="truncate font-medium">{user.name}</p>}
        {user.email && <p className="truncate text-sm text-[#5F665E]">{user.email}</p>}
      </div>
      <form action={logout} className="mt-1 border-t border-[#E3E4DC] pt-2">
        <button type="submit" className={`min-h-11 w-full cursor-pointer rounded-lg px-3 text-left hover:bg-[#F0F2EA] ${FOCUS}`}>
          Log out
        </button>
      </form>
    </Popover>
  );
}

type HeaderProps = {
  title: ReactNode;
  subtitle: string;
  accent?: "leaf" | "rays";
};

export function PageHeader({ title, subtitle, accent }: HeaderProps) {
  return (
    <div className="flex items-center justify-between gap-8">
      <div className="min-w-0">
        <div className="flex items-start gap-2">
          <h1 className="font-serif text-[34px] leading-tight tracking-[-0.02em] sm:text-[46px]">{title}</h1>
          {accent && <Accent kind={accent} />}
        </div>
        <p className="mt-2 max-w-[46rem] text-lg text-[#555C54] sm:text-xl">{subtitle}</p>
      </div>
      <DeskArt className="hidden w-[340px] shrink-0 md:block xl:w-[420px]" />
    </div>
  );
}
