(() => {
  "use strict";

  const RAW_QUESTIONS = Array.isArray(window.SCIENCE_QUESTIONS) ? window.SCIENCE_QUESTIONS : [];
  const ACCESSIBILITY = new Map(
    (Array.isArray(window.SCIENCE_ACCESSIBILITY) ? window.SCIENCE_ACCESSIBILITY : [])
      .map((item) => [item.number, item])
  );
  const QUESTIONS = RAW_QUESTIONS.map((question) => ({ ...question, ...(ACCESSIBILITY.get(question.number) || {}) }));
  const LETTERS = ["A", "B", "C", "D"];
  const STORAGE = {
    wrong: "capScienceFighter114Fit_wrong_v1",
    best: "capScienceFighter114Fit_best_v1",
    prefs: "capScienceFighter114Fit_prefs_v1"
  };

  const FIGHTERS = [
    {
      id: "mendel", name: "孟德爾", title: "遺傳連擊師", icon: "🧬",
      color: "#a98bff", glow: "rgba(169,139,255,.45)",
      passive: "豌豆連擊｜連續答對第2題起，每次攻擊傷害＋3。",
      special: "顯性爆發｜造成18點直接傷害。"
    },
    {
      id: "curie", name: "居禮夫人", title: "元素能量使", icon: "⚗️",
      color: "#63f5a5", glow: "rgba(99,245,165,.42)",
      passive: "能量淬鍊｜每次答對獲得35%大招能量。",
      special: "鐳光脈衝｜造成20點直接傷害。"
    },
    {
      id: "newton", name: "牛頓", title: "力學守衛者", icon: "🍎",
      color: "#50dcff", glow: "rgba(80,220,255,.42)",
      passive: "慣性護盾｜每場第一次答錯不扣血。",
      special: "萬有引力｜造成15點傷害並恢復8點生命。"
    }
  ];

  const $ = (id) => document.getElementById(id);
  const screens = [$("splashScreen"), $("setupScreen"), $("battleScreen"), $("resultScreen")];
  const state = {
    fighterId: "mendel", subject: "all", lengthMode: "quick", deck: [], index: 0,
    playerHp: 100, bossHp: 100, bossMax: 100, streak: 0, maxStreak: 0,
    energy: 0, correct: 0, attempted: 0, answerLocked: false, timer: 40,
    timerId: null, timerDeadline: 0, endTimeoutId: null, newtonShieldUsed: false,
    sound: true, reducedMotion: false, highContrast: false, retryMode: false
  };

  function safeParse(value, fallback) {
    try { return JSON.parse(value) ?? fallback; } catch { return fallback; }
  }

  const memoryStorage = new Map();
  function storageGet(key) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null) memoryStorage.set(key, value);
      return value ?? memoryStorage.get(key) ?? null;
    } catch {
      return memoryStorage.get(key) ?? null;
    }
  }

  function storageSet(key, value) {
    const text = String(value);
    memoryStorage.set(key, text);
    try { localStorage.setItem(key, text); } catch { /* in-memory fallback */ }
  }

  function getWrongIds() {
    const value = safeParse(storageGet(STORAGE.wrong), []);
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);
  }

  function saveWrongIds(set) {
    storageSet(STORAGE.wrong, JSON.stringify([...set]));
    updateWrongButtons();
  }

  function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function currentFighter() {
    return FIGHTERS.find((fighter) => fighter.id === state.fighterId) || FIGHTERS[0];
  }

  function subjectQuestions() {
    return state.subject === "all" ? QUESTIONS : QUESTIONS.filter((question) => question.subject === state.subject);
  }

  function showScreen(screen) {
    screens.forEach((item) => { item.hidden = item !== screen; });
    window.scrollTo({ top: 0, behavior: state.reducedMotion ? "auto" : "smooth" });
    const heading = screen.querySelector("h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  function playTone(kind = "select") {
    if (!state.sound) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const settings = {
        select: [330, 0.05], correct: [660, 0.12], wrong: [120, 0.16], special: [880, 0.22]
      }[kind] || [330, 0.05];
      oscillator.frequency.setValueAtTime(settings[0], context.currentTime);
      if (kind === "correct" || kind === "special") {
        oscillator.frequency.exponentialRampToValueAtTime(settings[0] * 1.6, context.currentTime + settings[1]);
      }
      gain.gain.setValueAtTime(0.045, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + settings[1]);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + settings[1]);
      oscillator.addEventListener("ended", () => context.close());
    } catch {
      // Sound is optional and remains local to the browser.
    }
  }

  function renderFighters(focusSelected = false) {
    const grid = $("fighterGrid");
    grid.replaceChildren();
    FIGHTERS.forEach((fighter) => {
      const selected = state.fighterId === fighter.id;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "fighter-option";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(selected));
      button.tabIndex = selected ? 0 : -1;
      button.style.setProperty("--fighter-color", fighter.color);
      button.style.setProperty("--fighter-glow", fighter.glow);
      button.dataset.fighterId = fighter.id;
      button.innerHTML = `
        <span class="selected-tag">已選擇</span>
        <span class="fighter-visual" aria-hidden="true">${fighter.icon}</span>
        <span class="fighter-copy">
          <span>${fighter.title}</span><h2>${fighter.name}</h2>
          <p><strong>被動</strong>　${fighter.passive}</p>
          <p><strong>大招</strong>　${fighter.special}</p>
        </span>`;
      button.addEventListener("click", () => {
        state.fighterId = fighter.id;
        renderFighters(true);
        playTone("select");
      });
      grid.append(button);
    });
    if (focusSelected) grid.querySelector("[aria-checked='true']")?.focus();
  }

  function renderModeControls() {
    document.querySelectorAll("[data-subject]").forEach((button) => {
      const selected = button.dataset.subject === state.subject;
      button.setAttribute("aria-checked", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    document.querySelectorAll("[data-length]").forEach((button) => {
      const selected = button.dataset.length === state.lengthMode;
      button.setAttribute("aria-checked", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    const subjectText = { all: "混合題庫", biology: "國一生物", physics: "國二理化" }[state.subject];
    const lengthText = state.lengthMode === "quick" ? "12題快打" : `全題挑戰（${subjectQuestions().length}題）`;
    $("modeSummary").textContent = `${subjectText}｜${lengthText}｜每題40秒｜答完顯示詳解與常見誤區`;
    updateWrongButtons();
  }

  function updateWrongButtons() {
    const wrong = getWrongIds();
    const allowed = new Set(subjectQuestions().map((question) => question.id));
    const count = [...wrong].filter((id) => allowed.has(id)).length;
    $("wrongCount").textContent = String(count);
    $("retryWrongButton").disabled = count === 0;
    $("resultWrongButton").disabled = count === 0;
  }

  function stopTimer() {
    if (state.timerId) window.clearInterval(state.timerId);
    state.timerId = null;
    state.timerDeadline = 0;
  }

  function cancelEndTimeout() {
    if (state.endTimeoutId) window.clearTimeout(state.endTimeoutId);
    state.endTimeoutId = null;
  }

  function showSetup() {
    stopTimer();
    cancelEndTimeout();
    renderFighters();
    renderModeControls();
    showScreen($("setupScreen"));
  }

  function startBattle(retryWrong = false) {
    cancelEndTimeout();
    let pool = subjectQuestions();
    if (retryWrong) {
      const wrong = getWrongIds();
      pool = pool.filter((question) => wrong.has(question.id));
      if (!pool.length) {
        showSetup();
        return;
      }
    }
    if (!retryWrong && state.lengthMode === "quick" && state.subject === "all") {
      const biology = shuffle(QUESTIONS.filter((question) => question.subject === "biology")).slice(0, 6);
      const physics = shuffle(QUESTIONS.filter((question) => question.subject === "physics")).slice(0, 6);
      state.deck = shuffle([...biology, ...physics]);
    } else {
      state.deck = shuffle(pool);
      if (!retryWrong && state.lengthMode === "quick") state.deck = state.deck.slice(0, 12);
    }
    state.index = 0;
    state.playerHp = 100;
    state.bossMax = Math.max(72, state.deck.length * 12);
    state.bossHp = state.bossMax;
    state.streak = 0;
    state.maxStreak = 0;
    state.energy = 0;
    state.correct = 0;
    state.attempted = 0;
    state.answerLocked = false;
    state.newtonShieldUsed = false;
    state.retryMode = retryWrong;
    const fighter = currentFighter();
    $("playerPortrait").textContent = fighter.icon;
    $("arenaPlayer").textContent = fighter.icon;
    $("playerName").textContent = fighter.name;
    showScreen($("battleScreen"));
    updateHud();
    renderQuestion();
    playTone("select");
  }

  function updateHud() {
    const playerPercent = Math.max(0, state.playerHp);
    const bossPercent = Math.max(0, (state.bossHp / state.bossMax) * 100);
    $("playerHpBar").style.width = `${playerPercent}%`;
    $("bossHpBar").style.width = `${bossPercent}%`;
    $("playerHpText").textContent = `${Math.max(0, state.playerHp)} / 100`;
    $("bossHpText").textContent = `${Math.max(0, state.bossHp)} / ${state.bossMax}`;
    $("streakLabel").textContent = `COMBO ${state.streak}`;
    $("energyBar").style.width = `${state.energy}%`;
    $("energyText").textContent = `${state.energy}%`;
    const ready = state.energy >= 100;
    $("specialButton").disabled = !ready || state.answerLocked;
    $("specialButton").textContent = ready ? `⚡ ${specialName()}` : "⚡ 大招尚未充滿";
  }

  function specialName() {
    return { mendel: "顯性爆發", curie: "鐳光脈衝", newton: "萬有引力" }[state.fighterId];
  }

  function makeImageButton(src, label, isContext = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "image-button";
    button.setAttribute("aria-label", `放大${label}`);
    if (isContext) {
      const contextLabel = document.createElement("span");
      contextLabel.className = "context-label";
      contextLabel.textContent = "共用題組資料（作答必讀）";
      button.append(contextLabel);
    }
    const image = document.createElement("img");
    image.src = src;
    image.alt = label;
    image.loading = "eager";
    image.decoding = "async";
    image.addEventListener("error", () => {
      button.disabled = true;
      button.textContent = `題圖載入失敗：${src}`;
    });
    button.append(image);
    button.addEventListener("click", () => openLightbox(src, label));
    return button;
  }

  function bossKnockoutEndsBattle() {
    return !state.retryMode && state.lengthMode === "quick" && state.bossHp <= 0;
  }

  function playerKnockoutEndsBattle() {
    return !state.retryMode && state.lengthMode === "quick" && state.playerHp <= 0;
  }

  function renderAccessibleQuestion(question) {
    const region = $("accessibleQuestion");
    region.replaceChildren();
    const heading = document.createElement("h2");
    heading.tabIndex = -1;
    heading.textContent = `第${question.number}題：${question.stem || "題幹文字尚未提供"}`;
    region.append(heading);
    if (question.contextText) {
      const context = document.createElement("p");
      context.textContent = `共用情境：${question.contextText}`;
      region.append(context);
    }
    const visual = document.createElement("p");
    visual.textContent = `圖表文字說明：${question.visualDescription || "請參考官方題圖。"}`;
    region.append(visual);
    const list = document.createElement("ol");
    list.setAttribute("aria-label", "本題四個選項");
    (question.choices || []).forEach((choice, index) => {
      const item = document.createElement("li");
      item.textContent = `${LETTERS[index]}：${choice}`;
      list.append(item);
    });
    region.append(list);
    heading.focus({ preventScroll: true });
  }

  function renderQuestion() {
    stopTimer();
    cancelEndTimeout();
    if (state.index >= state.deck.length || playerKnockoutEndsBattle() || bossKnockoutEndsBattle()) {
      finishBattle();
      return;
    }
    state.answerLocked = false;
    const question = state.deck[state.index];
    $("roundNumber").textContent = String(state.index + 1);
    $("roundTotal").textContent = `/${state.deck.length}`;
    $("subjectChip").textContent = question.subjectLabel;
    $("unitChip").textContent = question.unit;
    $("questionNumber").textContent = `114會考第${question.number}題`;
    $("difficultyChip").textContent = question.difficulty;
    $("feedbackPanel").hidden = true;
    renderAccessibleQuestion(question);

    const media = $("questionMedia");
    media.replaceChildren();
    question.contextImages.forEach((src, index) => {
      media.append(makeImageButton(src, `第${question.number}題共用資料${index + 1}`, true));
    });
    question.images.forEach((src, index) => {
      media.append(makeImageButton(src, `114年會考自然科第${question.number}題題圖${index + 1}`));
    });

    const answerGrid = $("answerGrid");
    answerGrid.replaceChildren();
    LETTERS.forEach((letter, answerIndex) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "answer-button";
      button.dataset.answerIndex = String(answerIndex);
      button.setAttribute("aria-label", `選擇${letter}選項：${question.choices?.[answerIndex] || "選項文字尚未提供"}`);
      button.innerHTML = `<span>${letter}</span>`;
      button.addEventListener("click", () => submitAnswer(answerIndex));
      answerGrid.append(button);
    });
    updateHud();
    startTimer();
  }

  function syncTimer() {
    if (!state.timerDeadline || state.answerLocked) return;
    state.timer = Math.max(0, Math.ceil((state.timerDeadline - Date.now()) / 1000));
    updateTimer();
    if (state.timer <= 0) submitAnswer(-1);
  }

  function startTimer() {
    state.timer = 40;
    state.timerDeadline = Date.now() + 40000;
    updateTimer();
    state.timerId = window.setInterval(syncTimer, 250);
  }

  function updateTimer() {
    $("timerText").textContent = String(Math.max(0, state.timer));
    $("timerBar").style.width = `${Math.max(0, state.timer / 40 * 100)}%`;
    $("timerBar").style.background = state.timer <= 10 ? "var(--danger)" : "var(--warning)";
  }

  function animateCombat(attacker, damage, label) {
    const player = $("arenaPlayer");
    const boss = $("arenaBoss");
    player.classList.remove("attack", "hit");
    boss.classList.remove("attack", "hit");
    void player.offsetWidth;
    if (attacker === "player") {
      player.classList.add("attack");
      boss.classList.add("hit");
    } else {
      boss.classList.add("attack");
      player.classList.add("hit");
    }
    const impact = $("impactText");
    impact.textContent = damage > 0 ? `${label} -${damage}` : label;
    impact.classList.remove("show");
    void impact.offsetWidth;
    impact.classList.add("show");
  }

  function submitAnswer(selectedIndex) {
    if (state.answerLocked) return;
    state.answerLocked = true;
    stopTimer();
    state.attempted += 1;
    const question = state.deck[state.index];
    const correct = selectedIndex === question.answer;
    const wrongIds = getWrongIds();
    let damage = 0;
    let verdict = "";

    if (correct) {
      state.correct += 1;
      state.streak += 1;
      state.maxStreak = Math.max(state.maxStreak, state.streak);
      damage = 10;
      if (state.fighterId === "mendel" && state.streak >= 2) damage += 3;
      state.bossHp = Math.max(0, state.bossHp - damage);
      state.energy = Math.min(100, state.energy + (state.fighterId === "curie" ? 35 : 25));
      wrongIds.delete(question.id);
      verdict = "正確命中！";
      playTone("correct");
      animateCombat("player", damage, state.streak >= 2 ? `${state.streak} COMBO` : "HIT");
    } else {
      state.streak = 0;
      state.energy = Math.min(100, state.energy + 15);
      wrongIds.add(question.id);
      const shielded = state.fighterId === "newton" && !state.newtonShieldUsed;
      if (shielded) {
        state.newtonShieldUsed = true;
        verdict = "慣性護盾！";
        animateCombat("boss", 0, "BLOCK");
      } else {
        damage = 12;
        state.playerHp = Math.max(0, state.playerHp - damage);
        verdict = selectedIndex < 0 ? "時間到！" : "遭到反擊！";
        animateCombat("boss", damage, "COUNTER");
      }
      playTone("wrong");
    }
    saveWrongIds(wrongIds);

    const buttons = [...$("answerGrid").querySelectorAll("button")];
    buttons.forEach((button, index) => {
      button.disabled = true;
      if (index === question.answer) button.classList.add("correct");
      if (index === selectedIndex && !correct) button.classList.add("wrong");
    });
    $("feedbackVerdict").textContent = correct ? "✓" : "✕";
    $("feedbackVerdict").style.color = correct ? "var(--bio)" : "var(--danger)";
    $("feedbackTitle").textContent = `${verdict}　正解 ${LETTERS[question.answer]}`;
    $("feedbackExplanation").textContent = question.explanation;
    $("feedbackTrap").textContent = question.trap;
    $("nextButton").textContent = (state.index + 1 >= state.deck.length || playerKnockoutEndsBattle() || bossKnockoutEndsBattle()) ? "查看戰果 ▶" : "下一回合 ▶";
    $("feedbackPanel").hidden = false;
    updateHud();
    $("feedbackPanel").scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth", block: "nearest" });
  }

  function nextQuestion() {
    if (!state.answerLocked) return;
    state.index += 1;
    renderQuestion();
  }

  function useSpecial() {
    if (state.energy < 100 || state.answerLocked) return;
    state.energy = 0;
    const message = specialName();
    if (state.fighterId === "mendel") {
      state.bossHp = Math.max(0, state.bossHp - 18);
      animateCombat("player", 18, "DOMINANT");
    } else if (state.fighterId === "curie") {
      state.bossHp = Math.max(0, state.bossHp - 20);
      animateCombat("player", 20, "RADIANT");
    } else {
      state.bossHp = Math.max(0, state.bossHp - 15);
      const healed = Math.min(8, 100 - state.playerHp);
      state.playerHp += healed;
      animateCombat("player", 15, `GRAVITY +${healed}`);
    }
    playTone("special");
    updateHud();
    $("specialButton").textContent = `已施放：${message}`;
    if (bossKnockoutEndsBattle()) {
      stopTimer();
      state.endTimeoutId = window.setTimeout(() => {
        state.endTimeoutId = null;
        finishBattle();
      }, state.reducedMotion ? 0 : 500);
    }
  }

  function finishBattle() {
    stopTimer();
    cancelEndTimeout();
    const attempted = Math.max(1, state.attempted);
    const accuracy = Math.round(state.correct / attempted * 100);
    const previousBest = Number(storageGet(STORAGE.best)) || 0;
    const best = Math.max(previousBest, accuracy);
    storageSet(STORAGE.best, String(best));
    const grade = accuracy >= 90 ? "S" : accuracy >= 80 ? "A" : accuracy >= 70 ? "B" : accuracy >= 60 ? "C" : "D";
    const won = state.bossHp <= 0 || (state.playerHp > 0 && accuracy >= 70);
    $("resultGrade").textContent = grade;
    $("resultTitle").textContent = won ? "挑戰成功！" : "再修煉一場！";
    $("resultMessage").textContent = won
      ? "你已把科學知識轉成攻擊力。用錯題重練完成最後補強。"
      : "魔王還沒倒下，但每一道錯題都已存進本機訓練清單。";
    $("correctStat").textContent = `${state.correct}/${state.attempted}`;
    $("accuracyStat").textContent = `${accuracy}%`;
    $("comboStat").textContent = String(state.maxStreak);
    $("bestStat").textContent = `${best}%`;
    updateWrongButtons();
    showScreen($("resultScreen"));
  }

  function openLightbox(src, alt) {
    const lightbox = $("lightbox");
    $("lightboxImage").src = src;
    $("lightboxImage").alt = alt;
    lightbox.scrollTo(0, 0);
    lightbox.showModal();
    lightbox.scrollTo(0, 0);
  }

  function renderPrefs() {
    document.body.classList.toggle("reduce-motion", state.reducedMotion);
    document.body.classList.toggle("high-contrast", state.highContrast);
    $("soundButton").setAttribute("aria-pressed", String(state.sound));
    $("soundButton").textContent = state.sound ? "🔊" : "🔇";
    $("motionButton").setAttribute("aria-pressed", String(state.reducedMotion));
    $("contrastButton").setAttribute("aria-pressed", String(state.highContrast));
  }

  function loadPrefs() {
    const prefs = safeParse(storageGet(STORAGE.prefs), {});
    state.sound = prefs.sound !== false;
    state.reducedMotion = prefs.reducedMotion === true || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    state.highContrast = prefs.highContrast === true;
    renderPrefs();
  }

  function savePrefs() {
    storageSet(STORAGE.prefs, JSON.stringify({
      sound: state.sound, reducedMotion: state.reducedMotion, highContrast: state.highContrast
    }));
  }

  function moveRadioFocus(event, selector) {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const options = [...event.currentTarget.querySelectorAll(selector)];
    const current = options.indexOf(event.target.closest(selector));
    if (current < 0 || !options.length) return;
    event.preventDefault();
    let next = current;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = options.length - 1;
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (current + 1) % options.length;
    else next = (current - 1 + options.length) % options.length;
    options[next].click();
    const selected = event.currentTarget.querySelector("[aria-checked='true']");
    selected?.focus();
  }

  $("pressStart").addEventListener("click", showSetup);
  $("homeButton").addEventListener("click", showSetup);
  $("startBattleButton").addEventListener("click", () => startBattle(false));
  $("retryWrongButton").addEventListener("click", () => startBattle(true));
  $("resultWrongButton").addEventListener("click", () => startBattle(true));
  $("playAgainButton").addEventListener("click", showSetup);
  $("nextButton").addEventListener("click", nextQuestion);
  $("specialButton").addEventListener("click", useSpecial);
  $("lightboxClose").addEventListener("click", () => $("lightbox").close());
  $("lightbox").addEventListener("click", (event) => {
    if (event.target === $("lightbox")) $("lightbox").close();
  });
  document.querySelectorAll("[data-subject]").forEach((button) => {
    button.addEventListener("click", () => {
      state.subject = button.dataset.subject;
      renderModeControls();
      playTone("select");
    });
  });
  document.querySelectorAll("[data-length]").forEach((button) => {
    button.addEventListener("click", () => {
      state.lengthMode = button.dataset.length;
      renderModeControls();
      playTone("select");
    });
  });
  $("fighterGrid").addEventListener("keydown", (event) => moveRadioFocus(event, ".fighter-option"));
  $("subjectModeGrid").addEventListener("keydown", (event) => moveRadioFocus(event, "[data-subject]"));
  $("lengthModeGrid").addEventListener("keydown", (event) => moveRadioFocus(event, "[data-length]"));
  $("soundButton").addEventListener("click", () => {
    state.sound = !state.sound;
    renderPrefs();
    savePrefs();
    if (state.sound) playTone("select");
  });
  $("motionButton").addEventListener("click", () => {
    state.reducedMotion = !state.reducedMotion;
    renderPrefs();
    savePrefs();
  });
  $("contrastButton").addEventListener("click", () => {
    state.highContrast = !state.highContrast;
    renderPrefs();
    savePrefs();
  });
  document.addEventListener("keydown", (event) => {
    const lightboxOpen = $("lightbox").open;
    if (lightboxOpen || event.altKey || event.ctrlKey || event.metaKey) return;
    const interactive = event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [role='radio']");
    if (!$("battleScreen").hidden && !state.answerLocked && !interactive) {
      const index = LETTERS.indexOf(event.key.toUpperCase());
      if (index >= 0) submitAnswer(index);
    } else if (!$("battleScreen").hidden && !$("feedbackPanel").hidden && event.key === "Enter") {
      const mayAdvance = !interactive || event.target === $("nextButton");
      if (mayAdvance) {
        event.preventDefault();
        nextQuestion();
      }
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncTimer();
  });

  loadPrefs();
  renderFighters();
  renderModeControls();
  if (!QUESTIONS.length) {
    $("pressStart").disabled = true;
    $("pressStart").textContent = "題庫載入失敗";
  }
})();
