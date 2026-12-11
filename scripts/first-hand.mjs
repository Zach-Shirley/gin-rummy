// Muted check of the first hand's advice, the knock explanation and lay-offs, from a staged position: node scripts/first-hand.mjs <url>
import { chromium } from "playwright";
const url = process.argv[2] ?? "http://127.0.0.1:4296/";
const browser = await chromium.launch({ args: ["--mute-audio"] });
const errors = [];
const say = async (p, n) => console.log(n, "|", await p.locator(".status").innerText());
for (const [name, width, height] of [["phone", 375, 812], ["desktop", 1366, 768], ["landscape", 812, 375]]) {
  const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: name !== "desktop", isMobile: name !== "desktop" })).newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  const shot = (n) => page.screenshot({ path: `shots/fh-${name}-${n}.png` });
  await page.goto(url);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(2500);
  await shot("1tip");
  await page.getByRole("button", { name: "Got it" }).click();
  for (let i = 0; i < 60 && !(await page.locator(".actions button").count()); i++) await page.waitForTimeout(100);
  await page.waitForTimeout(400);
  await say(page, "first"); await shot("2first");
  // Stage a knock: you hold two melds and low spares, the bot has spares that fit.
  const stage = await page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem("gin-rummy.game"));
    const parse = (t) => t.split(" ").map((x) => "CDSH".indexOf(x.slice(-1)) * 13 + ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"].indexOf(x.slice(0, -1)));
    const mine = parse("4S 5S 6S 9D 9C 9H 2S 2D 3C AH KS"), theirs = parse("7S 9S 10D JD QD 8C 8D 8H AC AD");
    const rest = Array.from({ length: 52 }, (_, c) => c).filter((c) => !mine.includes(c) && !theirs.includes(c));
    Object.assign(g.state, { hands: [mine, theirs], turn: 0, phase: "discard", pile: rest.slice(0, 3), stock: rest.slice(3), taken: null, drawn: mine[10], mustDrawStock: false, known: [[], []], discards: 5 });
    return JSON.stringify(g);
  });
  // The running page would overwrite the save, so leave it first.
  await page.goto("about:blank"); await page.goto(url);
  await page.evaluate((g) => localStorage.setItem("gin-rummy.game", g), stage);
  await page.goto("about:blank"); await page.goto(url);
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.waitForTimeout(700);
  await say(page, "staged"); await shot("3staged");
  await page.locator(".knock-btn").click(); await page.waitForTimeout(200); await shot("4knockhelp");
  await page.getByRole("button", { name: "Keep playing" }).click();
  console.log("kept playing:", await page.locator(".hand .card").count(), "cards");
  await page.locator(".knock-btn").click(); await page.locator(".dialog .knock-btn").click();
  await page.waitForTimeout(500); await say(page, "knocked"); await shot("5knocked");
  await page.waitForSelector(".showdown"); await page.waitForTimeout(200); await shot("6result");
  console.log(await page.locator(".showdown").innerText());
  await page.getByRole("button", { name: "Next hand" }).click(); await page.waitForTimeout(3500);
  await say(page, "second hand");
  await page.context().close();
}
console.log({ errors });
await browser.close();
