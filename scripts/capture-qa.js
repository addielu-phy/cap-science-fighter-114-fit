"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error("BASE_URL is required");
const candidates = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
].filter(Boolean);
const executablePath = candidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) throw new Error("Edge not found");

(async () => {
  const output = path.resolve(__dirname, "..", "qa-output");
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript(() => { Math.random = () => 0.999999; });
  await page.goto(baseURL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.screenshot({ path: path.join(output, "mobile-setup.png"), fullPage: true });
  await page.getByRole("radio", { name: /國二理化16題/ }).click();
  await page.getByRole("radio", { name: /牛頓/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("#questionMedia img")].every((image) => image.complete && image.naturalWidth > 0));
  await page.screenshot({ path: path.join(output, "mobile-battle.png"), fullPage: true });
  const metrics = await page.evaluate(() => {
    const button = document.querySelector(".image-button");
    const image = button.querySelector("img");
    const buttonRect = button.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    return {
      viewport: innerWidth,
      pageWidth: document.documentElement.scrollWidth,
      question: document.getElementById("questionNumber").textContent,
      subject: document.getElementById("subjectChip").textContent,
      buttonWidth: buttonRect.width,
      imageWidth: imageRect.width,
      imageHeight: imageRect.height,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      internalScrollWidth: button.scrollWidth,
      fullWidthVisible: imageRect.left >= buttonRect.left && imageRect.right <= buttonRect.right,
      touchAction: getComputedStyle(button).touchAction
    };
  });
  await page.locator(".image-button").first().click();
  await page.locator("#lightbox[open]").waitFor();
  await page.screenshot({ path: path.join(output, "mobile-lightbox.png") });
  const zoom = await page.locator("#lightbox").evaluate((dialog) => {
    const image = dialog.querySelector("img");
    return {
      imageClientWidth: image.clientWidth,
      naturalWidth: image.naturalWidth,
      scrollWidth: dialog.scrollWidth,
      clientWidth: dialog.clientWidth,
      touchAction: getComputedStyle(dialog).touchAction
    };
  });
  await context.close();
  await browser.close();
  console.log(JSON.stringify({ output, metrics, zoom }));
})().catch((error) => { console.error(error); process.exitCode = 1; });
