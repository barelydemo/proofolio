import type { CSSProperties } from "react";
import { GROUP_VIEW, type Group } from "./proof-map-data";

// Same yellow for both yellow groups; weak evidence is striped so the two read apart without colour.
export function swatchStyle(g: Group): CSSProperties {
  const v = GROUP_VIEW[g];
  if (v.striped) return { backgroundImage: `repeating-linear-gradient(135deg, ${v.bar} 0 3px, ${v.tint} 3px 6px)` };
  return { backgroundColor: v.bar };
}
