// Plays full games in a muted headless browser: node scripts/play.mjs <url> <phone|desktop|landscape> [bot|pass] [Easy|Normal|Hard]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const [url = "http://127.0.0.1:4296/", size = "phone", mode = "bot", level = "Normal"] = process.argv.slice(2);
const sizes = { phone: [375, 812], desktop: [1366, 768], landscape: [812, 375] };
const [width, height] = sizes[size];
mkdirSync("shots", { recursive: true });
const browser = await chromium.launch({ args: ["--mute-audio"] });
const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: size !== "desktop", isMobile: size !== "desktop" })).newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(url);
const shot = (n) => page.screenshot({ path: `shots/${size}-${mode}-${level}-${n}.png` });
const has = async (sel) => (await page.locator(sel).count()) > 0;
await page.waitForSelector("h1");
await page.waitForTimeout(600);
if (mode === "bot") await page.getByRole("radio", { name: level }).click();
await shot("menu");
await page.getByRole("button", { name: mode === "bot" ? "Play" : "Two players", exact: mode === "bot" }).click();
await page.waitForTimeout(700);
await shot(mode === "bot" ? "first" : "cover");
const got = page.getByRole("button", { name: "Got it" });
if (await got.count()) await got.click();
let hands = 0, throws = 0, reloaded = false, worst = 0;
const seen = new Set();
const once = async (n) => { if (!seen.has(n)) { seen.add(n); await shot(n); } };
const started = Date.now();
while (Date.now() - started < 480000) {
  worst = Math.max(worst, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  if (await has(".cover")) { await page.locator(".cover .primary-btn").click(); await page.waitForTimeout(60); continue; }
  if (await has(".showdown")) {
    hands++;
    const title = await page.locator(".showdown h2").innerText();
    const sum = (await has(".sd-sum")) ? await page.locator(".sd-sum").innerText() : "";
    console.log(`hand ${hands}: ${title} | ${sum}`);
    if (/undercut/i.test(title)) await once("undercut");
    if ((await has(".card.is-laid"))) await once("layoff");
    await page.waitForTimeout(150);
    await shot(`result${Math.min(hands, 5)}`);
    if (await has(".is-over")) { await shot("over"); break; }
    await page.getByRole("button", { name: "Next hand" }).click();
    await page.waitForTimeout(300);
    continue;
  }
  const buttons = page.locator(".actions button");
  const names = await buttons.allInnerTexts();
  if (names.length === 0) { await page.waitForTimeout(120); continue; }
  if (throws === 6 && !reloaded && mode === "bot") {
    reloaded = true;
    const before = await page.locator(".hand").innerHTML();
    await page.reload();
    await page.getByRole("button", { name: /Continue/ }).click();
    await page.waitForTimeout(500);
    console.log("reload kept the hand:", before.length > 0 && (await page.locator(".hand .card").count()));
    continue;
  }
  if (names.includes("Pass")) { await once("offer"); await page.getByRole("button", { name: "Pass", exact: true }).click(); }
  else if (names.some((n) => n.startsWith("Draw"))) {
    await once("draw");
    await (throws % 2 ? page.locator(".stock") : buttons.first()).click();
  } else {
    await page.waitForTimeout(380);
    if (await has(".knock-btn")) { await once("knock"); await page.locator(".knock-btn").first().click(); if (await has(".dialog .knock-btn")) { await once("knockhelp"); await page.locator(".dialog .knock-btn").click(); } await page.waitForTimeout(250); await once("knocked"); }
    else {
      const dead = page.locator(".slot:not([class*=' m']):not(.is-taken) .card");
      const n = await dead.count();
      if (n === 0) await page.locator(".slot .card").last().click();
      else await dead.nth(n - 1).click();
      await once("chosen");
      await buttons.first().click();
      throws++;
    }
  }
  await page.waitForTimeout(120);
}
console.log(size, mode, level, { hands, throws, worstOverflow: worst, errors, seconds: Math.round((Date.now() - started) / 1000) });
await browser.close();
