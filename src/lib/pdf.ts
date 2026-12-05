import { chromium } from "playwright";

import { printTrimSchema, type PrintTrim } from "./schema";

/**
 * Print-PDF & Critic-Screenshot rendering via headless Chromium.
 *
 * Renders the running Next.js `/print/[sessionId]` route so self-hosted
 * fonts (`Barlow Condensed`, `Instrument Sans`, `IBM Plex Mono`), SVG
 * duotone filters, and full-resolution photographs render identically in
 * browser preview and 300-DPI PDF export.
 */

/** Physical full-bleed trim dimensions per supported print size. */
export const PRINT_TRIM_DIMENSIONS: Record<
  PrintTrim,
  { width: string; height: string; bleedLabel: string }
> = {
  // A5 (148x210mm) + 3mm bleed on all four edges = 154x216mm
  a5: { width: "154mm", height: "216mm", bleedLabel: "148x210mm + 3mm bleed" },
  // A4 (210x297mm) + 3mm bleed on all four edges = 216x303mm
  a4: { width: "216mm", height: "303mm", bleedLabel: "210x297mm + 3mm bleed" },
  // US Magazine (8.25x10.75in) + 0.125in bleed on all four edges = 8.5x11in
  us_magazine: {
    width: "8.5in",
    height: "11in",
    bleedLabel: "8.25x10.75in + 0.125in bleed",
  },
};

/**
 * Cloud Run containers have no sandbox helpers and a small /dev/shm,
 * so Chromium must run with these flags.
 */
export const CHROMIUM_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--font-render-hinting=none",
  "--force-color-profile=srgb",
];

export interface RenderPdfOptions {
  trim: PrintTrim;
}

export function getLocalServerOrigin(): string {
  const port = process.env.PORT ?? "3000";
  return `http://127.0.0.1:${port}`;
}

async function waitForFontsAndImages(
  page: import("playwright").Page,
): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images).map((img) => {
        if (img.complete && img.naturalWidth > 0) {
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
        });
      }),
    );
  });
}

/**
 * Renders the `/print/[sessionId]?mode=pdf&trim=...` route into a 300-DPI
 * full-bleed print PDF buffer.
 */
export async function renderPrintRouteToPdf(
  sessionId: string,
  options: RenderPdfOptions,
): Promise<Buffer> {
  const trim = printTrimSchema.parse(options.trim);
  const { width, height } = PRINT_TRIM_DIMENSIONS[trim];
  const url = `${getLocalServerOrigin()}/print/${encodeURIComponent(sessionId)}?mode=pdf&trim=${trim}`;

  const browser = await chromium.launch({
    headless: true,
    args: CHROMIUM_ARGS,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1240, height: 1754 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
    await waitForFontsAndImages(page);
    await page.emulateMedia({ media: "print" });

    const pdf = await page.pdf({
      width,
      height,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    await context.close();
    return pdf;
  } finally {
    await browser.close();
  }
}

/**
 * Captures a PNG screenshot of a single 2-page spread for the Fresh-Context
 * Design Critic agent.
 */
export async function captureSpreadScreenshot(
  sessionId: string,
  spreadId: string,
): Promise<Buffer> {
  const url = `${getLocalServerOrigin()}/print/${encodeURIComponent(sessionId)}?mode=spread&spreadId=${encodeURIComponent(spreadId)}`;

  const browser = await chromium.launch({
    headless: true,
    args: CHROMIUM_ARGS,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1400, height: 980 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
    await waitForFontsAndImages(page);

    const spreadLocator = page.locator("[data-spread-capture='true']").first();
    const count = await spreadLocator.count();
    const buffer =
      count > 0
        ? await spreadLocator.screenshot({ type: "png" })
        : await page.screenshot({ type: "png", fullPage: true });
    await context.close();
    return buffer;
  } finally {
    await browser.close();
  }
}
