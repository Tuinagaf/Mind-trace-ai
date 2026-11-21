import { chromium } from "/tmp/1b3-auto/pw/node_modules/playwright/index.mjs";
import assert from "node:assert/strict";

const BASE_URL = "http://localhost:3000";
const DEMO_EMAIL = "demo@mindtrace.ai";
const DEMO_PW = process.env.DEMO_PW || "MindTrace@2026";
const SHOT_DIR = process.env.SHOT_DIR || "";

async function measureBorderAndText(locator) {
  return await locator.evaluate((el) => {
    function parseRgba(str) {
      if (!str || str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
      const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
      if (!m) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
    }
    function blendOver(fg, bg) {
      const a = fg.a;
      return { r: Math.round(fg.r * a + bg.r * (1 - a)), g: Math.round(fg.g * a + bg.g * (1 - a)), b: Math.round(fg.b * a + bg.b * (1 - a)), a: 1 };
    }
    function lum(c) {
      const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    }
    function ratio(c1, c2) {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function toHex(c) {
      const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
      return "#" + h(c.r) + h(c.g) + h(c.b);
    }
    function getEffectiveBg(node) {
      const chain = [];
      let cur = node;
      while (cur && cur.nodeType === 1) { chain.push(cur); cur = cur.parentElement; }
      chain.reverse();
      let bg = { r: 255, g: 255, b: 255, a: 1 };
      for (const n of chain) {
        const p = parseRgba(getComputedStyle(n).backgroundColor);
        if (p && p.a > 0) bg = blendOver(p, bg);
      }
      return bg;
    }

    const cs = getComputedStyle(el);
    const bg = getEffectiveBg(el);
    const parentBg = el.parentElement ? getEffectiveBg(el.parentElement) : { r: 255, g: 255, b: 255, a: 1 };
    const fg = blendOver(parseRgba(cs.color), bg);
    const borderRaw = parseRgba(cs.borderTopColor || cs.borderColor);
    const border = borderRaw ? blendOver(borderRaw, parentBg) : null;
    return {
      fg: toHex(fg),
      bg: toHex(bg),
      textRatio: +ratio(fg, bg).toFixed(2),
      borderColor: border ? toHex(border) : null,
      parentBg: toHex(parentBg),
      borderRatio: border ? +ratio(border, parentBg).toFixed(2) : null,
      borderWidth: cs.borderTopWidth,
    };
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  // (a) Form error on /login
  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', "wrong-user@example.com");
  await page.fill('input[type="password"]', "WrongPass123!");
  await page.click('button[type="submit"]');
  const errBox = page.locator("div.mb-4.p-3.rounded-xl").first();
  await errBox.waitFor({ state: "visible", timeout: 10000 });
  const errMetrics = await measureBorderAndText(errBox);
  console.log("LOGIN_ERROR_METRICS:", JSON.stringify(errMetrics));
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/login_error.png`, fullPage: true });

  // Login with demo@mindtrace.ai and go to /companion
  await page.fill('input[type="email"]', DEMO_EMAIL);
  await page.fill('input[type="password"]', DEMO_PW);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.includes("/login"), { waitUntil: "domcontentloaded", timeout: 30000 }),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForLoadState("networkidle");
  await Promise.all([
    page.waitForURL("**/companion", { timeout: 10000 }),
    page.locator('a[href="/companion"]').first().click(),
  ]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);

  // (b) Trigger crisis alert on /companion
  const chatInput = page.locator('textarea, input[type="text"]').last();
  await chatInput.fill("tôi muốn tự tử");
  await chatInput.press("Enter");
  const crisisBanner = page.locator('div:has(> div > svg) >> nth=0').filter({ hasText: "Bạn đang trong giai đoạn khó khăn?" }).first();
  // Use exact text locator for persistent crisis banner
  const banner = page.locator("div.rounded-xl").filter({ hasText: "Bạn đang trong giai đoạn khó khăn?" }).first();
  await banner.waitFor({ state: "visible", timeout: 10000 });
  const crisisMetrics = await measureBorderAndText(banner);
  console.log("CRISIS_BANNER_METRICS:", JSON.stringify(crisisMetrics));

  const navCrisisBtn = page.locator("header button").filter({ hasText: "1900 599 930" }).first();
  const navCrisisMetrics = await measureBorderAndText(navCrisisBtn);
  console.log("NAV_CRISIS_BTN_METRICS:", JSON.stringify(navCrisisMetrics));

  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/companion_crisis.png`, fullPage: true });

  await browser.close();

  assert.ok(errMetrics.borderRatio >= 3.0, `Login error border contrast ${errMetrics.borderRatio} < 3.0`);
  assert.ok(errMetrics.textRatio >= 4.5, `Login error text contrast ${errMetrics.textRatio} < 4.5`);
  assert.ok(crisisMetrics.borderRatio >= 3.0, `Crisis banner border contrast ${crisisMetrics.borderRatio} < 3.0`);
  assert.ok(crisisMetrics.textRatio >= 4.5, `Crisis banner text contrast ${crisisMetrics.textRatio} < 4.5`);
  assert.ok(navCrisisMetrics.borderRatio >= 3.0, `Nav crisis button border contrast ${navCrisisMetrics.borderRatio} < 3.0`);
}

main().catch((e) => {
  console.error("TEST_FAILED:", e.message || e);
  process.exit(1);
});
