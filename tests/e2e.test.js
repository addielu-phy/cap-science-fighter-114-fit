"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
const { createServer } = require("../scripts/serve.js");

const edgeCandidates = process.platform === "win32" ? [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
].filter(Boolean) : [process.env.CHROME_PATH, "/usr/bin/chromium", "/usr/bin/google-chrome"].filter(Boolean);
const executablePath = edgeCandidates.find((candidate) => fs.existsSync(candidate));
const answers = {
  1: 2, 2: 1, 3: 0, 4: 0, 7: 1, 8: 0, 11: 2, 12: 2, 14: 2, 17: 0,
  18: 2, 19: 2, 20: 1, 21: 3, 22: 2, 24: 0, 26: 3, 27: 3, 28: 1,
  29: 3, 30: 0, 32: 1, 34: 3, 35: 0, 36: 0, 38: 2, 39: 2, 40: 0,
  43: 3, 44: 2, 45: 3, 46: 3
};
let server;
let baseURL;
let browser;

function rawStatus(requestPath) {
  return new Promise((resolve, reject) => {
    const request = http.get({ host: "127.0.0.1", port: server.address().port, path: requestPath }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode));
    });
    request.on("error", reject);
  });
}

test.before(async () => {
  if (!executablePath) return;
  server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath, headless: true });
});

test.after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function deterministicPage(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.addInitScript(() => { Math.random = () => 0.999999; });
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(`${message.text()} @ ${message.location().url}`); });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(baseURL, { waitUntil: "networkidle" });
  return { context, page, errors };
}

async function waitForMedia(page) {
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll("#questionMedia img")];
    return images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0);
  });
}

test("測試伺服器拒絕路徑穿越、畸形編碼、磁碟機與UNC路徑", async (t) => {
  if (!server) return t.skip("伺服器未啟動");
  assert.equal(await rawStatus("/package.json"), 404);
  assert.equal(await rawStatus("/%2e%2e%5cpackage.json"), 404);
  assert.equal(await rawStatus("/%2e%2e/package.json"), 404);
  assert.equal(await rawStatus("/C:%5cWindows%5cwin.ini"), 404);
  assert.equal(await rawStatus("/%5c%5cserver%5cshare"), 404);
  assert.equal(await rawStatus("/%E0%A4%A"), 400);
});

test("畫面切換與三組radio支援鍵盤焦點", { timeout: 30000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.getByRole("button", { name: /PRESS START/ }).click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "setupTitle");
  await page.locator("#subjectMixed").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#subjectBiology").getAttribute("aria-checked"), "true");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "subjectBiology");
  await page.locator("#fighterGrid [role='radio']").first().focus();
  await page.keyboard.press("ArrowRight");
  assert.match(await page.locator("#fighterGrid [aria-checked='true']").textContent(), /居禮夫人/);
  assert.match(await page.evaluate(() => document.activeElement?.textContent || ""), /居禮夫人/);
  await page.getByRole("button", { name: /開始對戰/ }).click();
  assert.equal(await page.evaluate(() => document.activeElement?.closest("#accessibleQuestion") !== null), true);
  assert.match(await page.evaluate(() => document.activeElement?.textContent || ""), /第3題/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("localStorage被封鎖時仍可開始並完成答題回饋", { timeout: 30000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException("blocked", "SecurityError"); };
    Storage.prototype.setItem = () => { throw new DOMException("blocked", "SecurityError"); };
    Math.random = () => 0.999999;
  });
  await page.goto(baseURL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國二理化16題/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  await page.getByRole("button", { name: /選擇A選項/ }).click();
  assert.equal(await page.locator("#feedbackPanel").isVisible(), true);
  assert.match(await page.locator("#feedbackTitle").textContent(), /正解 C/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("桌機可選國二理化、12題快打、牛頓護盾、燈箱與答對攻擊", { timeout: 45000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國二理化16題/ }).click();
  await page.getByRole("radio", { name: /12題快打/ }).click();
  await page.getByRole("radio", { name: /牛頓/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  await waitForMedia(page);

  assert.equal((await page.locator("#questionNumber").textContent()).trim(), "114會考第1題");
  assert.equal((await page.locator("#subjectChip").textContent()).trim(), "國二理化");
  assert.equal((await page.locator("#roundTotal").textContent()).trim(), "/12");
  assert.equal(await page.locator("#questionMedia img").count(), 1);
  assert.match(await page.locator("#accessibleQuestion").textContent(), /孕婦產檢/);
  assert.match(await page.locator(".answer-button").nth(2).getAttribute("aria-label"), /因頻率過高/);

  await page.locator("#questionMedia .image-button").click();
  await page.locator("#lightbox[open]").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#lightbox").evaluate((node) => node.open), false);

  await page.getByRole("button", { name: "選擇B選項" }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".answer-button.wrong")).backgroundColor === "rgb(255, 82, 103)");
  const wrongContrast = await page.locator(".answer-button.wrong").evaluate((button) => {
    const parse = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);
    const luminance = (value) => {
      const channels = parse(value).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const style = getComputedStyle(button);
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  assert.ok(wrongContrast >= 4.5, `答錯按鈕對比僅 ${wrongContrast.toFixed(3)}:1`);
  assert.match(await page.locator("#feedbackTitle").textContent(), /慣性護盾.*正解 C/);
  assert.equal((await page.locator("#playerHpText").textContent()).trim(), "100 / 100");
  await page.getByRole("button", { name: /下一回合/ }).click();
  await page.getByRole("button", { name: "選擇B選項" }).click();
  assert.match(await page.locator("#feedbackTitle").textContent(), /正確命中.*正解 B/);
  assert.equal((await page.locator("#bossHpText").textContent()).trim(), "134 / 144");
  assert.deepEqual(errors, []);
  await context.close();
});

test("三種科目模式與快打／全題模式產生正確題數", { timeout: 45000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國一生物16題/ }).click();
  await page.getByRole("radio", { name: /全題挑戰/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  assert.equal((await page.locator("#roundTotal").textContent()).trim(), "/16");
  assert.equal((await page.locator("#questionNumber").textContent()).trim(), "114會考第3題");
  await page.locator("#homeButton").click();
  await page.getByRole("radio", { name: /混合32題/ }).click();
  await page.getByRole("radio", { name: /12題快打/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  assert.equal((await page.locator("#roundTotal").textContent()).trim(), "/12");
  const subjectCounts = { "國一生物": 0, "國二理化": 0 };
  for (let round = 0; round < 12; round += 1) {
    const subject = (await page.locator("#subjectChip").textContent()).trim();
    subjectCounts[subject] += 1;
    const text = (await page.locator("#questionNumber").textContent()).trim();
    const number = Number(text.match(/第(\d+)題/)[1]);
    await page.locator(".answer-button").nth(answers[number]).click();
    if (round < 11) await page.getByRole("button", { name: /下一回合/ }).click();
  }
  assert.deepEqual(subjectCounts, { "國一生物": 6, "國二理化": 6 });
  assert.deepEqual(errors, []);
  await context.close();
});

test("混合全題挑戰用孟德爾也必須完成32題才結束", { timeout: 90000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /混合32題/ }).click();
  await page.getByRole("radio", { name: /全題挑戰/ }).click();
  await page.getByRole("radio", { name: /孟德爾/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  assert.equal((await page.locator("#roundTotal").textContent()).trim(), "/32");
  const seen = [];
  for (let round = 0; round < 32; round += 1) {
    const text = (await page.locator("#questionNumber").textContent()).trim();
    const number = Number(text.match(/第(\d+)題/)[1]);
    seen.push(number);
    await page.locator(".answer-button").nth(answers[number]).click();
    if (round < 31) {
      assert.match((await page.locator("#nextButton").textContent()).trim(), /下一回合/);
      await page.getByRole("button", { name: /下一回合/ }).click();
    }
  }
  await page.getByRole("button", { name: /查看戰果/ }).click();
  assert.equal(new Set(seen).size, 32);
  assert.equal((await page.locator("#correctStat").textContent()).trim(), "32/32");
  assert.equal((await page.locator("#accuracyStat").textContent()).trim(), "100%");
  assert.deepEqual(errors, []);
  await context.close();
});

test("Q43、Q44、Q45、Q46各自顯示完整共享題組且圖片可讀", { timeout: 60000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.evaluate(() => localStorage.setItem("capScienceFighter114Fit_wrong_v1", JSON.stringify([
    "114-science-q43", "114-science-q44", "114-science-q45", "114-science-q46"
  ])));
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /混合32題/ }).click();
  await page.getByRole("button", { name: /重練歷史錯題 4/ }).click();
  const sequence = [[43, "D"], [44, "C"], [45, "D"], [46, "D"]];
  for (let index = 0; index < sequence.length; index += 1) {
    const [number, letter] = sequence[index];
    await waitForMedia(page);
    assert.equal((await page.locator("#questionNumber").textContent()).trim(), `114會考第${number}題`);
    assert.equal(await page.locator("#questionMedia img").count(), 2);
    assert.equal(await page.locator("#questionMedia .context-label").count(), 1);
    const sources = await page.locator("#questionMedia img").evaluateAll((images) => images.map((image) => image.getAttribute("src")));
    assert.equal(sources[0], number <= 44 ? "assets/questions/context-p13-top.webp" : "assets/questions/context-p14-top.webp");
    const dimensions = await page.locator("#questionMedia img").evaluateAll((images) => images.map((image) => [image.complete, image.naturalWidth, image.naturalHeight]));
    assert.ok(dimensions.every(([complete, width, height]) => complete && width === 1264 && height > 120), JSON.stringify(dimensions));
    const fitMetrics = await page.locator("#questionMedia .image-button").evaluateAll((buttons) => buttons.map((button) => {
      const image = button.querySelector("img");
      const imageRect = image.getBoundingClientRect();
      return {
        availableWidth: button.clientWidth,
        imageWidth: imageRect.width,
        renderedRatio: imageRect.width / imageRect.height,
        naturalRatio: image.naturalWidth / image.naturalHeight,
        scrollWidth: button.scrollWidth
      };
    }));
    assert.ok(fitMetrics.every((metric) => metric.imageWidth >= metric.availableWidth - 16), JSON.stringify(fitMetrics));
    assert.ok(fitMetrics.every((metric) => Math.abs(metric.renderedRatio - metric.naturalRatio) < 0.01), JSON.stringify(fitMetrics));
    assert.ok(fitMetrics.every((metric) => metric.scrollWidth <= metric.availableWidth + 1), JSON.stringify(fitMetrics));
    await page.getByRole("button", { name: `選擇${letter}選項` }).click();
    if (index < sequence.length - 1) await page.getByRole("button", { name: /下一回合/ }).click();
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("34個唯一題圖與情境資產都可由瀏覽器解碼", { timeout: 60000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  const decoded = await page.evaluate(async () => {
    const sources = [...new Set(window.SCIENCE_QUESTIONS.flatMap((q) => [...q.contextImages, ...q.images]))];
    const results = await Promise.all(sources.map((src) => new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve({ src, width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => resolve({ src, width: 0, height: 0 });
      image.src = src;
    })));
    return results;
  });
  assert.equal(decoded.length, 34);
  assert.ok(decoded.every((item) => item.width === 1264 && item.height > 120), JSON.stringify(decoded.filter((item) => item.width !== 1264 || item.height <= 120)));
  const q18 = decoded.find((item) => item.src.endsWith("q018.webp"));
  assert.ok(q18 && q18.height > 540, JSON.stringify(q18));
  assert.deepEqual(errors, []);
  await context.close();
});

test("12題全答對可到結果畫面並保存最佳成績", { timeout: 60000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國一生物16題/ }).click();
  await page.getByRole("radio", { name: /12題快打/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  for (let round = 0; round < 12; round += 1) {
    const text = (await page.locator("#questionNumber").textContent()).trim();
    const number = Number(text.match(/第(\d+)題/)[1]);
    await page.locator(".answer-button").nth(answers[number]).click();
    if (round < 11) await page.getByRole("button", { name: /下一回合/ }).click();
  }
  await page.getByRole("button", { name: /查看戰果/ }).click();
  assert.equal((await page.locator("#correctStat").textContent()).trim(), "12/12");
  assert.equal((await page.locator("#accuracyStat").textContent()).trim(), "100%");
  assert.equal((await page.locator("#comboStat").textContent()).trim(), "12");
  assert.equal((await page.locator("#resultGrade").textContent()).trim(), "S");
  assert.equal(await page.evaluate(() => localStorage.getItem("capScienceFighter114Fit_best_v1")), "100");
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("capScienceFighter114Fit_wrong_v1"))), []);
  assert.deepEqual(errors, []);
  await context.close();
});

test("錯題使用新命名空間並依所選科目重練", { timeout: 30000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國二理化16題/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  await page.getByRole("button", { name: "選擇A選項" }).click();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("capScienceFighter114Fit_wrong_v1"))), ["114-science-q01"]);
  assert.equal(await page.evaluate(() => localStorage.getItem("capBioFighter_wrong_v1")), null);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國二理化16題/ }).click();
  await page.getByRole("button", { name: /重練歷史錯題 1/ }).click();
  assert.equal((await page.locator("#roundTotal").textContent()).trim(), "/1");
  assert.equal((await page.locator("#questionNumber").textContent()).trim(), "114會考第1題");
  assert.deepEqual(errors, []);
  await context.close();
});

test("全題模式全答錯仍必須完成16題", { timeout: 90000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國一生物16題/ }).click();
  await page.getByRole("radio", { name: /全題挑戰/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  const seen = [];
  for (let round = 0; round < 16; round += 1) {
    const text = (await page.locator("#questionNumber").textContent()).trim();
    const number = Number(text.match(/第(\d+)題/)[1]);
    seen.push(number);
    await page.locator(".answer-button").nth((answers[number] + 1) % 4).click();
    if (round < 15) {
      assert.match((await page.locator("#nextButton").textContent()).trim(), /下一回合/);
      await page.getByRole("button", { name: /下一回合/ }).click();
    }
  }
  await page.getByRole("button", { name: /查看戰果/ }).click();
  assert.equal(new Set(seen).size, 16);
  assert.equal((await page.locator("#correctStat").textContent()).trim(), "0/16");
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("capScienceFighter114Fit_wrong_v1")))).length, 16);
  assert.deepEqual(errors, []);
  await context.close();
});

test("16題錯題重練全答錯也必須完整呈現", { timeout: 90000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage();
  const biologyIds = [3, 7, 8, 12, 20, 22, 24, 27, 30, 34, 35, 36, 38, 43, 45, 46]
    .map((number) => `114-science-q${String(number).padStart(2, "0")}`);
  await page.evaluate((ids) => localStorage.setItem("capScienceFighter114Fit_wrong_v1", JSON.stringify(ids)), biologyIds);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /PRESS START/ }).click();
  await page.getByRole("radio", { name: /國一生物16題/ }).click();
  await page.getByRole("button", { name: /重練歷史錯題 16/ }).click();
  const seen = [];
  for (let round = 0; round < 16; round += 1) {
    const text = (await page.locator("#questionNumber").textContent()).trim();
    const number = Number(text.match(/第(\d+)題/)[1]);
    seen.push(number);
    await page.locator(".answer-button").nth((answers[number] + 1) % 4).click();
    if (round < 15) {
      assert.match((await page.locator("#nextButton").textContent()).trim(), /下一回合/);
      await page.getByRole("button", { name: /下一回合/ }).click();
    }
  }
  await page.getByRole("button", { name: /查看戰果/ }).click();
  assert.equal(new Set(seen).size, 16);
  assert.equal((await page.locator("#correctStat").textContent()).trim(), "0/16");
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("capScienceFighter114Fit_wrong_v1")))).length, 16);
  assert.deepEqual(errors, []);
  await context.close();
});

test("360px手機預設顯示完整題圖、點圖才開啟原尺寸放大檢視", { timeout: 45000 }, async (t) => {
  if (!browser) return t.skip("找不到Edge/Chromium");
  const { context, page, errors } = await deterministicPage({ width: 360, height: 800 });
  await page.getByRole("button", { name: /PRESS START/ }).click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const subjectBoxes = await page.locator(".mode-option").evaluateAll((nodes) => nodes.map((node) => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
  assert.ok(subjectBoxes.every((box) => box.width >= 96 && box.height >= 44), JSON.stringify(subjectBoxes));
  const toolbarBoxes = await page.locator(".topbar button").evaluateAll((nodes) => nodes.map((node) => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
  assert.ok(toolbarBoxes.every((box) => box.width >= 44 && box.height >= 44), JSON.stringify(toolbarBoxes));
  await page.locator("#motionButton").click();
  await page.locator("#contrastButton").click();
  assert.equal(await page.locator("body").evaluate((body) => body.classList.contains("reduce-motion")), true);
  assert.equal(await page.locator("body").evaluate((body) => body.classList.contains("high-contrast")), true);
  await page.getByRole("radio", { name: /國二理化16題/ }).click();
  await page.getByRole("button", { name: /開始對戰/ }).click();
  await waitForMedia(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const minAnswerHeight = Math.min(...await page.locator(".answer-button").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height)));
  assert.ok(minAnswerHeight >= 44, String(minAnswerHeight));
  await page.getByText("題圖已完整顯示 · 字太小可點圖放大").waitFor();
  const metrics = await page.locator("#questionMedia .image-button").first().evaluate((button) => {
    const image = button.querySelector("img");
    const buttonRect = button.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    return {
      buttonWidth: buttonRect.width,
      clientWidth: button.clientWidth,
      imageWidth: imageRect.width,
      imageHeight: imageRect.height,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      scrollWidth: button.scrollWidth,
      fullWidthVisible: imageRect.left >= buttonRect.left && imageRect.right <= buttonRect.right,
      pageWidth: document.documentElement.scrollWidth,
      viewport: innerWidth,
      touchAction: getComputedStyle(button).touchAction
    };
  });
  assert.ok(metrics.pageWidth <= metrics.viewport, JSON.stringify(metrics));
  assert.ok(metrics.buttonWidth <= 336 && metrics.buttonWidth > 250, JSON.stringify(metrics));
  assert.equal(metrics.fullWidthVisible, true, JSON.stringify(metrics));
  assert.ok(metrics.imageWidth <= metrics.clientWidth && metrics.imageWidth >= 280, JSON.stringify(metrics));
  assert.ok(metrics.scrollWidth <= metrics.clientWidth + 1, JSON.stringify(metrics));
  assert.ok(Math.abs((metrics.imageWidth / metrics.imageHeight) - (metrics.naturalWidth / metrics.naturalHeight)) < 0.01, JSON.stringify(metrics));
  assert.equal(metrics.touchAction, "manipulation");

  await page.locator("#questionMedia .image-button").first().click();
  await page.locator("#lightbox[open]").waitFor({ state: "visible" });
  await page.getByText("左右／上下滑動查看大圖").waitFor({ state: "visible" });
  const zoom = await page.locator("#lightbox").evaluate((dialog) => {
    const image = dialog.querySelector("img");
    return {
      imageWidth: image.getBoundingClientRect().width,
      imageClientWidth: image.clientWidth,
      naturalWidth: image.naturalWidth,
      scrollWidth: dialog.scrollWidth,
      clientWidth: dialog.clientWidth,
      touchAction: getComputedStyle(dialog).touchAction
    };
  });
  assert.equal(zoom.imageClientWidth, zoom.naturalWidth, JSON.stringify(zoom));
  assert.ok(zoom.scrollWidth > zoom.clientWidth, JSON.stringify(zoom));
  assert.equal(zoom.touchAction, "pan-x pan-y");
  await page.locator("#lightbox").evaluate((dialog) => dialog.scrollTo(500, 200));
  await page.waitForFunction(() => document.getElementById("lightbox").scrollLeft >= 400);
  await page.locator("#lightboxClose").click();
  await page.locator("#questionMedia .image-button").first().click();
  await page.locator("#lightbox[open]").waitFor({ state: "visible" });
  const reopenedPosition = await page.locator("#lightbox").evaluate((dialog) => ({ left: dialog.scrollLeft, top: dialog.scrollTop }));
  assert.deepEqual(reopenedPosition, { left: 0, top: 0 });
  await page.locator("#lightboxClose").click();

  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("body").evaluate((body) => body.classList.contains("reduce-motion")), true);
  assert.equal(await page.locator("body").evaluate((body) => body.classList.contains("high-contrast")), true);
  assert.deepEqual(errors, []);
  await context.close();
});
