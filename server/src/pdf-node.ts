import { createRequire } from 'node:module';

/** PDF via the Chromium/Playwright install if present; otherwise callers fall back to printable HTML. */
export async function htmlToPdf(html: string): Promise<Uint8Array | null> {
  let pw: any;
  try {
    pw = createRequire(import.meta.url)('playwright');
  } catch {
    try { pw = await import('playwright' as string); } catch { return null; }
  }
  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    return await page.pdf({ format: 'A4', margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' }, printBackground: true });
  } finally {
    await browser.close();
  }
}
