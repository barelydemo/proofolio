import Image from "next/image";

// The PNG has wide empty margins; this window crops to the drawing.
// The page background (#FCFAF8) matches the PNG background, so the image has no visible edge.
export function DeskArt({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`relative aspect-[1240/610] overflow-hidden ${className}`}>
      <Image
        src="/desk_illustration.png"
        alt=""
        width={1774}
        height={887}
        sizes="700px"
        loading="eager"
        className="absolute left-[-21.8%] top-[-20.5%] h-auto w-[143%] max-w-none"
      />
    </div>
  );
}

// This PNG background is almost white (254). Brightness makes it pure white, so multiply hides it fully.
export function WindowArt({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/window_illustration.png"
      alt=""
      width={771}
      height={941}
      sizes="(min-width: 1280px) 420px, 0px"
      className={`h-auto brightness-[1.01] mix-blend-multiply ${className}`}
    />
  );
}

const LEAF = "M0 0C7-13 24-19 42-16 35-2 17 7 0 0Z";

// Small mark next to page titles.
export function Accent({ kind }: { kind: "leaf" | "rays" }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className="-mt-4 size-10 shrink-0 sm:size-12">
      {kind === "rays" ? (
        <path d="M14 24 21 8M22 29 37 18M25 37l17-1" stroke="#A3B57F" strokeWidth="3.5" strokeLinecap="round" />
      ) : (
        <>
          <path d="M6 44C9 33 15 25 23 20" stroke="#8DA06A" strokeWidth="1.5" strokeLinecap="round" />
          <path d={LEAF} fill="#B4C48F" transform="translate(17 25) scale(.68)" />
          <path d={LEAF} fill="#A3B57F" transform="translate(13 26) rotate(-62) scale(.52)" />
        </>
      )}
    </svg>
  );
}

// Plant in the bottom corner of the sidebar.
export function CornerLeaves() {
  const leaves = [
    { at: "translate(20 92) rotate(-62) scale(1.5)", fill: "#A9BA85" },
    { at: "translate(34 72) rotate(-18) scale(1.65)", fill: "#B9C795" },
    { at: "translate(20 104) rotate(22) scale(1.8)", fill: "#A9BA85" },
    { at: "translate(8 134) rotate(18) scale(1.7)", fill: "#98AC72" },
    { at: "translate(8 122) rotate(-112) scale(1.3)", fill: "#B9C795" },
  ];
  return (
    <svg
      viewBox="0 0 140 160"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 left-0 w-[140px] [@media(max-height:640px)]:hidden"
    >
      <path d="M0 160C6 124 22 92 52 62" stroke="#8DA06A" strokeWidth="2" />
      {leaves.map((l) => (
        <g key={l.at} transform={l.at}>
          <path d={LEAF} fill={l.fill} />
          <path d="M0 0C12-4 24-9 36-14" stroke="#7F935C" strokeWidth=".8" />
        </g>
      ))}
    </svg>
  );
}

// "Get your skills verified" card on the dashboard.
export function VerifiedArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 340 250" fill="none" aria-hidden="true" className={className}>
      <path
        d="M34 76C62 18 132 2 196 16c72 14 138 54 134 116-4 60-66 104-138 108C110 246 8 226 6 172c-2-36 10-62 28-96Z"
        fill="#E6EBDD"
      />
      {/* Resume / code sheet */}
      <g transform="rotate(-7 140 120)">
        <rect x="44" y="40" width="206" height="164" rx="14" fill="#C9D3BC" />
        <rect x="40" y="35" width="206" height="164" rx="14" fill="#FBFCF8" stroke="#CBD5BE" strokeWidth="1.5" />
        <rect x="58" y="52" width="170" height="11" rx="5.5" fill="#DCE4D0" />
        <path d="m84 84-13 12 13 12M106 84l13 12-13 12M100 80l-10 32" stroke="#A9B996" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="58" y="128" width="112" height="11" rx="5.5" fill="#DCE4D0" />
        <path d="M60 154h64M60 168h46" stroke="#DCE4D0" strokeWidth="5" strokeLinecap="round" />
      </g>
      {/* Chart */}
      <g transform="rotate(7 250 110)">
        <rect x="194" y="66" width="124" height="100" rx="12" fill="#BFCBB0" />
        <rect x="190" y="61" width="124" height="100" rx="12" fill="#FBFCF8" stroke="#CBD5BE" strokeWidth="1.5" />
        <path d="M214 142v-14M234 142v-25M254 142v-36M274 142v-46M293 142v-58" stroke="#B3C2A1" strokeWidth="12" />
      </g>
      {/* Verified */}
      <g transform="rotate(5 170 190)">
        <rect x="132" y="154" width="78" height="78" rx="14" fill="#BFCBB0" />
        <rect x="128" y="149" width="78" height="78" rx="14" fill="#FBFCF8" stroke="#CBD5BE" strokeWidth="1.5" />
        <circle cx="167" cy="188" r="20" fill="#8FA579" />
        <path d="m158 188 6.5 7 12-13" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
