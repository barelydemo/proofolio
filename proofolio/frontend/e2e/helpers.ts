import type { Locator } from "@playwright/test";

// WCAG contrast ratio between two CSS colors (any format the browser understands, incl. lab()).
export async function contrast(el: Locator, fg: "color" | "backgroundColor", bg: Locator | "self", bgProp: "backgroundColor" = "backgroundColor") {
  const fgColor = await el.evaluate((e, p) => getComputedStyle(e)[p], fg);
  const bgColor = await (bg === "self" ? el : bg).evaluate((e, p) => getComputedStyle(e)[p], bgProp);
  return el.evaluate(
    (_e, [a, b]) => {
      const rgb = (c: string) => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
      };
      const lum = (c: string) => {
        const [r, g, b2] = rgb(c).map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b2!;
      };
      const [l1, l2] = [lum(a!), lum(b!)].sort((x, y) => y - x);
      return (l1! + 0.05) / (l2! + 0.05);
    },
    [fgColor, bgColor] as const,
  );
}
