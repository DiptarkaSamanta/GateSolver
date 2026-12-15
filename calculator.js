(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const CONSTANTS = [
    { name: "c (Speed of light)", val: "299792458" },
    { name: "g (Gravity)", val: "9.80665" },
    { name: "h (Planck)", val: "6.62607015e-34" },
    { name: "k (Boltzmann)", val: "1.380649e-23" },
    { name: "NA (Avogadro)", val: "6.02214076e23" },
    { name: "R (Gas const)", val: "8.314462618" },
    { name: "ε0 (Permittivity)", val: "8.854187817e-12" },
    { name: "e (Elem. charge)", val: "1.602176634e-19" },
  ];

  const CONVERSIONS = [
    { label: "in → cm (×2.54)", factor: 2.54 },
    { label: "cm → in (÷2.54)", factor: 1 / 2.54 },
    { label: "km/h → m/s (÷3.6)", factor: 1 / 3.6 },
    { label: "m/s → km/h (×3.6)", factor: 3.6 },
    { label: "deg → rad", factor: Math.PI / 180 },
    { label: "rad → deg", factor: 180 / Math.PI },
    { label: "cal → J (×4.184)", factor: 4.184 },
    { label: "atm → kPa (×101.325)", factor: 101.325 },
  ];

  const calcState = {
    mode: "gate", // "gate" | "casio"
    casioMode: "COMP", // COMP | CMPLX | STAT | BASE | EQN | MATRIX | TABLE | VECTOR | MENU | CONST | CONV
    casioBase: "DEC",  // DEC | HEX | BIN | OCT
    expr: "",
    result: "0",
    ans: "0",
    angleMode: "Deg",
    memory: 0,
    hasMemory: false,
    vars: { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, x: 0, y: 0, M: 0 },
    justEvaluated: false,
    casioShift: false,
    casioAlpha: false,
    casioHyp: false,
    sdAsFraction: false,
    history: [],
    histIdx: -1,
    matDim: 2,
    matA: [[1, 2, 0], [3, 4, 0], [0, 0, 1]],
    matB: [[5, 6, 0], [7, 8, 0], [0, 0, 1]],
    vctA: [1, 2, 3],
    vctB: [4, 5, 6],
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

  function evalWithVar(exprStr, xVal) {
    const savedX = calcState.vars.x;
    calcState.vars.x = xVal;
    try {
      return Number(evaluateExpression(exprStr));
    } finally {
      calcState.vars.x = savedX;
    }
  }

  function integralFn(fnExpr, a, b) {
    const n = 100;
    const h = (b - a) / n;
    let sum = evalWithVar(String(fnExpr), a) + evalWithVar(String(fnExpr), b);
    for (let i = 1; i < n; i++) {
      sum += (i % 2 === 0 ? 2 : 4) * evalWithVar(String(fnExpr), a + i * h);
    }
    return (h / 3) * sum;
  }

  function derivFn(fnExpr, x0) {
    const h = 1e-5;
    return (evalWithVar(String(fnExpr), x0 + h) - evalWithVar(String(fnExpr), x0 - h)) / (2 * h);
  }

  function sumFn(fnExpr, start, end) {
    let total = 0;
    for (let k = Math.round(start); k <= Math.round(end); k++) {
      total += evalWithVar(String(fnExpr), k);
    }
    return total;
  }

  function evaluateExpression(raw) {
    if (!raw.trim()) return 0;

    // Handle Pol(x,y) or Rec(r,theta) directly
    const polM = raw.match(/^Pol\(([^,]+),([^)]+)\)$/i);
    if (polM) {
      const x = Number(evaluateExpression(polM[1]));
      const y = Number(evaluateExpression(polM[2]));
      const r = Math.hypot(x, y);
      const th = fromRad(Math.atan2(y, x));
      return `r=${Number(r.toPrecision(8))}, θ=${Number(th.toPrecision(8))}`;
    }
    const recM = raw.match(/^Rec\(([^,]+),([^)]+)\)$/i);
    if (recM) {
      const r = Number(evaluateExpression(recM[1]));
      const th = toRad(Number(evaluateExpression(recM[2])));
      return `x=${Number((r * Math.cos(th)).toPrecision(8))}, y=${Number((r * Math.sin(th)).toPrecision(8))}`;
    }

    // Auto-close any unclosed parentheses
    const openParens = (raw.match(/\(/g) || []).length;
    const closeParens = (raw.match(/\)/g) || []).length;
    if (openParens > closeParens) {
      raw = raw + ")".repeat(openParens - closeParens);
    }

    let js = raw
      .replace(/π/g, "Math.PI")
      .replace(/\be\b/g, "Math.E")
      .replace(/\bmod\b/g, "%")
      .replace(/(\d+(?:\.\d+)?)\s*yroot\s*(-?\d+(?:\.\d+)?|\([^)]+\))/g, "yroot($1,$2)")
      .replace(/(\([^)]+\))\s*yroot\s*(-?\d+(?:\.\d+)?|\([^)]+\))/g, "yroot($1,$2)")
      .replace(/(\d+(?:\.\d+)?)\s*logbase\s*(-?\d+(?:\.\d+)?|\([^)]+\))/g, "logbase($1,$2)")
      .replace(/(\([^)]+\))\s*logbase\s*(-?\d+(?:\.\d+)?|\([^)]+\))/g, "logbase($1,$2)")
      .replace(/(\d)(?=\()/g, "$1*")
      .replace(/\)(?=\d|\()/g, ")*")
      .replace(/(\d)(?=Math\.)/g, "$1*")
      .replace(/(\d+(?:\.\d+)?)!/g, "fact($1)")
      .replace(/(\d+)\s*C\s*(\d+)/g, "nCr($1,$2)")
      .replace(/(\d+)\s*P\s*(\d+)/g, "nPr($1,$2)")
      .replace(/integral\(([^,]+),([^,]+),([^)]+)\)/g, (_, f, a, b) => `integralFn(${JSON.stringify(f)},${a},${b})`)
      .replace(/deriv\(([^,]+),([^)]+)\)/g, (_, f, x) => `derivFn(${JSON.stringify(f)},${x})`)
      .replace(/sum\(([^,]+),([^,]+),([^)]+)\)/g, (_, f, s, e) => `sumFn(${JSON.stringify(f)},${s},${e})`)
      .replace(/\^/g, "**");

    const scope = {
      Math,
      fact: factorial,
      nCr,
      nPr,
      integralFn,
      derivFn,
      sumFn,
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
      A: calcState.vars.A,
      B: calcState.vars.B,
      C: calcState.vars.C,
      D: calcState.vars.D,
      E: calcState.vars.E,
      F: calcState.vars.F,
      x: calcState.vars.x,
      y: calcState.vars.y,
      M: calcState.memory,
    };

    const keys = Object.keys(scope);
    const vals = Object.values(scope);
    const fn = new Function(...keys, `"use strict"; return (${js});`);
    const out = fn(...vals);
    if (typeof out === "string") return out;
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

    const cExpr = $("casio-expr");
    const cRes = $("casio-res");
    const cShift = $("casio-shift-ind");
    const cAlpha = $("casio-alpha-ind");
    const cMode = $("casio-mode-ind");
    const cAngle = $("casio-angle-ind");
    const cMem = $("casio-mem-ind");
    if (cExpr) cExpr.value = calcState.expr;
    if (cRes) {
      cRes.value = calcState.sdAsFraction && !Number.isNaN(Number(calcState.result))
        ? toFractionString(Number(calcState.result))
        : calcState.result;
    }
    if (cShift) cShift.classList.toggle("on", calcState.casioShift);
    if (cAlpha) cAlpha.classList.toggle("on", calcState.casioAlpha);
    if (cMode) cMode.textContent = calcState.casioMode === "BASE" ? `BASE:${calcState.casioBase}` : calcState.casioMode;
    if (cAngle) cAngle.textContent = calcState.angleMode === "Deg" ? "D" : "R";
    if (cMem) cMem.classList.toggle("on", calcState.hasMemory);

    const shiftBtn = $("btn-casio-shift");
    const alphaBtn = $("btn-casio-alpha");
    if (shiftBtn) shiftBtn.classList.toggle("active", calcState.casioShift);
    if (alphaBtn) alphaBtn.classList.toggle("active", calcState.casioAlpha);
  }

  // --- Casio Sub-Panels (MODE, BASE-N, MATRIX, CMPLX, STAT, EQN, TABLE, VECTOR, CONST, CONV) ---
  function setCasioMode(mode) {
    calcState.casioMode = mode;
    const sub = $("es991-subpanel");
    const main = $("es991-main-lcd");
    if (mode === "COMP") {
      sub.style.display = "none";
      main.style.display = "block";
    } else {
      main.style.display = "none";
      sub.style.display = "flex";
      renderSubPanel();
    }
    updateDisplay();
  }

  function matDet(m, n) {
    if (n === 1) return m[0][0];
    if (n === 2) return m[0][0] * m[1][1] - m[0][1] * m[1][0];
    return (
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    );
  }

  function matInv(m, n) {
    const d = matDet(m, n);
    if (Math.abs(d) < 1e-12) return null;
    if (n === 2) {
      return [
        [m[1][1] / d, -m[0][1] / d],
        [-m[1][0] / d, m[0][0] / d],
      ];
    }
    const cof = Array.from({ length: 3 }, () => [0, 0, 0]);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const sub = [];
        for (let i = 0; i < 3; i++) {
          if (i === r) continue;
          const row = [];
          for (let j = 0; j < 3; j++) if (j !== c) row.push(m[i][j]);
          sub.push(row);
        }
        cof[c][r] = (((r + c) % 2 === 0 ? 1 : -1) * (sub[0][0] * sub[1][1] - sub[0][1] * sub[1][0])) / d;
      }
    }
    return cof;
  }

  function formatMat(m, n) {
    return m.slice(0, n).map((r) => "[ " + r.slice(0, n).map((v) => Number(v.toPrecision(5))).join("  ") + " ]").join("\n");
  }

  function renderSubPanel() {
    const sub = $("es991-subpanel");
    const m = calcState.casioMode;

    if (m === "MENU") {
      sub.innerHTML = `
        <div class="es991-menu-grid">
          <button class="es991-menu-btn" data-set-mode="COMP">1: COMP</button>
          <button class="es991-menu-btn" data-set-mode="CMPLX">2: CMPLX</button>
          <button class="es991-menu-btn" data-set-mode="STAT">3: STAT</button>
          <button class="es991-menu-btn" data-set-mode="BASE">4: BASE-N</button>
          <button class="es991-menu-btn" data-set-mode="EQN">5: EQN</button>
          <button class="es991-menu-btn" data-set-mode="MATRIX">6: MATRIX</button>
          <button class="es991-menu-btn" data-set-mode="TABLE">7: TABLE</button>
          <button class="es991-menu-btn" data-set-mode="VECTOR">8: VECTOR</button>
        </div>`;
      sub.querySelectorAll("[data-set-mode]").forEach((b) => {
        b.addEventListener("click", () => setCasioMode(b.dataset.setMode));
      });
      return;
    }

    if (m === "BASE") {
      sub.innerHTML = `
        <div class="es991-sub-row">
          <button class="es991-menu-btn ${calcState.casioBase === "DEC" ? "active" : ""}" data-b="DEC">DEC</button>
          <button class="es991-menu-btn ${calcState.casioBase === "HEX" ? "active" : ""}" data-b="HEX">HEX</button>
          <button class="es991-menu-btn ${calcState.casioBase === "BIN" ? "active" : ""}" data-b="BIN">BIN</button>
          <button class="es991-menu-btn ${calcState.casioBase === "OCT" ? "active" : ""}" data-b="OCT">OCT</button>
          <button class="es991-menu-btn" data-back-comp="1">COMP</button>
        </div>
        <input class="es991-sub-input" id="base-input" placeholder="Enter value (e.g. 255, FF, 1010, or 12 & 10)" />
        <div class="es991-sub-res" id="base-out">DEC: 0 | HEX: 0 | BIN: 0 | OCT: 0</div>`;
      const updateBase = () => {
        const raw = ($("base-input").value || "0").trim();
        const radix = { DEC: 10, HEX: 16, BIN: 2, OCT: 8 }[calcState.casioBase];
        let val = parseInt(raw, radix);
        if (Number.isNaN(val)) {
          $("base-out").textContent = "Invalid number for " + calcState.casioBase;
          return;
        }
        val = val | 0;
        const u = val >>> 0;
        $("base-out").textContent = `DEC: ${val}\nHEX: ${u.toString(16).toUpperCase()}\nBIN: ${u.toString(2)}\nOCT: ${u.toString(8)}`;
      };
      sub.querySelectorAll("[data-b]").forEach((b) => b.addEventListener("click", () => {
        calcState.casioBase = b.dataset.b;
        renderSubPanel();
        updateDisplay();
      }));
      sub.querySelector("[data-back-comp]").addEventListener("click", () => setCasioMode("COMP"));
      $("base-input").addEventListener("input", updateBase);
      return;
    }

    if (m === "MATRIX") {
      const n = calcState.matDim;
      const makeGrid = (idPrefix, mat) => {
        let html = `<div class="es991-mat-grid" style="grid-template-columns:repeat(${n},1fr);">`;
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            html += `<input type="number" class="es991-sub-input" data-mat="${idPrefix}" data-r="${r}" data-c="${c}" value="${mat[r][c]}" />`;
          }
        }
        return html + "</div>";
      };
      sub.innerHTML = `
        <div class="es991-sub-row">
          <button class="es991-menu-btn ${n === 2 ? "active" : ""}" data-mdim="2">2×2</button>
          <button class="es991-menu-btn ${n === 3 ? "active" : ""}" data-mdim="3">3×3</button>
          <button class="es991-menu-btn" data-mop="add">A+B</button>
          <button class="es991-menu-btn" data-mop="sub">A-B</button>
          <button class="es991-menu-btn" data-mop="mul">A×B</button>
          <button class="es991-menu-btn" data-mop="det">det(A)</button>
          <button class="es991-menu-btn" data-mop="inv">A⁻¹</button>
          <button class="es991-menu-btn" data-mop="trn">Trn(A)</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <div><div>MatA</div>${makeGrid("A", calcState.matA)}</div>
          <div><div>MatB</div>${makeGrid("B", calcState.matB)}</div>
        </div>
        <div class="es991-sub-res" id="mat-out">Select an operation above.</div>`;

      sub.querySelectorAll("[data-mat]").forEach((inp) => {
        inp.addEventListener("input", () => {
          const target = inp.dataset.mat === "A" ? calcState.matA : calcState.matB;
          target[Number(inp.dataset.r)][Number(inp.dataset.c)] = parseFloat(inp.value) || 0;
        });
      });
      sub.querySelectorAll("[data-mdim]").forEach((b) => b.addEventListener("click", () => {
        calcState.matDim = Number(b.dataset.mdim);
        renderSubPanel();
      }));
      sub.querySelectorAll("[data-mop]").forEach((b) => b.addEventListener("click", () => {
        const A = calcState.matA, B = calcState.matB, op = b.dataset.mop;
        if (op === "det") {
          $("mat-out").textContent = `det(MatA) = ${Number(matDet(A, n).toPrecision(10))}`;
        } else if (op === "inv") {
          const inv = matInv(A, n);
          $("mat-out").textContent = inv ? formatMat(inv, n) : "Singular Matrix (det = 0)";
        } else if (op === "trn") {
          const tr = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (__, c) => A[c][r]));
          $("mat-out").textContent = formatMat(tr, n);
        } else if (op === "add" || op === "sub") {
          const s = op === "add" ? 1 : -1;
          const res = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (__, c) => A[r][c] + s * B[r][c]));
          $("mat-out").textContent = formatMat(res, n);
        } else if (op === "mul") {
          const res = Array.from({ length: n }, (_, r) =>
            Array.from({ length: n }, (__, c) => {
              let sum = 0;
              for (let k = 0; k < n; k++) sum += A[r][k] * B[k][c];
              return sum;
            })
          );
          $("mat-out").textContent = formatMat(res, n);
        }
      }));
      return;
    }

    if (m === "CMPLX") {
      sub.innerHTML = `
        <div class="es991-sub-row">
          <span>z1:</span><input class="es991-sub-input" id="c-a" value="3" style="width:42px;" />+<input class="es991-sub-input" id="c-b" value="4" style="width:42px;" />i
          <span>z2:</span><input class="es991-sub-input" id="c-c" value="1" style="width:42px;" />+<input class="es991-sub-input" id="c-d" value="-2" style="width:42px;" />i
        </div>
        <div class="es991-sub-row">
          <button class="es991-menu-btn" data-cop="add">z1+z2</button>
          <button class="es991-menu-btn" data-cop="sub">z1-z2</button>
          <button class="es991-menu-btn" data-cop="mul">z1×z2</button>
          <button class="es991-menu-btn" data-cop="div">z1÷z2</button>
          <button class="es991-menu-btn" data-cop="pol">|z1|∠θ</button>
          <button class="es991-menu-btn" data-cop="conj">conj(z1)</button>
        </div>
        <div class="es991-sub-res" id="cmplx-out">5∠53.13°</div>`;
      const fmtC = (r, im) => `${Number(r.toPrecision(6))} ${im >= 0 ? "+" : "-"} ${Number(Math.abs(im).toPrecision(6))}i`;
      sub.querySelectorAll("[data-cop]").forEach((b) => b.addEventListener("click", () => {
        const a = parseFloat($("c-a").value) || 0, bb = parseFloat($("c-b").value) || 0;
        const c = parseFloat($("c-c").value) || 0, d = parseFloat($("c-d").value) || 0;
        const op = b.dataset.cop;
        if (op === "add") $("cmplx-out").textContent = fmtC(a + c, bb + d);
        else if (op === "sub") $("cmplx-out").textContent = fmtC(a - c, bb - d);
        else if (op === "mul") $("cmplx-out").textContent = fmtC(a * c - bb * d, a * d + bb * c);
        else if (op === "div") {
          const den = c * c + d * d || 1e-15;
          $("cmplx-out").textContent = fmtC((a * c + bb * d) / den, (bb * c - a * d) / den);
        } else if (op === "pol") {
          $("cmplx-out").textContent = `r = ${Number(Math.hypot(a, bb).toPrecision(7))}, θ = ${Number(fromRad(Math.atan2(bb, a)).toPrecision(7))}°`;
        } else if (op === "conj") $("cmplx-out").textContent = fmtC(a, -bb);
      }));
      return;
    }

    if (m === "STAT") {
      sub.innerHTML = `
        <input class="es991-sub-input" id="stat-data" value="10, 12, 15, 18, 20" placeholder="Comma-separated numbers" />
        <button class="es991-menu-btn" id="btn-run-stat">Compute 1-Var Stats</button>
        <div class="es991-sub-res" id="stat-out">Click Compute to see n, x̄, Σx, σx, sx</div>`;
      const runStat = () => {
        const nums = ($("stat-data").value || "").split(/[\s,;]+/).map(Number).filter((x) => !Number.isNaN(x));
        if (!nums.length) { $("stat-out").textContent = "Enter numbers."; return; }
        const n = nums.length;
        const sum = nums.reduce((a, b) => a + b, 0);
        const sum2 = nums.reduce((a, b) => a + b * b, 0);
        const mean = sum / n;
        const varPop = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
        const varSamp = n > 1 ? (varPop * n) / (n - 1) : 0;
        $("stat-out").textContent = `n=${n}  x̄=${mean.toPrecision(6)}  Σx=${sum}\nΣx²=${sum2}  σx=${Math.sqrt(varPop).toPrecision(6)}  sx=${Math.sqrt(varSamp).toPrecision(6)}`;
      };
      $("btn-run-stat").addEventListener("click", runStat);
      runStat();
      return;
    }

    if (m === "EQN") {
      sub.innerHTML = `
        <div class="es991-sub-row">
          <span>ax²+bx+c=0:</span>
          <input class="es991-sub-input" id="eq-a" value="1" style="width:42px;" />
          <input class="es991-sub-input" id="eq-b" value="-5" style="width:42px;" />
          <input class="es991-sub-input" id="eq-c" value="6" style="width:42px;" />
          <button class="es991-menu-btn" id="btn-solve-quad">Solve</button>
        </div>
        <div class="es991-sub-res" id="eqn-out">x1 = 3, x2 = 2</div>`;
      $("btn-solve-quad").addEventListener("click", () => {
        const a = parseFloat($("eq-a").value) || 0, b = parseFloat($("eq-b").value) || 0, c = parseFloat($("eq-c").value) || 0;
        if (a === 0) { $("eqn-out").textContent = b !== 0 ? `x = ${-c / b}` : "No solution"; return; }
        const disc = b * b - 4 * a * c;
        if (disc >= 0) {
          $("eqn-out").textContent = `x₁ = ${Number(((-b + Math.sqrt(disc)) / (2 * a)).toPrecision(7))}\nx₂ = ${Number(((-b - Math.sqrt(disc)) / (2 * a)).toPrecision(7))}`;
        } else {
          const re = Number((-b / (2 * a)).toPrecision(6));
          const im = Number((Math.sqrt(-disc) / (2 * a)).toPrecision(6));
          $("eqn-out").textContent = `x₁ = ${re} + ${im}i\nx₂ = ${re} - ${im}i`;
        }
      });
      return;
    }

    if (m === "TABLE") {
      sub.innerHTML = `
        <div class="es991-sub-row">
          <span>f(x)=</span><input class="es991-sub-input" id="tbl-fn" value="x^2 + 1" style="flex:1;" />
          <span>Start</span><input class="es991-sub-input" id="tbl-s" value="1" style="width:36px;" />
          <span>End</span><input class="es991-sub-input" id="tbl-e" value="5" style="width:36px;" />
          <span>Step</span><input class="es991-sub-input" id="tbl-st" value="1" style="width:36px;" />
          <button class="es991-menu-btn" id="btn-run-tbl">Go</button>
        </div>
        <div class="es991-sub-res" id="tbl-out"></div>`;
      const runTbl = () => {
        const fn = $("tbl-fn").value;
        const s = parseFloat($("tbl-s").value) || 0, e = parseFloat($("tbl-e").value) || 5, st = parseFloat($("tbl-st").value) || 1;
        const lines = [];
        for (let xv = s; xv <= e + 1e-9 && lines.length < 20; xv += st) {
          lines.push(`x=${Number(xv.toPrecision(4))} → f(x)=${Number(evalWithVar(fn, xv).toPrecision(7))}`);
        }
        $("tbl-out").textContent = lines.join("\n");
      };
      $("btn-run-tbl").addEventListener("click", runTbl);
      runTbl();
      return;
    }

    if (m === "VECTOR") {
      sub.innerHTML = `
        <div class="es991-sub-row">
          <span>A:</span>
          <input class="es991-sub-input" id="va0" value="${calcState.vctA[0]}" style="width:36px;" />
          <input class="es991-sub-input" id="va1" value="${calcState.vctA[1]}" style="width:36px;" />
          <input class="es991-sub-input" id="va2" value="${calcState.vctA[2]}" style="width:36px;" />
          <span>B:</span>
          <input class="es991-sub-input" id="vb0" value="${calcState.vctB[0]}" style="width:36px;" />
          <input class="es991-sub-input" id="vb1" value="${calcState.vctB[1]}" style="width:36px;" />
          <input class="es991-sub-input" id="vb2" value="${calcState.vctB[2]}" style="width:36px;" />
        </div>
        <div class="es991-sub-row">
          <button class="es991-menu-btn" data-vop="dot">A·B</button>
          <button class="es991-menu-btn" data-vop="cross">A×B</button>
          <button class="es991-menu-btn" data-vop="add">A+B</button>
          <button class="es991-menu-btn" data-vop="mag">|A|</button>
        </div>
        <div class="es991-sub-res" id="vct-out">Select vector operation.</div>`;
      sub.querySelectorAll("[data-vop]").forEach((b) => b.addEventListener("click", () => {
        const A = [0, 1, 2].map((i) => parseFloat($(`va${i}`).value) || 0);
        const B = [0, 1, 2].map((i) => parseFloat($(`vb${i}`).value) || 0);
        const op = b.dataset.vop;
        if (op === "dot") $("vct-out").textContent = `A · B = ${A[0] * B[0] + A[1] * B[1] + A[2] * B[2]}`;
        else if (op === "cross") $("vct-out").textContent = `A × B = [${A[1] * B[2] - A[2] * B[1]}, ${A[2] * B[0] - A[0] * B[2]}, ${A[0] * B[1] - A[1] * B[0]}]`;
        else if (op === "add") $("vct-out").textContent = `A + B = [${A[0] + B[0]}, ${A[1] + B[1]}, ${A[2] + B[2]}]`;
        else if (op === "mag") $("vct-out").textContent = `|A| = ${Number(Math.hypot(...A).toPrecision(7))}`;
      }));
      return;
    }

    if (m === "CONST") {
      sub.innerHTML = `<div class="es991-menu-grid">${CONSTANTS.map((c) => `<button class="es991-menu-btn" data-ins="${c.val}">${c.name}</button>`).join("")}</div>`;
      sub.querySelectorAll("[data-ins]").forEach((b) => b.addEventListener("click", () => {
        setCasioMode("COMP");
        appendToken(b.dataset.ins);
      }));
      return;
    }

    if (m === "CONV") {
      sub.innerHTML = `<div class="es991-menu-grid">${CONVERSIONS.map((c) => `<button class="es991-menu-btn" data-fac="${c.factor}">${c.label}</button>`).join("")}</div>`;
      sub.querySelectorAll("[data-fac]").forEach((b) => b.addEventListener("click", () => {
        const fac = parseFloat(b.dataset.fac);
        setCasioMode("COMP");
        const cur = Number(calcState.result) || 1;
        calcState.result = Number((cur * fac).toPrecision(10)).toString();
        calcState.expr = calcState.result;
        updateDisplay();
      }));
    }
  }

  function appendToken(tok) {
    if (calcState.justEvaluated && /^[0-9.(]$/.test(tok)) {
      calcState.expr = "";
    }
    calcState.justEvaluated = false;
    calcState.expr += tok;
    updateDisplay();
  }

  const UNARY_EXPR_MAP = {
    neg: (x) => `(-(${x}))`,
    inv: (x) => `(1/(${x}))`,
    sq: (x) => `((${x})^2)`,
    cb: (x) => `((${x})^3)`,
    sqrt: (x) => `sqrt(${x})`,
    cbrt: (x) => `cbrt(${x})`,
    abs: (x) => `abs(${x})`,
    fact: (x) => `(${x})!`,
    exp10: (x) => `pow10(${x})`,
    expE: (x) => `exp(${x})`,
    ln: (x) => `ln(${x})`,
    log: (x) => `log10(${x})`,
    log2: (x) => `log2(${x})`,
    sin: (x) => `sin(${x})`,
    cos: (x) => `cos(${x})`,
    tan: (x) => `tan(${x})`,
    asin: (x) => `asin(${x})`,
    acos: (x) => `acos(${x})`,
    atan: (x) => `atan(${x})`,
    sinh: (x) => `sinh(${x})`,
    cosh: (x) => `cosh(${x})`,
    tanh: (x) => `tanh(${x})`,
    asinh: (x) => `asinh(${x})`,
    acosh: (x) => `acosh(${x})`,
    atanh: (x) => `atanh(${x})`,
    pct: (x) => `((${x})/100)`,
  };

  function applyUnary(fnName) {
    try {
      if (calcState.mode === "gate" && UNARY_EXPR_MAP[fnName]) {
        const expr = calcState.expr.trim();
        let nextExpr = "";
        if (!expr) {
          nextExpr = UNARY_EXPR_MAP[fnName](calcState.result || "0");
        } else {
          // Wrap only the trailing number/parenthesized operand if mid-expression (like gatecalculator.in)
          const m = expr.match(/^(.*?[+\-*/^(\s]|.*?yroot\s*|.*?logbase\s*|.*?mod\s*)(\d+(?:\.\d+)?|π|e|\([^()]+\))$/);
          if (m && m[1]) {
            nextExpr = m[1] + UNARY_EXPR_MAP[fnName](m[2]);
          } else {
            nextExpr = UNARY_EXPR_MAP[fnName](expr);
          }
        }
        const out = evaluateExpression(nextExpr);
        calcState.expr = nextExpr;
        calcState.result = String(out);
        calcState.ans = String(out);
        calcState.justEvaluated = true;
        updateDisplay();
        return;
      }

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
        case "rnd": out = Math.round(val * 1000) / 1000; break;
        case "ran": out = Number(Math.random().toFixed(4)); break;
        case "dms": {
          const d = Math.trunc(val);
          const mFloat = Math.abs(val - d) * 60;
          const m = Math.trunc(mFloat);
          const s = ((mFloat - m) * 60).toFixed(1);
          calcState.result = `${d}°${m}'${s}"`;
          calcState.justEvaluated = true;
          updateDisplay();
          return;
        }
        case "eng": {
          if (val === 0) { out = 0; break; }
          const exp = Math.floor(Math.log10(Math.abs(val)) / 3) * 3;
          const mant = val / Math.pow(10, exp);
          calcState.result = `${Number(mant.toPrecision(6))}×10^${exp}`;
          calcState.justEvaluated = true;
          updateDisplay();
          return;
        }
        default: out = val;
      }
      if (typeof out !== "number" || Number.isNaN(out)) throw new Error("Math Error");
      const formatted = Number.isFinite(out) ? Number(out.toPrecision(12)).toString() : String(out);
      calcState.result = formatted;
      calcState.expr = formatted;
      calcState.ans = formatted;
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
      case "tok": appendToken(value); break;
      case "unary": applyUnary(value); break;
      case "eq": solveEqual(); break;
      case "clear":
        calcState.expr = "";
        calcState.result = "0";
        calcState.justEvaluated = false;
        if (calcState.casioMode === "MENU" || calcState.casioMode === "CONST" || calcState.casioMode === "CONV") {
          setCasioMode("COMP");
        }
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

    const helpBtn = $("btn-calc-help");
    if (helpBtn) {
      helpBtn.addEventListener("click", () => {
        const box = $("gate-calc-help");
        if (box) box.style.display = box.style.display === "none" ? "block" : "none";
      });
    }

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
        updateDisplay();
      });
    });

    modal.querySelectorAll("[data-calc-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        handleAction(btn.dataset.calcAction, btn.dataset.calcVal || "");
      });
    });

    // Mode Switching (GATE vs Casio fx-991ES PLUS)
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

    // Casio SHIFT, ALPHA, MODE SETUP
    const shiftBtn = $("btn-casio-shift");
    if (shiftBtn) {
      shiftBtn.addEventListener("click", () => {
        calcState.casioShift = !calcState.casioShift;
        calcState.casioAlpha = false;
        updateDisplay();
      });
    }

    const alphaBtn = $("btn-casio-alpha");
    if (alphaBtn) {
      alphaBtn.addEventListener("click", () => {
        calcState.casioAlpha = !calcState.casioAlpha;
        calcState.casioShift = false;
        updateDisplay();
      });
    }

    const modeBtn = $("btn-casio-mode");
    if (modeBtn) {
      modeBtn.addEventListener("click", () => {
        setCasioMode(calcState.casioMode === "MENU" ? "COMP" : "MENU");
      });
    }

    // Casio Function & Token Buttons
    modal.querySelectorAll("#calc-view-casio [data-casio-tok], #calc-view-casio [data-casio-fn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const useShift = calcState.casioShift;
        const useAlpha = calcState.casioAlpha;
        calcState.casioShift = false;
        calcState.casioAlpha = false;

        if (useAlpha && btn.dataset.casioAlpha) {
          appendToken(btn.dataset.casioAlpha);
          return;
        }
        if (useShift && btn.dataset.casioShiftTok) {
          appendToken(btn.dataset.casioShiftTok);
          return;
        }
        if (useShift && btn.dataset.casioShift) {
          const sfn = btn.dataset.casioShift;
          if (sfn === "mc") handleAction("mc");
          else if (sfn === "mminus") handleAction("mminus");
          else if (sfn === "sto") handleAction("ms");
          else if (sfn === "npr") appendToken(" P ");
          else if (sfn === "ncr") appendToken(" C ");
          else if (sfn === "toggleAngle") {
            calcState.angleMode = calcState.angleMode === "Deg" ? "Rad" : "Deg";
            updateDisplay();
          } else if (sfn === "clrAll") {
            calcState.memory = 0;
            calcState.hasMemory = false;
            handleAction("clear");
          } else if (sfn === "constMenu") setCasioMode("CONST");
          else if (sfn === "convMenu") setCasioMode("CONV");
          else if (sfn === "openMatrix") setCasioMode("MATRIX");
          else if (sfn === "openVector") setCasioMode("VECTOR");
          else if (sfn === "openBase") setCasioMode("BASE");
          else if (sfn === "openStat") setCasioMode("STAT");
          else if (sfn === "openCmplx") setCasioMode("CMPLX");
          else if (sfn === "openEqn") setCasioMode("EQN");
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
        else if (fn === "hyp") applyUnary("sinh");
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
