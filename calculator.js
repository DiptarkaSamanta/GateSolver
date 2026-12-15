(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const calcState = {
    mode: "gate", // "gate" | "casio"
    expr: "",
    result: "0",
    ans: "0",
    angleMode: "Deg", // "Deg" | "Rad"
    memory: 0,
    hasMemory: false,
    justEvaluated: false,
    casioShift: false,
    sdAsFraction: false,
    history: [],
    histIdx: -1,
  };

  function toRad(val) {
    return calcState.angleMode === "Deg" ? (val * Math.PI) / 180 : val;
  }

  function fromRad(val) {
    return calcState.angleMode === "Deg" ? (val * 180) / Math.PI : val;
  }

  function factorial(n) {
    if (n < 0 || !Number.isInteger(n) || n > 170) return NaN;
    let res = 1;
    for (let i = 2; i <= n; i++) res *= i;
    return res;
  }

  function nCr(n, r) {
    if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || n < 0 || r > n) return NaN;
    return factorial(n) / (factorial(r) * factorial(n - r));
  }

  function nPr(n, r) {
    if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || n < 0 || r > n) return NaN;
    return factorial(n) / factorial(n - r);
  }

  function toFractionString(val) {
    if (!Number.isFinite(val)) return String(val);
    const sign = val < 0 ? "-" : "";
    const x = Math.abs(val);
    let h1 = 1, h2 = 0, k1 = 0, k2 = 1;
    let b = x;
    for (let i = 0; i < 16; i++) {
      const a = Math.floor(b);
      let aux = h1; h1 = a * h1 + h2; h2 = aux;
      aux = k1; k1 = a * k1 + k2; k2 = aux;
      if (Math.abs(x - h1 / k1) < 1e-9 || k1 > 10000) break;
      b = 1 / (b - a);
    }
    if (k1 === 1) return `${sign}${h1}`;
    return `${sign}${h1}/${k1}`;
  }

  function evaluateExpression(raw) {
    if (!raw.trim()) return 0;

    // Normalize display tokens to JS math calls
    let js = raw
      .replace(/π/g, "Math.PI")
      .replace(/\be\b/g, "Math.E")
      .replace(/\bmod\b/g, "%")
      .replace(/(\d+(?:\.\d+)?)!/g, "fact($1)")
      .replace(/(\d+)\s*C\s*(\d+)/g, "nCr($1,$2)")
      .replace(/(\d+)\s*P\s*(\d+)/g, "nPr($1,$2)")
      .replace(/\^/g, "**");

    const scope = {
      Math,
      fact: factorial,
      nCr,
      nPr,
      sin: (x) => Math.sin(toRad(x)),
      cos: (x) => Math.cos(toRad(x)),
      tan: (x) => Math.tan(toRad(x)),
      asin: (x) => fromRad(Math.asin(x)),
      acos: (x) => fromRad(Math.acos(x)),
      atan: (x) => fromRad(Math.atan(x)),
      sinh: Math.sinh,
      cosh: Math.cosh,
      tanh: Math.tanh,
      asinh: Math.asinh,
      acosh: Math.acosh,
      atanh: Math.atanh,
      log2: Math.log2,
      ln: Math.log,
      log10: Math.log10,
      sqrt: Math.sqrt,
      cbrt: Math.cbrt,
      abs: Math.abs,
      pow10: (x) => Math.pow(10, x),
      exp: Math.exp,
      yroot: (x, y) => Math.pow(x, 1 / y),
      logbase: (x, y) => Math.log(x) / Math.log(y),
    };

    const keys = Object.keys(scope);
    const vals = Object.values(scope);
    const fn = new Function(...keys, `"use strict"; return (${js});`);
    const out = fn(...vals);
    if (typeof out !== "number" || Number.isNaN(out)) throw new Error("Invalid");
    if (!Number.isFinite(out)) return out > 0 ? "Infinity" : "-Infinity";
    return Number(out.toPrecision(12)).toString();
  }

  function updateDisplay() {
    const exprEl = $("calc-expr");
    const resEl = $("calc-res");
    const memEl = $("calc-mem-badge");
    if (exprEl) exprEl.value = calcState.expr;
    if (resEl) resEl.value = calcState.result;
    if (memEl) memEl.style.visibility = calcState.hasMemory ? "visible" : "hidden";

    // Sync Casio LCD
    const cExpr = $("casio-expr");
    const cRes = $("casio-res");
    const cShift = $("casio-shift-ind");
    const cAngle = $("casio-angle-ind");
    const cMem = $("casio-mem-ind");
    if (cExpr) cExpr.value = calcState.expr;
    if (cRes) cRes.value = calcState.sdAsFraction && !Number.isNaN(Number(calcState.result))
      ? toFractionString(Number(calcState.result))
      : calcState.result;
    if (cShift) cShift.classList.toggle("on", calcState.casioShift);
    if (cAngle) cAngle.textContent = calcState.angleMode === "Deg" ? "D" : "R";
    if (cMem) cMem.classList.toggle("on", calcState.hasMemory);
    const shiftBtn = $("btn-casio-shift");
    if (shiftBtn) shiftBtn.classList.toggle("active", calcState.casioShift);
  }

  function appendToken(tok) {
    if (calcState.justEvaluated && /^[0-9.(]$/.test(tok)) {
      calcState.expr = "";
    }
    calcState.justEvaluated = false;
    calcState.expr += tok;
    updateDisplay();
  }

  function applyUnary(fnName) {
    try {
      const val = calcState.expr
        ? Number(evaluateExpression(calcState.expr))
        : Number(calcState.result);
      let out;
      switch (fnName) {
        case "neg": out = -val; break;
        case "inv": out = 1 / val; break;
        case "sq": out = val * val; break;
        case "cb": out = val * val * val; break;
        case "sqrt": out = Math.sqrt(val); break;
        case "cbrt": out = Math.cbrt(val); break;
        case "abs": out = Math.abs(val); break;
        case "fact": out = factorial(val); break;
        case "exp10": out = Math.pow(10, val); break;
        case "expE": out = Math.exp(val); break;
        case "ln": out = Math.log(val); break;
        case "log": out = Math.log10(val); break;
        case "log2": out = Math.log2(val); break;
        case "sin": out = Math.sin(toRad(val)); break;
        case "cos": out = Math.cos(toRad(val)); break;
        case "tan": out = Math.tan(toRad(val)); break;
        case "asin": out = fromRad(Math.asin(val)); break;
        case "acos": out = fromRad(Math.acos(val)); break;
        case "atan": out = fromRad(Math.atan(val)); break;
        case "sinh": out = Math.sinh(val); break;
        case "cosh": out = Math.cosh(val); break;
        case "tanh": out = Math.tanh(val); break;
        case "asinh": out = Math.asinh(val); break;
        case "acosh": out = Math.acosh(val); break;
        case "atanh": out = Math.atanh(val); break;
        case "pct": out = val / 100; break;
        default: out = val;
      }
      if (typeof out !== "number" || Number.isNaN(out)) throw new Error("Math Error");
      const formatted = Number.isFinite(out) ? Number(out.toPrecision(12)).toString() : String(out);
      calcState.result = formatted;
      calcState.expr = formatted;
      calcState.justEvaluated = true;
    } catch (_) {
      calcState.result = "Error";
    }
    updateDisplay();
  }

  function solveEqual() {
    if (!calcState.expr.trim()) return;
    try {
      const out = evaluateExpression(calcState.expr);
      calcState.history.push(calcState.expr);
      calcState.histIdx = calcState.history.length;
      calcState.result = String(out);
      calcState.ans = String(out);
      calcState.sdAsFraction = false;
      calcState.justEvaluated = true;
    } catch (_) {
      calcState.result = "Error";
    }
    updateDisplay();
  }

  function handleAction(action, value) {
    switch (action) {
      case "tok":
        appendToken(value);
        break;
      case "unary":
        applyUnary(value);
        break;
      case "eq":
        solveEqual();
        break;
      case "clear":
        calcState.expr = "";
        calcState.result = "0";
        calcState.justEvaluated = false;
        updateDisplay();
        break;
      case "back":
        calcState.expr = calcState.expr.slice(0, -1);
        updateDisplay();
        break;
      case "mc":
        calcState.memory = 0;
        calcState.hasMemory = false;
        updateDisplay();
        break;
      case "mr":
        appendToken(String(calcState.memory));
        break;
      case "ms": {
        const v = Number(calcState.result);
        if (!Number.isNaN(v)) {
          calcState.memory = v;
          calcState.hasMemory = true;
        }
        updateDisplay();
        break;
      }
      case "mplus": {
        const v = Number(calcState.result);
        if (!Number.isNaN(v)) {
          calcState.memory += v;
          calcState.hasMemory = true;
        }
        updateDisplay();
        break;
      }
      case "mminus": {
        const v = Number(calcState.result);
        if (!Number.isNaN(v)) {
          calcState.memory -= v;
          calcState.hasMemory = true;
        }
        updateDisplay();
        break;
      }
    }
  }

  function initCalculator() {
    const modal = $("calc-modal");
    const openBtn = $("btn-calc");
    const closeBtn = $("btn-close-calc");
    const copyBtn = $("btn-calc-copy");
    if (!modal || !openBtn) return;

    openBtn.addEventListener("click", () => {
      modal.classList.toggle("open");
      updateDisplay();
    });
    closeBtn.addEventListener("click", () => modal.classList.remove("open"));

    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(calcState.result).catch(() => {});
        }
        copyBtn.textContent = "Copied!";
        setTimeout(() => { copyBtn.textContent = "Copy"; }, 1200);
      });
    }

    document.querySelectorAll('input[name="calc-angle"]').forEach((r) => {
      r.addEventListener("change", (e) => {
        calcState.angleMode = e.target.value;
      });
    });

    modal.querySelectorAll("[data-calc-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        handleAction(btn.dataset.calcAction, btn.dataset.calcVal || "");
      });
    });

    // Mode Switching (GATE vs Casio fx-570VN PLUS)
    document.querySelectorAll("[data-calc-mode]").forEach((tab) => {
      tab.addEventListener("click", () => {
        calcState.mode = tab.dataset.calcMode;
        document.querySelectorAll("[data-calc-mode]").forEach((t) => {
          t.classList.toggle("active", t.dataset.calcMode === calcState.mode);
        });
        $("calc-view-gate").style.display = calcState.mode === "gate" ? "flex" : "none";
        $("calc-view-casio").style.display = calcState.mode === "casio" ? "flex" : "none";
        modal.style.width = calcState.mode === "casio" ? "395px" : "580px";
        updateDisplay();
      });
    });

    // Casio SHIFT & DRG
    const shiftBtn = $("btn-casio-shift");
    if (shiftBtn) {
      shiftBtn.addEventListener("click", () => {
        calcState.casioShift = !calcState.casioShift;
        updateDisplay();
      });
    }

    const drgBtn = document.querySelector("[data-casio-angle]");
    if (drgBtn) {
      drgBtn.addEventListener("click", () => {
        calcState.angleMode = calcState.angleMode === "Deg" ? "Rad" : "Deg";
        document.querySelectorAll('input[name="calc-angle"]').forEach((r) => {
          r.checked = r.value === calcState.angleMode;
        });
        updateDisplay();
      });
    }

    // Casio Function & Token Buttons
    modal.querySelectorAll("#calc-view-casio [data-casio-tok], #calc-view-casio [data-casio-fn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const useShift = calcState.casioShift;
        calcState.casioShift = false;

        if (useShift && btn.dataset.casioShiftTok) {
          appendToken(btn.dataset.casioShiftTok);
          return;
        }
        if (useShift && btn.dataset.casioShift) {
          const sfn = btn.dataset.casioShift;
          if (sfn === "mc") handleAction("mc");
          else if (sfn === "npr") appendToken(" P ");
          else if (sfn === "ncr") appendToken(" C ");
          else applyUnary(sfn);
          return;
        }
        if (btn.dataset.casioTok) {
          const tok = btn.dataset.casioTok === "mod" ? " mod " : btn.dataset.casioTok;
          appendToken(tok);
          return;
        }
        const fn = btn.dataset.casioFn;
        if (fn === "ac") handleAction("clear");
        else if (fn === "del") handleAction("back");
        else if (fn === "eq") solveEqual();
        else if (fn === "ans") appendToken(calcState.ans || "0");
        else if (fn === "ncr") appendToken(" C ");
        else if (fn === "npr") appendToken(" P ");
        else if (fn === "mplus") handleAction("mplus");
        else if (fn === "mr") handleAction("mr");
        else if (fn === "histUp") {
          if (calcState.history.length && calcState.histIdx > 0) {
            calcState.histIdx--;
            calcState.expr = calcState.history[calcState.histIdx];
            updateDisplay();
          }
        } else if (fn === "histDown") {
          if (calcState.histIdx < calcState.history.length - 1) {
            calcState.histIdx++;
            calcState.expr = calcState.history[calcState.histIdx];
            updateDisplay();
          }
        } else if (fn === "sd") {
          calcState.sdAsFraction = !calcState.sdAsFraction;
          updateDisplay();
        } else if (fn) {
          applyUnary(fn);
        }
      });
    });

    // Keyboard support when calculator is open and not typing in search/notes
    document.addEventListener("keydown", (e) => {
      if (!modal.classList.contains("open")) return;
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") {
        return;
      }
      if (/^[0-9.+\-*/()%]$/.test(e.key)) {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === "Enter") {
        e.preventDefault();
        solveEqual();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleAction("back");
      }
    });

    // Draggable header on desktop
    const header = $("calc-drag-header");
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;
    header.addEventListener("mousedown", (e) => {
      if (e.target.tagName === "BUTTON") return;
      dragging = true;
      const rect = modal.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      modal.style.right = "auto";
      modal.style.bottom = "auto";
      modal.style.left = `${rect.left}px`;
      modal.style.top = `${rect.top}px`;
    });
    document.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      modal.style.left = `${Math.max(0, Math.min(window.innerWidth - 120, e.clientX - offsetX))}px`;
      modal.style.top = `${Math.max(0, Math.min(window.innerHeight - 80, e.clientY - offsetY))}px`;
    });
    document.addEventListener("mouseup", () => { dragging = false; });

    updateDisplay();
  }

  document.addEventListener("DOMContentLoaded", initCalculator);
})();
