import type { ReactNode } from "react";
import { CARD, IconTile } from "./ui";

type Props = { icon: ReactNode; title: string; text: string; tinted?: boolean; children: ReactNode };

// One of the three cards on the resume page.
export function PanelCard({ icon, title, text, tinted, children }: Props) {
  return (
    <section className={`${CARD} flex min-w-0 flex-col p-6 ${tinted ? "bg-[#F4F6EF]!" : ""}`}>
      <div className="flex items-start gap-5">
        <IconTile>{icon}</IconTile>
        <div>
          <h2 className="font-serif text-2xl">{title}</h2>
          <p className="mt-1 text-[15px] text-[#555C54]">{text}</p>
        </div>
      </div>
      <div className="mt-5 flex flex-1 flex-col justify-end gap-3">{children}</div>
    </section>
  );
}
