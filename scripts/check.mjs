import { chromium } from "playwright";
import assert from "node:assert/strict";
import sharp from "sharp";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5199 },
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.on("pageerror", (e) => console.error(e));
  page.setDefaultTimeout(4000);
  await page.goto("http://127.0.0.1:5199/?paid=1&customer_session_token=dummy");
  assert.equal(new URL(page.url()).search, "?paid=1");
  const click = (s) => page.locator(s).click();
  await page.waitForSelector(".card");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await sharp(await page.screenshot())
    .resize(900)
    .toFile("desktop.local.png");
  for (let i = 0; i < 4; i++) await click(".drink");
  await page.reload();
  await page.waitForSelector("strong");
  assert.equal(await page.locator("strong").textContent(), "4");
  await click(".undo");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(550);
  await page.screenshot({ path: "mobile.local.png" });
  await click("[title=Settings]");
  await page.selectOption("[name=unit]", "ml");
  await page.selectOption("[name=pack]", "Punjabi");
  await click("dialog .primary");
  assert.equal(await page.locator("strong").textContent(), "750");
  await click(".bubble");
  await page.waitForSelector(".playing");
  await click('[title="Switch theme"]');
  await page.waitForSelector("html.dark");
  await click(".pill");
  assert.equal(await page.locator("dialog .line").count(), 12);
  const clips = await page.evaluate(async () => {
    const context = new AudioContext();
    const durations = [];
    for (const pack of ["English", "Hindi", "Hinglish", "Punjabi"])
      for (let i = 0; i < 3; i++) {
        const bytes = await (
          await fetch("/audio/" + pack + i + ".mp3")
        ).arrayBuffer();
        durations.push((await context.decodeAudioData(bytes)).duration);
      }
    await context.close();
    return durations;
  });
  assert.ok(clips.every((d) => d > 0.4));
  console.log("Tracker browser checks and 12 audio decodes passed");
} finally {
  await browser.close();
  await server.close();
}
