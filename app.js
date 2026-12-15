(() => {
  "use strict";

  const QUOTES = [
    "Deep focus beats frantic cramming. One question at a time.",
    "Every GATE PYQ solved sharpens your intuition for the real exam.",
    "Mistakes during practice are free marks in the exam hall.",
    "Stay calm, read the constraints twice, and trust your fundamentals.",
    "Consistency compounds: 15 focused questions a day changes everything.",
    "Breathe. Understand the 'why' behind the answer, not just the key.",
  ];

  const STORAGE_KEY = "gate_sanctuary_state_v2";
  const LEGACY_STORAGE_KEY = "gate_sanctuary_state_v1";

  const state = {
    papers: (window.GATE_DATA && window.GATE_DATA.papers) || [],
    paperId: "",
    inWorkspace: false,
    viewMode: "single", // "single" | "list"
    currentQNo: 1,
    masterShowAnswers: false,
    openSolutions: {}, // key: `${paperId}:${qno}` -> boolean
    attempts: {},      // key: `${paperId}:${qno}` -> { value, correct }
    bookmarks: {},     // key: `${paperId}:${qno}` -> boolean
    notes: {},         // key: `${paperId}:${qno}` -> string
    aiSolutions: {},   // key: `${paperId}:${qno}` -> string
    aiProvider: "openai",
    openaiKey: "",
    geminiKey: "",
    ollamaUrl: "http://localhost:11434",
    ollamaModel: "llama3.2",
    theme: "paper",
    imgWidth: 760,
    filterSection: "ALL",
    filterType: "ALL",
    filterTopic: "ALL",
    filterBookmarks: false,
    searchQuery: "",
    quoteIndex: 0,
    pomoBaseSeconds: 25 * 60,
    pomoSeconds: 25 * 60,
    pomoRunning: false,
    pomoInterval: null,
    qTimes: {},        // key: `${paperId}:${qno}` -> seconds
    qTimerPaused: false,
    qTargetMins: 2,
    alarmTone: "bell",
  };

  // --- Persistence ---
  function loadState() {
    try {
      let saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!saved) {
        // Migrate settings/keys from v1 while starting practice attempts fresh at 0
        const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "{}");
        saved = {
          paperId: legacy.paperId,
          theme: legacy.theme,
          imgWidth: legacy.imgWidth,
          aiSolutions: legacy.aiSolutions,
          aiProvider: legacy.aiProvider,
          openaiKey: legacy.openaiKey,
          geminiKey: legacy.geminiKey,
          ollamaUrl: legacy.ollamaUrl,
          ollamaModel: legacy.ollamaModel,
        };
      }
      if (saved.paperId) state.paperId = saved.paperId;
      if (saved.theme) state.theme = saved.theme;
      if (saved.imgWidth) state.imgWidth = saved.imgWidth;
      if (saved.attempts) state.attempts = saved.attempts;
      if (saved.bookmarks) state.bookmarks = saved.bookmarks;
      if (saved.notes) state.notes = saved.notes;
      if (saved.aiSolutions) state.aiSolutions = saved.aiSolutions;
      if (saved.aiProvider) state.aiProvider = saved.aiProvider;
      if (saved.openaiKey) state.openaiKey = saved.openaiKey;
      if (saved.geminiKey) state.geminiKey = saved.geminiKey;
      if (saved.ollamaUrl) state.ollamaUrl = saved.ollamaUrl;
      if (saved.ollamaModel) state.ollamaModel = saved.ollamaModel;
      if (saved.pomoBaseSeconds) {
        state.pomoBaseSeconds = saved.pomoBaseSeconds;
        state.pomoSeconds = saved.pomoBaseSeconds;
      }
      if (saved.qTimes) state.qTimes = saved.qTimes;
      if (typeof saved.qTargetMins === "number") state.qTargetMins = saved.qTargetMins;
      if (saved.alarmTone) state.alarmTone = saved.alarmTone;
      if (typeof saved.masterShowAnswers === "boolean") {
        state.masterShowAnswers = saved.masterShowAnswers;
      }
    } catch (_) {}

    if (!state.papers.some((p) => p.id === state.paperId) && state.papers.length) {
      state.paperId = state.papers[0].id;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          paperId: state.paperId,
          theme: state.theme,
          imgWidth: state.imgWidth,
          attempts: state.attempts,
          bookmarks: state.bookmarks,
          notes: state.notes,
          aiSolutions: state.aiSolutions,
          aiProvider: state.aiProvider,
          openaiKey: state.openaiKey,
          geminiKey: state.geminiKey,
          ollamaUrl: state.ollamaUrl,
          ollamaModel: state.ollamaModel,
          pomoBaseSeconds: state.pomoBaseSeconds,
          qTimes: state.qTimes,
          qTargetMins: state.qTargetMins,
          alarmTone: state.alarmTone,
          masterShowAnswers: state.masterShowAnswers,
        })
      );
    } catch (_) {}
  }

  // --- Helpers ---
  const $ = (id) => document.getElementById(id);
  const qKey = (paperId, qno) => `${paperId}:${qno}`;

  function getCurrentPaper() {
    return state.papers.find((p) => p.id === state.paperId) || state.papers[0];
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (_) {}
      document.body.removeChild(ta);
    }
  }

  function checkAnswer(q, userVal) {
    if (!userVal) return null;
    const key = (q.answer || "").trim().toUpperCase();
    if (key === "MTA") return true;
    if (key.includes("KEY SHEET")) return null;

    if (q.type === "MCQ") {
      const choices = key.split(/\s+OR\s+/i).map((s) => s.trim());
      return choices.includes(userVal.trim().toUpperCase());
    }
    if (q.type === "MSQ") {
      const uSet = userVal.split(";").map((s) => s.trim().toUpperCase()).filter(Boolean).sort().join(";");
      const kSet = key.split(";").map((s) => s.trim().toUpperCase()).filter(Boolean).sort().join(";");
      return uSet === kSet;
    }
    if (q.type === "NAT") {
      const num = parseFloat(userVal);
      if (Number.isNaN(num)) return false;
      // Support "4.5 to 4.7" or "10 to 10" or "4.5:4.7" or "4.5 OR 4.7"
      const ranges = q.answer.split(/\s+OR\s+/i);
      return ranges.some((r) => {
        const m = r.match(/(-?\d+(?:\.\d+)?)\s*(?:to|:|-)\s*(-?\d+(?:\.\d+)?)/i);
        if (m) {
          const lo = parseFloat(m[1]);
          const hi = parseFloat(m[2]);
          return num >= Math.min(lo, hi) - 1e-6 && num <= Math.max(lo, hi) + 1e-6;
        }
        const exact = parseFloat(r);
        return !Number.isNaN(exact) && Math.abs(num - exact) < 1e-4;
      });
    }
    return false;
  }

  function buildAIPrompt(paper, q) {
    return (
      `Explain the step-by-step solution and underlying concepts for this GATE ${paper.year} (${paper.set}) Question ${q.no} (${q.type}, ${q.marks} mark${q.marks > 1 ? "s" : ""}).\n` +
      `Official Answer Key: ${q.answer}\n\n` +
      `Question:\n${q.text}\n\n` +
      `Please provide:\n1. Core concept & formula\n2. Step-by-step solution\n3. Why the other options (if MCQ/MSQ) are incorrect or common pitfalls.`
    );
  }

  function buildSearchSnippet(paper, q) {
    const clean = (q.text || "").replace(/Q\.\s*\d+/i, "").replace(/\s+/g, " ").trim();
    const words = clean.split(" ").slice(0, 14).join(" ");
    return `GATE CS ${paper.year} ${paper.set} Q${q.no} ${words}`.trim();
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function renderSimpleMarkdown(md) {
    let html = escapeHtml(md || "");
    // Code blocks
    html = html.replace(/```[\w]*\n([\s\S]*?)```/g, (_, code) => `<pre><code>${code.trim()}</code></pre>`);
    // Inline code
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Bold
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    // Headings
    html = html.replace(/^###\s+(.+)$/gm, "<h4>$1</h4>");
    html = html.replace(/^##\s+(.+)$/gm, "<h4>$1</h4>");
    // Bullet lists
    html = html.replace(/^\s*[-*]\s+(.+)$/gm, "<li>$1</li>");
    html = html.replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`);
    // Line breaks
    html = html.replace(/\n{2,}/g, "<br><br>").replace(/\n/g, "<br>");
    return html;
  }

  function getImageBase64FromCard(cardImgEl) {
    return new Promise((resolve) => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = cardImgEl.naturalWidth || cardImgEl.width;
        canvas.height = cardImgEl.naturalHeight || cardImgEl.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(cardImgEl, 0, 0);
        const dataUrl = canvas.toDataURL("image/png");
        resolve(dataUrl.split(",")[1]);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function callOpenAIAPI(promptText, base64Png) {
    const key = (state.openaiKey || "").trim();
    if (!key) {
      throw new Error("NO_OPENAI_KEY");
    }
    const content = [{ type: "text", text: promptText }];
    if (base64Png) {
      content.push({
        type: "image_url",
        image_url: { url: `data:image/png;base64,${base64Png}` },
      });
    }
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content }],
      }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson?.error?.message || `OpenAI HTTP ${res.status}`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content || "No response from ChatGPT.";
  }

  async function callGeminiAPI(promptText, base64Png) {
    const key = (state.geminiKey || "").trim();
    if (!key) {
      throw new Error("NO_KEY");
    }
    const parts = [{ text: promptText }];
    if (base64Png) {
      parts.push({ inline_data: { mime_type: "image/png", data: base64Png } });
    }
    const models = ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-flash-latest"];
    let lastErr = null;
    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts }] }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n");
        if (text) return text;
      } else {
        const errJson = await res.json().catch(() => ({}));
        lastErr = errJson?.error?.message || `HTTP ${res.status}`;
        if (res.status !== 404 && res.status !== 400) break;
      }
    }
    throw new Error(lastErr || "Gemini request failed.");
  }

  async function callOllamaAPI(promptText) {
    const base = (state.ollamaUrl || "http://localhost:11434").replace(/\/+$/, "");
    const model = (state.ollamaModel || "llama3.2").trim();
    const res = await fetch(`${base}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt: promptText, stream: false }),
    });
    if (!res.ok) {
      throw new Error(`Ollama error HTTP ${res.status}. Make sure Ollama is running with OLLAMA_ORIGINS=*`);
    }
    const data = await res.json();
    return data.response || "No response from Ollama.";
  }

  async function solveInPage(paper, q, cardImgEl, btnEl, boxEl) {
    const key = qKey(paper.id, q.no);
    const promptText = buildAIPrompt(paper, q);
    btnEl.disabled = true;
    const origText = btnEl.textContent;
    btnEl.textContent = "⏳ Solving...";
    boxEl.classList.add("visible");
    boxEl.innerHTML = "<em>Thinking through the question step by step...</em>";

    try {
      let answerMd = "";
      if (state.aiProvider === "ollama") {
        answerMd = await callOllamaAPI(promptText);
      } else if (state.aiProvider === "openai") {
        const b64 = cardImgEl && cardImgEl.complete ? await getImageBase64FromCard(cardImgEl) : null;
        answerMd = await callOpenAIAPI(promptText, b64);
      } else {
        const b64 = cardImgEl && cardImgEl.complete ? await getImageBase64FromCard(cardImgEl) : null;
        answerMd = await callGeminiAPI(promptText, b64);
      }
      state.aiSolutions[key] = answerMd;
      saveState();
      boxEl.innerHTML = renderSimpleMarkdown(answerMd);
      btnEl.textContent = "↻ Re-solve with AI";
    } catch (err) {
      if (err.message === "NO_KEY" || err.message === "NO_OPENAI_KEY") {
        const label = err.message === "NO_OPENAI_KEY" ? "OpenAI / ChatGPT" : "Gemini";
        boxEl.innerHTML = `<strong>${label} API key needed for in-page solving.</strong><br>Click <strong>🤖 AI Setup</strong> in the top bar and paste your API key, or switch to Local Ollama.`;
        $("ai-settings-panel").classList.add("open");
      } else {
        boxEl.innerHTML = `<span style="color:var(--danger)"><strong>Could not fetch AI solution:</strong> ${escapeHtml(err.message)}</span>`;
      }
      btnEl.textContent = origText;
    } finally {
      btnEl.disabled = false;
    }
  }

  // --- Filtering ---
  function getFilteredQuestions(paper) {
    if (!paper) return [];
    const qLower = state.searchQuery.trim().toLowerCase();
    return paper.questions.filter((q) => {
      if (state.filterSection === "GA" && q.section !== "GA") return false;
      if (state.filterSection === "CS" && q.section === "GA") return false;
      if (state.filterType !== "ALL" && q.type !== state.filterType) return false;
      if (state.filterTopic !== "ALL" && q.topic !== state.filterTopic) return false;
      if (state.filterBookmarks && !state.bookmarks[qKey(paper.id, q.no)]) return false;
      if (qLower) {
        const hay = `${q.no} ${q.topic} ${q.section} ${q.text}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }

  // --- Theme & Zoom ---
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll(".theme-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeChoice === theme);
    });
    saveState();
  }

  function applyImgWidth() {
    document.documentElement.style.setProperty("--q-img-width", `${state.imgWidth}px`);
  }

  // --- Render Functions ---
  function populatePaperSelect() {
    const sel = $("paper-select");
    sel.innerHTML = "";
    state.papers.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.title;
      sel.appendChild(opt);
    });
    sel.value = state.paperId;
  }

  function populateTopicFilter(paper) {
    const sel = $("filter-topic");
    const current = state.filterTopic;
    const topics = Array.from(new Set(paper.questions.map((q) => q.topic))).sort();
    sel.innerHTML = '<option value="ALL">All Topics</option>';
    topics.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      sel.appendChild(opt);
    });
    sel.value = topics.includes(current) ? current : "ALL";
    state.filterTopic = sel.value;
  }

  function renderSidebar(paper, filtered) {
    $("paper-meta").innerHTML = `<strong>${paper.title}</strong><span>Organizing Institute: ${paper.institute} • ${paper.questions.length} ${paper.questions[0]?.type === "PAGE" ? "Pages" : "Questions"}</span>`;
    $("link-q-pdf").href = encodeURI(paper.pdfPath);
    $("link-k-pdf").href = encodeURI(paper.keyPdfPath);

    let attemptedCount = 0;
    let totalScore = 0;
    paper.questions.forEach((q) => {
      const att = state.attempts[qKey(paper.id, q.no)];
      if (att && att.value) {
        attemptedCount++;
        if (att.correct) {
          totalScore += q.marks;
        } else if (q.type === "MCQ") {
          totalScore -= q.marks === 1 ? 1 / 3 : 2 / 3;
        }
      }
    });

    $("stat-progress").textContent = `${attemptedCount} / ${paper.questions.length} practiced`;
    $("stat-score").textContent = `Score: ${totalScore.toFixed(2).replace(/\.00$/, "")}`;

    const grid = $("palette-grid");
    grid.innerHTML = "";
    const filteredSet = new Set(filtered.map((q) => q.no));

    paper.questions.forEach((q) => {
      const btn = document.createElement("button");
      btn.className = "palette-item";
      btn.textContent = q.no;
      if (!filteredSet.has(q.no)) {
        btn.style.opacity = "0.35";
      }
      if (state.viewMode === "single" && q.no === state.currentQNo) {
        btn.classList.add("active");
      }
      const att = state.attempts[qKey(paper.id, q.no)];
      if (att && att.value) {
        btn.classList.add(att.correct ? "answered-correct" : "answered-wrong");
      }
      if (state.bookmarks[qKey(paper.id, q.no)]) {
        btn.classList.add("bookmarked");
      }
      btn.addEventListener("click", () => {
        state.currentQNo = q.no;
        if (state.viewMode === "list") {
          const target = document.getElementById(`q-card-${q.no}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          render();
        }
        closeMobileSidebar();
      });
      grid.appendChild(btn);
    });
  }

  function createQuestionCard(paper, q) {
    const key = qKey(paper.id, q.no);
    const attempt = state.attempts[key] || { value: "", correct: null };
    const isBookmarked = !!state.bookmarks[key];
    const isSolVisible = state.masterShowAnswers || !!state.openSolutions[key];

    const card = document.createElement("article");
    card.className = "q-card";
    card.id = `q-card-${q.no}`;

    // Header (per-question time is tracked silently in backend and shown in Clock Time Log)
    const header = document.createElement("div");
    header.className = "q-card-header";
    header.innerHTML = `
      <div class="q-badges">
        <span class="q-num">Q.${q.no}</span>
        <span class="badge type">${q.type}</span>
        <span class="badge">${q.marks} Mark${q.marks > 1 ? "s" : ""}</span>
        <span class="badge">${q.section === "GA" ? "General Aptitude" : "Core CS"}</span>
        <span class="badge">${q.topic}</span>
      </div>
      <div class="q-card-actions">
        <button class="bookmark-btn ${isBookmarked ? "saved" : ""}" title="Bookmark question">
          ${isBookmarked ? "★ Saved" : "☆ Save"}
        </button>
      </div>
    `;
    header.querySelector(".bookmark-btn").addEventListener("click", () => {
      state.bookmarks[key] = !state.bookmarks[key];
      saveState();
      render();
    });
    card.appendChild(header);

    // Question Image (preserves diagrams, math, code, tables)
    const imgWrap = document.createElement("div");
    imgWrap.className = "q-image-wrap";
    const img = document.createElement("img");
    img.src = q.image;
    img.alt = `${paper.title} Question ${q.no}`;
    img.loading = "lazy";
    imgWrap.appendChild(img);
    card.appendChild(imgWrap);

    // Practice Bar + Show Solution Switch
    const practiceBar = document.createElement("div");
    practiceBar.className = "practice-bar";

    const inputsWrap = document.createElement("div");
    inputsWrap.className = "practice-inputs";
    const lbl = document.createElement("span");
    lbl.className = "practice-label";
    lbl.textContent = "Your Answer:";
    inputsWrap.appendChild(lbl);

    if (q.type === "PAGE") {
      lbl.textContent = "Scanned paper page — toggle solution to view the official answer key sheet.";
    } else if (q.type === "MCQ" || q.type === "MSQ") {
      const selected = new Set((attempt.value || "").split(";").filter(Boolean));
      ["A", "B", "C", "D"].forEach((opt) => {
        const ob = document.createElement("button");
        ob.className = "opt-btn";
        ob.textContent = opt;
        if (selected.has(opt)) ob.classList.add("selected");
        if (isSolVisible && selected.has(opt)) {
          const correctParts = (q.answer || "").split(";");
          ob.classList.add(correctParts.includes(opt) ? "correct" : "wrong");
        }
        ob.addEventListener("click", () => {
          if (q.type === "MCQ") {
            const nextVal = selected.has(opt) ? "" : opt;
            state.attempts[key] = {
              value: nextVal,
              correct: nextVal ? checkAnswer(q, nextVal) : null,
            };
          } else {
            if (selected.has(opt)) selected.delete(opt);
            else selected.add(opt);
            const nextVal = Array.from(selected).sort().join(";");
            state.attempts[key] = {
              value: nextVal,
              correct: nextVal ? checkAnswer(q, nextVal) : null,
            };
          }
          saveState();
          render();
        });
        inputsWrap.appendChild(ob);
      });
    } else {
      const natInput = document.createElement("input");
      natInput.type = "text";
      natInput.className = "nat-input";
      natInput.placeholder = "Enter value...";
      natInput.value = attempt.value || "";
      const checkBtn = document.createElement("button");
      checkBtn.className = "mini-toggle";
      checkBtn.textContent = "Check";
      const submitNat = () => {
        const val = natInput.value.trim();
        state.attempts[key] = {
          value: val,
          correct: val ? checkAnswer(q, val) : null,
        };
        saveState();
        render();
      };
      checkBtn.addEventListener("click", submitNat);
      natInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") submitNat();
      });
      inputsWrap.appendChild(natInput);
      inputsWrap.appendChild(checkBtn);
    }

    const solBtn = document.createElement("button");
    solBtn.className = `show-sol-btn ${isSolVisible ? "open" : ""}`;
    solBtn.textContent = isSolVisible ? "Hide Solution" : "Show Solution & AI";
    solBtn.addEventListener("click", () => {
      if (state.masterShowAnswers) {
        state.masterShowAnswers = false;
        $("master-answer-switch").checked = false;
        state.openSolutions[key] = false;
      } else {
        state.openSolutions[key] = !state.openSolutions[key];
      }
      saveState();
      render();
    });

    practiceBar.appendChild(inputsWrap);
    practiceBar.appendChild(solBtn);
    card.appendChild(practiceBar);

    // Solution & AI Approaches Panel
    const solPanel = document.createElement("div");
    solPanel.className = `solution-panel ${isSolVisible ? "visible" : ""}`;

    let feedbackHtml = "";
    if (attempt.value) {
      if (attempt.correct === null) {
        feedbackHtml = `<span class="check-feedback">Your answer: <strong>${attempt.value}</strong> (Compare with key sheet below)</span>`;
      } else {
        feedbackHtml = attempt.correct
          ? `<span class="check-feedback ok">✓ Your answer (${attempt.value}) is Correct!</span>`
          : `<span class="check-feedback bad">✕ Your answer (${attempt.value}) is Incorrect</span>`;
      }
    }

    const promptText = buildAIPrompt(paper, q);
    const searchQuery = buildSearchSnippet(paper, q);
    const encPrompt = encodeURIComponent(promptText);
    const encSearch = encodeURIComponent(searchQuery);

    const answerSheetsHtml = Array.isArray(q.answerImages) && q.answerImages.length
      ? `<div class="integration-group">
           <div class="integration-title">Official 2021 Answer Key Sheets</div>
           <div style="display:flex;flex-direction:column;gap:10px;">
             ${q.answerImages.map((src, i) => `<img src="${src}" alt="2021 Answer Key Sheet ${i + 1}" style="width:100%;border-radius:8px;border:1px solid var(--border);filter:var(--img-filter);" loading="lazy" />`).join("")}
           </div>
         </div>`
      : "";

    const cachedAi = state.aiSolutions[key] || "";

    solPanel.innerHTML = `
      <div class="answer-banner">
        <div class="answer-key-main">
          <strong>Official Answer Key:</strong>
          <span class="answer-chip">${q.answer}</span>
        </div>
        ${feedbackHtml}
      </div>

      ${answerSheetsHtml}

      <div class="integration-group">
        <div class="integration-title">In-Page AI Solution (Directly on This Website)</div>
        <div class="integration-buttons">
          <button class="inpage-solve-btn" data-inpage-solve="1">${cachedAi ? "↻ Re-solve with AI" : "⚡ Solve Right Here (AI)"}</button>
          <button class="ext-btn" data-open-ai-setup="1">⚙️ AI Setup</button>
        </div>
        <div class="ai-solution-box ${cachedAi ? "visible" : ""}" data-ai-box="1">
          ${cachedAi ? renderSimpleMarkdown(cachedAi) : ""}
        </div>
      </div>

      <div class="integration-group">
        <div class="integration-title">Or Open in External AI Tools</div>
        <div class="integration-buttons">
          <button class="ext-btn gemini" data-ai="gemini">✨ Ask Gemini</button>
          <a class="ext-btn claude" href="https://claude.ai/new?q=${encPrompt}" target="_blank" rel="noopener" data-copy-prompt="1">🟠 Ask Claude</a>
          <a class="ext-btn chatgpt" href="https://chatgpt.com/?q=${encPrompt}" target="_blank" rel="noopener" data-copy-prompt="1">🟢 Ask ChatGPT</a>
          <button class="ext-btn" data-copy-only="1">📋 Copy Question Prompt</button>
        </div>
      </div>

      <div class="integration-group">
        <div class="integration-title">Video & Trusted GATE CS Solutions</div>
        <div class="integration-buttons">
          <a class="ext-btn google" href="https://www.google.com/search?q=${encSearch}" target="_blank" rel="noopener">🔍 Google Search</a>
          <a class="ext-btn youtube" href="https://www.youtube.com/results?search_query=${encSearch}+solution" target="_blank" rel="noopener">▶️ YouTube Solutions</a>
          <a class="ext-btn trusted" href="https://gateoverflow.in/search?q=${encSearch}" target="_blank" rel="noopener">🏛️ GATE Overflow</a>
          <a class="ext-btn trusted" href="https://www.google.com/search?q=site:geeksforgeeks.org+${encSearch}" target="_blank" rel="noopener">💻 GeeksforGeeks</a>
          <a class="ext-btn trusted" href="https://www.google.com/search?q=site:testbook.com+${encSearch}" target="_blank" rel="noopener">📘 Testbook</a>
        </div>
      </div>

      <div class="notes-box">
        <div class="integration-title">Your Personal Approach / Notes (Saved Automatically)</div>
        <textarea placeholder="Write your key insight, formula, or trick for this question..."></textarea>
      </div>
    `;

    // Wire AI & Copy handlers
    const solveBtn = solPanel.querySelector("[data-inpage-solve]");
    const aiBox = solPanel.querySelector("[data-ai-box]");
    solveBtn.addEventListener("click", () => solveInPage(paper, q, img, solveBtn, aiBox));
    solPanel.querySelector("[data-open-ai-setup]").addEventListener("click", () => {
      $("ai-settings-panel").classList.add("open");
    });

    solPanel.querySelector('[data-ai="gemini"]').addEventListener("click", () => {
      copyToClipboard(promptText);
      showToast("Question prompt copied! Paste (Ctrl+V) in Gemini.");
      window.open("https://gemini.google.com/app", "_blank", "noopener");
    });

    solPanel.querySelectorAll("[data-copy-prompt]").forEach((a) => {
      a.addEventListener("click", () => {
        copyToClipboard(promptText);
        showToast("Opening with question prompt (also copied to clipboard).");
      });
    });

    solPanel.querySelector("[data-copy-only]").addEventListener("click", () => {
      copyToClipboard(promptText);
      showToast("Question & official answer copied to clipboard!");
    });

    const notesArea = solPanel.querySelector("textarea");
    notesArea.value = state.notes[key] || "";
    notesArea.addEventListener("input", () => {
      state.notes[key] = notesArea.value;
      saveState();
    });

    card.appendChild(solPanel);
    return card;
  }

  function render() {
    const paper = getCurrentPaper();
    if (!paper) {
      $("questions-container").innerHTML = "<p>No paper data found.</p>";
      return;
    }

    const filtered = getFilteredQuestions(paper);
    renderSidebar(paper, filtered);

    const container = $("questions-container");
    container.innerHTML = "";

    const singleNav = $("single-nav");

    if (filtered.length === 0) {
      container.innerHTML = `<div class="q-card" style="padding:28px;text-align:center;color:var(--text-muted)">No questions match your current filters.</div>`;
      singleNav.style.display = "none";
      return;
    }

    if (state.viewMode === "single") {
      let idx = filtered.findIndex((q) => q.no === state.currentQNo);
      if (idx === -1) {
        idx = 0;
        state.currentQNo = filtered[0].no;
      }
      container.appendChild(createQuestionCard(paper, filtered[idx]));
      singleNav.style.display = "flex";
      $("nav-counter").textContent = `Q.${filtered[idx].no} (${idx + 1} of ${filtered.length})`;
      $("btn-prev").disabled = idx === 0;
      $("btn-next").disabled = idx === filtered.length - 1;
    } else {
      singleNav.style.display = "none";
      filtered.forEach((q) => container.appendChild(createQuestionCard(paper, q)));
    }
    renderQuestionTimeLog();
  }

  // --- Mobile Drawer ---
  function closeMobileSidebar() {
    $("sidebar").classList.remove("open");
    $("sidebar-backdrop").classList.remove("open");
  }

  // --- Built-in Web Audio API Ambient Soundscapes ---
  let audioCtx = null;
  let activeSoundNode = null;
  let masterGain = null;
  let activeSoundType = null;

  function stopAmbientSound() {
    if (activeSoundNode) {
      try {
        if (Array.isArray(activeSoundNode)) {
          activeSoundNode.forEach((n) => n.stop && n.stop());
        } else if (activeSoundNode.stop) {
          activeSoundNode.stop();
        }
      } catch (_) {}
      activeSoundNode = null;
    }
    activeSoundType = null;
    document.querySelectorAll(".sound-btn").forEach((b) => b.classList.remove("active"));
    $("btn-ambience").classList.remove("active");
  }

  function startAmbientSound(type) {
    if (activeSoundType === type) {
      stopAmbientSound();
      return;
    }
    stopAmbientSound();

    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === "suspended") audioCtx.resume();

    masterGain = audioCtx.createGain();
    masterGain.gain.value = (parseInt($("sound-volume").value, 10) || 35) / 100 * 0.35;
    masterGain.connect(audioCtx.destination);

    if (type === "rain" || type === "cafe") {
      const bufferSize = audioCtx.sampleRate * 3;
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        // Brown/pinkish warm noise
        data[i] = (lastOut + 0.03 * white) / 1.03;
        lastOut = data[i];
        data[i] *= 3.2;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = type === "rain" ? 950 : 420;

      noise.connect(filter);
      filter.connect(masterGain);
      noise.start();
      activeSoundNode = noise;
    } else if (type === "lofi") {
      // Warm ambient Cmaj9 pad
      const freqs = [130.81, 164.81, 196.0, 246.94, 293.66];
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 520;
      filter.connect(masterGain);

      const oscs = freqs.map((f) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.value = f;
        g.gain.value = 0.14;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        return osc;
      });
      activeSoundNode = oscs;
    } else if (type === "alpha") {
      // Gentle 40Hz binaural/focus wave (200Hz L, 240Hz R)
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc1.type = "sine";
      osc2.type = "sine";
      osc1.frequency.value = 180;
      osc2.frequency.value = 220;
      g.gain.value = 0.22;
      osc1.connect(g);
      osc2.connect(g);
      g.connect(masterGain);
      osc1.start();
      osc2.start();
      activeSoundNode = [osc1, osc2];
    }

    activeSoundType = type;
    document.querySelectorAll(".sound-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.sound === type);
    });
    $("btn-ambience").classList.add("active");
  }

  // --- Pomodoro, Per-Question Clock & Alarm Tones ---
  function formatDuration(totalSec) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60).toString().padStart(2, "0");
    const s = (totalSec % 60).toString().padStart(2, "0");
    return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
  }

  let alarmRepeatTimer = null;

  function stopAlarm() {
    if (alarmRepeatTimer) {
      clearInterval(alarmRepeatTimer);
      alarmRepeatTimer = null;
    }
    const stopBtn = $("btn-stop-alarm");
    if (stopBtn) stopBtn.style.display = "none";
  }

  function playSingleAlarmTone(tone) {
    if (!tone || tone === "mute") return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    if (tone === "bell") {
      [528, 1056].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(i === 0 ? 0.28 : 0.1, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 1.45);
      });
    } else if (tone === "chime") {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "triangle";
        const t = now + idx * 0.14;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.2, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.7);
      });
    } else if (tone === "digital") {
      [0, 0.22, 0.44].forEach((offset) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "square";
        const t = now + offset;
        osc.frequency.setValueAtTime(880, t);
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.15);
      });
    }
  }

  function triggerAlarm() {
    stopAlarm();
    if (state.alarmTone === "mute") return;
    playSingleAlarmTone(state.alarmTone);
    const stopBtn = $("btn-stop-alarm");
    if (stopBtn) stopBtn.style.display = "inline-block";
    let count = 0;
    alarmRepeatTimer = setInterval(() => {
      count++;
      if (count >= 4) {
        stopAlarm();
        return;
      }
      playSingleAlarmTone(state.alarmTone);
    }, 2000);
  }

  function updatePomoDisplay() {
    $("pomodoro-display").textContent = formatDuration(state.pomoSeconds);
  }

  function togglePomodoro() {
    stopAlarm();
    if (state.pomoRunning) {
      clearInterval(state.pomoInterval);
      state.pomoRunning = false;
      $("btn-pomodoro").classList.remove("active");
    } else {
      if (state.pomoSeconds <= 0) state.pomoSeconds = state.pomoBaseSeconds;
      state.pomoRunning = true;
      $("btn-pomodoro").classList.add("active");
      state.pomoInterval = setInterval(() => {
        if (state.pomoSeconds > 0) {
          state.pomoSeconds--;
          updatePomoDisplay();
        } else {
          clearInterval(state.pomoInterval);
          state.pomoRunning = false;
          $("btn-pomodoro").classList.remove("active");
          triggerAlarm();
          showToast("Focus session complete! Take a short stretch.");
        }
      }, 1000);
    }
  }

  function renderQuestionTimeLog() {
    const listEl = $("q-time-list");
    const sumEl = $("q-time-summary");
    if (!listEl || !sumEl) return;
    const paper = getCurrentPaper();
    if (!paper) return;

    const entries = [];
    let totalSec = 0;
    paper.questions.forEach((q) => {
      const sec = state.qTimes[qKey(paper.id, q.no)] || 0;
      if (sec > 0) {
        entries.push({ no: q.no, topic: q.topic, sec });
        totalSec += sec;
      }
    });

    sumEl.textContent = `Total: ${formatDuration(totalSec)} • ${entries.length} Q${entries.length === 1 ? "" : "s"} tracked`;
    if (entries.length === 0) {
      listEl.innerHTML = `<div style="font-size:0.76rem;color:var(--text-muted);text-align:center;padding:8px;">No questions tracked yet. Time counts automatically while viewing a question before showing its solution.</div>`;
      return;
    }

    listEl.innerHTML = "";
    entries.forEach((item) => {
      const row = document.createElement("div");
      row.className = "q-time-row";
      row.innerHTML = `<span><strong>Q.${item.no}</strong> · ${item.topic}</span><span class="q-time-val">${formatDuration(item.sec)}</span>`;
      row.addEventListener("click", () => {
        state.currentQNo = item.no;
        state.viewMode = "single";
        $("tab-single").classList.add("active");
        $("tab-list").classList.remove("active");
        render();
      });
      listEl.appendChild(row);
    });
  }

  function renderHomeScreen() {
    const grid = $("home-papers-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const sorted = [...state.papers].sort((a, b) => b.year - a.year || a.set.localeCompare(b.set));
    sorted.forEach((p) => {
      let practiced = 0;
      p.questions.forEach((q) => {
        const att = state.attempts[qKey(p.id, q.no)];
        if (att && att.value) practiced++;
      });
      const card = document.createElement("article");
      card.className = "home-paper-card";
      card.innerHTML = `
        <div class="home-card-top">
          <span class="home-year-pill">${p.year} • ${p.set}</span>
          <span style="font-size:0.76rem;color:var(--text-muted);font-weight:600;">${practiced} / ${p.questions.length} practiced</span>
        </div>
        <div class="home-card-title">${p.title}</div>
        <div class="home-card-meta">Organizing Institute: ${p.institute} • ${p.questions.length} Items</div>
        <div class="home-card-actions">
          <button class="home-start-btn">Start Studying →</button>
          <div class="home-dl-links">
            <a class="home-dl-btn" href="${encodeURI(p.pdfPath)}" download target="_blank" rel="noopener">📄 Question PDF</a>
            <a class="home-dl-btn" href="${encodeURI(p.keyPdfPath)}" download target="_blank" rel="noopener">🔑 Answer Key PDF</a>
          </div>
        </div>
      `;
      card.querySelector(".home-start-btn").addEventListener("click", () => enterPaper(p.id));
      grid.appendChild(card);
    });
  }

  function enterPaper(paperId) {
    state.paperId = paperId;
    state.currentQNo = 1;
    state.inWorkspace = true;
    const p = getCurrentPaper();
    if (p) populateTopicFilter(p);
    $("paper-select").value = state.paperId;
    $("home-screen").style.display = "none";
    $("app-shell").style.display = "block";
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goHome() {
    state.inWorkspace = false;
    document.body.classList.remove("reading-mode");
    $("app-shell").style.display = "none";
    $("home-screen").style.display = "block";
    renderHomeScreen();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startPerQuestionClock() {
    let ticks = 0;
    setInterval(() => {
      if (!state.inWorkspace || document.hidden || state.viewMode !== "single" || state.qTimerPaused) return;
      const paper = getCurrentPaper();
      if (!paper) return;
      const key = qKey(paper.id, state.currentQNo);
      // Stop counting once the solution is shown
      const isSolVisible = state.masterShowAnswers || !!state.openSolutions[key];
      if (isSolVisible) return;

      state.qTimes[key] = (state.qTimes[key] || 0) + 1;
      ticks++;
      if (ticks % 2 === 0) saveState();
      renderQuestionTimeLog();
    }, 1000);
  }

  // --- Event Wiring ---
  function init() {
    loadState();
    applyTheme(state.theme);
    applyImgWidth();
    populatePaperSelect();

    const paper = getCurrentPaper();
    if (paper) populateTopicFilter(paper);

    renderHomeScreen();

    $("btn-go-home").addEventListener("click", goHome);
    $("brand-home-link").addEventListener("click", goHome);
    $("home-btn-calc").addEventListener("click", () => $("btn-calc").click());
    $("home-btn-ai").addEventListener("click", () => $("btn-ai-settings").click());
    $("home-btn-theme").addEventListener("click", () => $("btn-theme").click());

    $("master-answer-switch").checked = state.masterShowAnswers;

    $("paper-select").addEventListener("change", (e) => {
      state.paperId = e.target.value;
      state.currentQNo = 1;
      const p = getCurrentPaper();
      if (p) populateTopicFilter(p);
      saveState();
      render();
    });

    $("master-answer-switch").addEventListener("change", (e) => {
      state.masterShowAnswers = e.target.checked;
      saveState();
      render();
      showToast(state.masterShowAnswers ? "All answers revealed" : "Answers hidden for practice");
    });

    $("search-input").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      render();
    });

    $("filter-section").addEventListener("change", (e) => {
      state.filterSection = e.target.value;
      render();
    });

    $("filter-type").addEventListener("change", (e) => {
      state.filterType = e.target.value;
      render();
    });

    $("filter-topic").addEventListener("change", (e) => {
      state.filterTopic = e.target.value;
      render();
    });

    $("btn-filter-bookmarks").addEventListener("click", (e) => {
      state.filterBookmarks = !state.filterBookmarks;
      e.target.classList.toggle("active", state.filterBookmarks);
      render();
    });

    $("btn-reset-score").addEventListener("click", () => {
      const p = getCurrentPaper();
      if (!p) return;
      p.questions.forEach((q) => {
        delete state.attempts[qKey(p.id, q.no)];
      });
      saveState();
      render();
      showToast(`Score reset to 0 for ${p.title}`);
    });

    $("tab-single").addEventListener("click", () => {
      state.viewMode = "single";
      $("tab-single").classList.add("active");
      $("tab-list").classList.remove("active");
      render();
    });

    $("tab-list").addEventListener("click", () => {
      state.viewMode = "list";
      $("tab-list").classList.add("active");
      $("tab-single").classList.remove("active");
      render();
    });

    $("btn-prev").addEventListener("click", () => {
      const filtered = getFilteredQuestions(getCurrentPaper());
      const idx = filtered.findIndex((q) => q.no === state.currentQNo);
      if (idx > 0) {
        state.currentQNo = filtered[idx - 1].no;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    $("btn-next").addEventListener("click", () => {
      const filtered = getFilteredQuestions(getCurrentPaper());
      const idx = filtered.findIndex((q) => q.no === state.currentQNo);
      if (idx >= 0 && idx < filtered.length - 1) {
        state.currentQNo = filtered[idx + 1].no;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    $("btn-zoom-in").addEventListener("click", () => {
      state.imgWidth = Math.min(920, state.imgWidth + 60);
      applyImgWidth();
      saveState();
    });

    $("btn-zoom-out").addEventListener("click", () => {
      state.imgWidth = Math.max(460, state.imgWidth - 60);
      applyImgWidth();
      saveState();
    });

    // Themes
    const themeOrder = ["paper", "sepia", "night"];
    $("btn-theme").addEventListener("click", () => {
      const next = themeOrder[(themeOrder.indexOf(state.theme) + 1) % themeOrder.length];
      applyTheme(next);
      showToast(`Theme: ${next === "paper" ? "Warm Paper" : next === "sepia" ? "Calm Sepia" : "Midnight Focus"}`);
    });

    document.querySelectorAll(".theme-pill").forEach((btn) => {
      btn.addEventListener("click", () => applyTheme(btn.dataset.themeChoice));
    });

    // Reading Mode
    $("btn-reading-mode").addEventListener("click", () => {
      document.body.classList.add("reading-mode");
      showToast("Reading Mode enabled — Press Esc to exit");
    });
    $("btn-exit-reading").addEventListener("click", () => {
      document.body.classList.remove("reading-mode");
    });

    // Mobile Sidebar
    $("btn-toggle-sidebar").addEventListener("click", () => {
      $("sidebar").classList.add("open");
      $("sidebar-backdrop").classList.add("open");
    });
    $("btn-close-sidebar").addEventListener("click", closeMobileSidebar);
    $("sidebar-backdrop").addEventListener("click", closeMobileSidebar);

    // Ambience Drawer
    $("btn-ambience").addEventListener("click", () => {
      $("ai-settings-panel").classList.remove("open");
      $("clock-panel").classList.remove("open");
      $("ambience-panel").classList.toggle("open");
    });
    $("btn-close-ambience").addEventListener("click", () => {
      $("ambience-panel").classList.remove("open");
    });

    // AI Settings Drawer
    function updateAiProviderGroups() {
      $("openai-settings-group").style.display = state.aiProvider === "openai" ? "flex" : "none";
      $("gemini-settings-group").style.display = state.aiProvider === "gemini" ? "flex" : "none";
      $("ollama-settings-group").style.display = state.aiProvider === "ollama" ? "flex" : "none";
    }

    function syncAiSettingsUI() {
      $("ai-provider-select").value = state.aiProvider;
      $("openai-key-input").value = state.openaiKey;
      $("gemini-key-input").value = state.geminiKey;
      $("ollama-url-input").value = state.ollamaUrl;
      $("ollama-model-input").value = state.ollamaModel;
      updateAiProviderGroups();
    }
    syncAiSettingsUI();

    $("btn-ai-settings").addEventListener("click", () => {
      $("ambience-panel").classList.remove("open");
      $("clock-panel").classList.remove("open");
      syncAiSettingsUI();
      $("ai-settings-panel").classList.toggle("open");
    });
    $("btn-close-ai-settings").addEventListener("click", () => {
      $("ai-settings-panel").classList.remove("open");
    });
    $("ai-provider-select").addEventListener("change", (e) => {
      state.aiProvider = e.target.value;
      updateAiProviderGroups();
    });
    $("btn-save-ai-settings").addEventListener("click", () => {
      state.aiProvider = $("ai-provider-select").value;
      state.openaiKey = $("openai-key-input").value.trim();
      state.geminiKey = $("gemini-key-input").value.trim();
      state.ollamaUrl = $("ollama-url-input").value.trim() || "http://localhost:11434";
      state.ollamaModel = $("ollama-model-input").value.trim() || "llama3.2";
      saveState();
      $("ai-settings-panel").classList.remove("open");
      showToast("AI settings saved! Click 'Solve Right Here (AI)' on any question.");
    });

    document.querySelectorAll(".sound-btn").forEach((btn) => {
      btn.addEventListener("click", () => startAmbientSound(btn.dataset.sound));
    });
    $("btn-stop-sound").addEventListener("click", stopAmbientSound);
    $("sound-volume").addEventListener("input", (e) => {
      if (masterGain && audioCtx) {
        masterGain.gain.value = (parseInt(e.target.value, 10) || 0) / 100 * 0.35;
      }
    });

    document.querySelectorAll(".yt-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const vid = btn.dataset.yt;
        $("yt-embed-wrap").innerHTML = `<iframe src="https://www.youtube.com/embed/${vid}?autoplay=1" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
      });
    });

    // Pomodoro & Per-Question Clock & Alarm
    $("btn-pomodoro").addEventListener("click", togglePomodoro);
    $("btn-pomo-toggle-panel").addEventListener("click", togglePomodoro);

    document.querySelectorAll("[data-pomo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopAlarm();
        clearInterval(state.pomoInterval);
        state.pomoRunning = false;
        $("btn-pomodoro").classList.remove("active");
        const secs = parseInt(btn.dataset.pomo, 10) * 60;
        state.pomoBaseSeconds = secs;
        state.pomoSeconds = secs;
        $("pomo-custom-mins").value = btn.dataset.pomo;
        saveState();
        updatePomoDisplay();
      });
    });

    document.querySelectorAll("[data-pomo-delta]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = parseInt(btn.dataset.pomoDelta, 10);
        state.pomoSeconds = Math.max(0, state.pomoSeconds + delta);
        updatePomoDisplay();
      });
    });

    $("pomo-custom-mins").value = Math.max(1, Math.round(state.pomoBaseSeconds / 60));
    $("btn-pomo-set-custom").addEventListener("click", () => {
      const mins = Math.max(1, Math.min(300, parseFloat($("pomo-custom-mins").value) || 25));
      stopAlarm();
      clearInterval(state.pomoInterval);
      state.pomoRunning = false;
      $("btn-pomodoro").classList.remove("active");
      state.pomoBaseSeconds = Math.round(mins * 60);
      state.pomoSeconds = state.pomoBaseSeconds;
      saveState();
      updatePomoDisplay();
      showToast(`Focus timer set to ${mins} min`);
    });

    $("btn-pomo-reset").addEventListener("click", () => {
      stopAlarm();
      clearInterval(state.pomoInterval);
      state.pomoRunning = false;
      $("btn-pomodoro").classList.remove("active");
      state.pomoSeconds = state.pomoBaseSeconds;
      updatePomoDisplay();
    });

    // Clock Settings & Time Log Panel
    $("btn-clock-settings").addEventListener("click", () => {
      $("ambience-panel").classList.remove("open");
      $("ai-settings-panel").classList.remove("open");
      renderQuestionTimeLog();
      $("clock-panel").classList.toggle("open");
    });
    $("btn-close-clock").addEventListener("click", () => {
      $("clock-panel").classList.remove("open");
    });

    $("btn-pause-q-timer").addEventListener("click", () => {
      state.qTimerPaused = !state.qTimerPaused;
      const btn = $("btn-pause-q-timer");
      btn.textContent = state.qTimerPaused ? "▶ Resume Q" : "⏸ Pause Q";
      btn.classList.toggle("active", state.qTimerPaused);
      showToast(state.qTimerPaused ? "Question timer paused" : "Question timer resumed");
    });

    $("btn-reset-q-times").addEventListener("click", () => {
      state.qTimes = {};
      saveState();
      renderQuestionTimeLog();
      showToast("Per-question time log cleared");
    });

    $("alarm-tone-select").value = state.alarmTone;
    $("alarm-tone-select").addEventListener("change", (e) => {
      state.alarmTone = e.target.value;
      saveState();
    });
    $("btn-test-alarm").addEventListener("click", () => {
      playSingleAlarmTone(state.alarmTone);
    });
    $("btn-stop-alarm").addEventListener("click", stopAlarm);

    startPerQuestionClock();

    // Motivation quotes
    $("motivation-pill").addEventListener("click", () => {
      state.quoteIndex = (state.quoteIndex + 1) % QUOTES.length;
      $("motivation-text").textContent = QUOTES[state.quoteIndex];
    });
    setInterval(() => {
      state.quoteIndex = (state.quoteIndex + 1) % QUOTES.length;
      $("motivation-text").textContent = QUOTES[state.quoteIndex];
    }, 45000);

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") {
        return;
      }
      if (e.key === "Escape") {
        document.body.classList.remove("reading-mode");
        $("ambience-panel").classList.remove("open");
        $("ai-settings-panel").classList.remove("open");
        $("clock-panel").classList.remove("open");
        closeMobileSidebar();
      } else if (e.key === "r" || e.key === "R") {
        document.body.classList.toggle("reading-mode");
      } else if (e.key === "ArrowRight" && state.viewMode === "single") {
        $("btn-next").click();
      } else if (e.key === "ArrowLeft" && state.viewMode === "single") {
        $("btn-prev").click();
      }
    });

    updatePomoDisplay();
    renderQuestionTimeLog();
    render();
  }

  init();
})();
