import { chromium } from "playwright";

import { printTrimSchema, type PrintTrim } from "./schema";

/**
 * Print-PDF rendering via headless Chromium.
 *
 * Spreads are ordinary HTML/CSS pages styled for print: the page's own
 * `@page` rule controls trim size and zero margins (full bleed), and
 * Chromium embeds every font it uses into the PDF, which is what print
 * shops require for 300-DPI output.
 */

/** Physical trim dimensions per supported print size. */
export const PRINT_TRIM_DIMENSIONS: Record<
  PrintTrim,
  { width: string; height: string }
> = {
  a4: { width: "210mm", height: "297mm" },
  us_magazine: { width: "8.25in", height: "10.75in" },
};

/**
 * Cloud Run containers have no sandbox helpers and a small /dev/shm,
 * so Chromium must run with these flags.
 */
const CHROMIUM_ARGS = ["--no-sandbox", "--disable-dev-shm-usage"];

export interface RenderPdfOptions {
  trim: PrintTrim;
}

/**
 * Renders a self-contained HTML document to a print PDF buffer.
 *
 * A fresh browser context is used per render so concurrent critic
 * screenshots and PDF exports never share cookies, cache, or storage.
 */
export async function renderUrlOrHtmlToPdf(
  html: string,
  options: RenderPdfOptions,
): Promise<Buffer> {
  const trim = printTrimSchema.parse(options.trim);
  const { width, height } = PRINT_TRIM_DIMENSIONS[trim];

  const browser = await chromium.launch({
    headless: true,
    args: CHROMIUM_ARGS,
  });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    // Wait for webfonts so they are embedded in the PDF, then switch to
    // print media so `@media print` and `@page` rules apply.
    await page.evaluate(() => document.fonts.ready);
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({
      width,
      height,
      printBackground: true,
      preferCSSPageSize: true,
    });
    await context.close();
    return pdf;
  } finally {
    await browser.close();
  }
}
