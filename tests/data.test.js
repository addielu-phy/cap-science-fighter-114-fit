"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const biologyNumbers = [3, 7, 8, 12, 20, 22, 24, 27, 30, 34, 35, 36, 38, 43, 45, 46];
const physicsNumbers = [1, 2, 4, 11, 14, 17, 18, 19, 21, 26, 28, 29, 32, 39, 40, 44];
const answerLetters = {
  1: "C", 2: "B", 3: "A", 4: "A", 7: "B", 8: "A", 11: "C", 12: "C",
  14: "C", 17: "A", 18: "C", 19: "C", 20: "B", 21: "D", 22: "C",
  24: "A", 26: "D", 27: "D", 28: "B", 29: "D", 30: "A", 32: "B",
  34: "D", 35: "A", 36: "A", 38: "C", 39: "C", 40: "A", 43: "D",
  44: "C", 45: "D", 46: "D"
};
const letters = ["A", "B", "C", "D"];

function loadQuestions() {
  const accessibilityFilename = path.join(root, "accessibility.js");
  const questionsFilename = path.join(root, "questions.js");
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(accessibilityFilename, "utf8"), sandbox, { filename: accessibilityFilename });
  vm.runInNewContext(fs.readFileSync(questionsFilename, "utf8"), sandbox, { filename: questionsFilename });
  const accessibility = new Map(sandbox.window.SCIENCE_ACCESSIBILITY.map((item) => [item.number, item]));
  return sandbox.window.SCIENCE_QUESTIONS.map((question) => ({ ...question, ...accessibility.get(question.number) }));
}

test("題庫精確收錄16題生物與16題理化且正答吻合官方", () => {
  const questions = loadQuestions();
  assert.ok(Array.isArray(questions));
  assert.equal(questions.length, 32);
  assert.equal(new Set(questions.map((q) => q.id)).size, 32);

  const biology = Array.from(questions.filter((q) => q.subject === "biology"), (q) => q.number).sort((a, b) => a - b);
  const physics = Array.from(questions.filter((q) => q.subject === "physics"), (q) => q.number).sort((a, b) => a - b);
  assert.deepEqual(biology, biologyNumbers);
  assert.deepEqual(physics, physicsNumbers);

  for (const question of questions) {
    assert.equal(question.id, `114-science-q${String(question.number).padStart(2, "0")}`);
    assert.equal(letters[question.answer], answerLetters[question.number], `Q${question.number}正答`);
    assert.ok(["基礎", "中等", "困難"].includes(question.difficulty));
    assert.ok(typeof question.unit === "string" && question.unit.length >= 2);
    assert.ok(typeof question.explanation === "string" && question.explanation.length >= 25, `Q${question.number}詳解`);
    assert.ok(typeof question.trap === "string" && question.trap.length >= 12, `Q${question.number}易錯提醒`);
    assert.ok(typeof question.stem === "string" && question.stem.length >= 8, `Q${question.number}語意題幹`);
    assert.equal(Array.isArray(question.choices) ? question.choices.length : 0, 4, `Q${question.number}語意選項`);
    assert.ok(question.choices.every((choice) => typeof choice === "string" && choice.length >= 1), `Q${question.number}選項文字`);
    assert.ok(typeof question.visualDescription === "string" && question.visualDescription.length >= 8, `Q${question.number}圖表描述`);
    assert.equal(typeof question.contextText, "string", `Q${question.number}情境文字欄`);
    assert.equal(question.images.length, 1);
    for (const src of [...question.contextImages, ...question.images]) {
      assert.ok(src.startsWith("assets/questions/"));
      assert.ok(fs.existsSync(path.join(root, src)), `${src}不存在`);
    }
  }
});

test("Q34詳解只引用表七實際提供的分類證據", () => {
  const q34 = loadQuestions().find((question) => question.number === 34);
  assert.match(q34.explanation, /細胞核/);
  assert.match(q34.explanation, /菌絲/);
  assert.match(q34.explanation, /葉綠素/);
  assert.doesNotMatch(q34.explanation, /細胞壁|營養方式/);
});

test("共享題組在每一道相依題都具備完整情境關聯", () => {
  const questions = loadQuestions();
  const byNumber = new Map(questions.map((q) => [q.number, q]));
  for (const number of [43, 44]) {
    assert.deepEqual(Array.from(byNumber.get(number).contextImages), ["assets/questions/context-p13-top.webp"]);
  }
  for (const number of [45, 46]) {
    assert.deepEqual(Array.from(byNumber.get(number).contextImages), ["assets/questions/context-p14-top.webp"]);
  }
  for (const question of questions.filter((q) => ![43, 44, 45, 46].includes(q.number))) {
    assert.deepEqual(Array.from(question.contextImages), [], `Q${question.number}不應有共享情境`);
  }
});

test("完整題圖版使用獨立產品名稱與瀏覽器儲存空間", () => {
  const packageData = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");

  assert.equal(packageData.name, "cap-science-fighter-114-fit");
  assert.match(packageData.description, /完整題圖/);
  assert.match(html, /完整題圖版/);
  assert.match(html, /題圖已完整顯示 · 字太小可點圖放大/);
  assert.match(app, /capScienceFighter114Fit_wrong_v1/);
  assert.match(app, /capScienceFighter114Fit_best_v1/);
  assert.match(app, /capScienceFighter114Fit_prefs_v1/);
  assert.doesNotMatch(app, /capScienceFighter114_(wrong|best|prefs)_v1/);
  assert.match(readme, /預設完整顯示/);
  assert.match(readme, /capScienceFighter114Fit_wrong_v1/);
});
