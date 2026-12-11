import { icon } from './icons.js';

/**
 * Safe recursive-descent mathematical expression evaluator for AE calculations.
 * Zero eval() / Function() usage. Supports +, -, *, /, ^, parentheses, unary +/-,
 * constants (pi, π, e), and functions (sin, cos, tan, sqrt, ln, log, abs).
 */
export function evaluateAeExpression(raw, { angleMode = 'DEG' } = {}) {
  const input = String(raw || '').trim();
  if (!input) return '0';
  if (input.length > 256) return 'Error';

  const allowedFns = new Set(['sin', 'cos', 'tan', 'sqrt', 'ln', 'log', 'abs']);
  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        if (input[i] === '.') dotCount += 1;
        numStr += input[i];
        i += 1;
      }
      if (dotCount > 1 || numStr === '.') return 'Error';
      tokens.push({ type: 'num', value: Number(numStr) });
      continue;
    }
    if (/[a-zA-Zπ]/.test(ch)) {
      let id = '';
      while (i < input.length && /[a-zA-Zπ]/.test(input[i])) {
        id += input[i];
        i += 1;
      }
      const lower = id === 'π' ? 'pi' : id.toLowerCase();
      if (lower === 'pi') {
        tokens.push({ type: 'num', value: Math.PI });
      } else if (lower === 'e') {
        tokens.push({ type: 'num', value: Math.E });
      } else if (allowedFns.has(lower)) {
        tokens.push({ type: 'fn', value: lower });
      } else {
        return 'Error';
      }
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    return 'Error';
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];
  const scale = angleMode === 'DEG' ? Math.PI / 180 : 1;

  function parseExpression() {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parsePower();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePower() {
    let base = parseUnary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exp = parsePower(); // right-associative
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end');

    if (tok.type === 'num') {
      consume();
      return tok.value;
    }

    if (tok.type === 'fn') {
      const fnName = consume().value;
      if (peek()?.type !== 'op' || peek().value !== '(') {
        throw new Error('Expected (');
      }
      consume(); // '('
      const arg = parseExpression();
      if (peek()?.type !== 'op' || peek().value !== ')') {
        throw new Error('Expected )');
      }
      consume(); // ')'
      switch (fnName) {
        case 'sin': return Math.sin(arg * scale);
        case 'cos': return Math.cos(arg * scale);
        case 'tan': return Math.tan(arg * scale);
        case 'sqrt': return Math.sqrt(arg);
        case 'ln': return Math.log(arg);
        case 'log': return Math.log10(arg);
        case 'abs': return Math.abs(arg);
        default: throw new Error('Unknown function');
      }
    }

    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'op' || peek().value !== ')') {
        throw new Error('Expected )');
      }
      consume();
      return val;
    }

    throw new Error('Unexpected token');
  }

  try {
    const val = parseExpression();
    if (pos !== tokens.length || typeof val !== 'number' || !Number.isFinite(val)) {
      return 'Error';
    }
    const rounded = Math.round(val * 1e8) / 1e8;
    return String(Object.is(rounded, -0) ? 0 : rounded);
  } catch {
    return 'Error';
  }
}

export function openCalculatorModal() {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  let expr = '';
  let result = '0';
  let angleMode = 'DEG';

  modalRoot.setAttribute('aria-hidden', 'false');
  modalRoot.classList.add('open');
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-close-modal></div>
    <div class="modal-dialog modal-calc" role="dialog" aria-modal="true" aria-label="AE Scientific Calculator">
      <div class="modal-header">
        <div>
          <h2 class="modal-title">Calculator &amp; Formulas</h2>
          <p class="modal-subtitle">Quick math and AE reference.</p>
        </div>
        <button class="icon-btn" data-close-modal aria-label="Close calculator">${icon('x')}</button>
      </div>
      <div class="modal-body calc-layout">
        <div class="calc-pad-col">
          <div class="calc-display">
            <div class="calc-expr" id="calc-expr">&nbsp;</div>
            <div class="calc-result" id="calc-result">0</div>
          </div>

          <div class="calc-sci-grid" id="calc-sci-grid">
            <button class="calc-key key-sci active-mode" id="btn-angle-mode" data-key="ANGLE">DEG</button>
            <button class="calc-key key-sci" data-key="sin(">sin</button>
            <button class="calc-key key-sci" data-key="cos(">cos</button>
            <button class="calc-key key-sci" data-key="tan(">tan</button>

            <button class="calc-key key-sci" data-key="sqrt(">√</button>
            <button class="calc-key key-sci" data-key="^2">x²</button>
            <button class="calc-key key-sci" data-key="^">xʸ</button>
            <button class="calc-key key-sci" data-key="pi">π</button>

            <button class="calc-key key-sci" data-key="ln(">ln</button>
            <button class="calc-key key-sci" data-key="log(">log</button>
            <button class="calc-key key-sci" data-key="e">e</button>
            <button class="calc-key key-sci" data-key="1/(">1/x</button>
          </div>

          <div class="calc-grid" id="calc-grid">
            <button class="calc-key key-fn" data-key="C">C</button>
            <button class="calc-key key-fn" data-key="BS">⌫</button>
            <button class="calc-key key-fn" data-key="(">(</button>
            <button class="calc-key key-fn" data-key=")">)</button>

            <button class="calc-key" data-key="7">7</button>
            <button class="calc-key" data-key="8">8</button>
            <button class="calc-key" data-key="9">9</button>
            <button class="calc-key key-op" data-key="/">÷</button>

            <button class="calc-key" data-key="4">4</button>
            <button class="calc-key" data-key="5">5</button>
            <button class="calc-key" data-key="6">6</button>
            <button class="calc-key key-op" data-key="*">×</button>

            <button class="calc-key" data-key="1">1</button>
            <button class="calc-key" data-key="2">2</button>
            <button class="calc-key" data-key="3">3</button>
            <button class="calc-key key-op" data-key="-">−</button>

            <button class="calc-key" data-key="0">0</button>
            <button class="calc-key" data-key=".">.</button>
            <button class="calc-key key-eq" data-key="=">=</button>
            <button class="calc-key key-op" data-key="+">+</button>
          </div>
        </div>

        <div class="calc-ref-col">
          <h3 class="ref-heading">AE Quick Reference Formulas</h3>
          <div class="formula-card">
            <div class="formula-name">ISA Sea-Level Constants</div>
            <code>ρ₀ = 1.225 kg/m³ | P₀ = 101,325 Pa | T₀ = 288.15 K</code>
            <p>a₀ = 340.3 m/s · γ = 1.4 · R = 287 J/(kg·K)</p>
          </div>
          <div class="formula-card">
            <div class="formula-name">Aerodynamics — Dynamic Pressure &amp; Lift/Drag</div>
            <code>q = 0.5 · ρ · V²  |  L = q · S · C_L  |  M = V / a</code>
            <p>Speed of sound: a = √(γRT); aspect ratio AR = b² / S</p>
          </div>
          <div class="formula-card">
            <div class="formula-name">Isentropic Compressible Flow</div>
            <code>T₀ / T = 1 + [(γ − 1) / 2] · M²</code>
            <p>Sonic throat occurs at M = 1; P₀ / P = (T₀ / T)^(γ / (γ − 1))</p>
          </div>
          <div class="formula-card">
            <div class="formula-name">Structures — Bending, Shear &amp; Buckling</div>
            <code>σ = M · c / I  |  τ = V · Q / (I · b)  |  P_cr = π²EI / (KL)²</code>
            <p>Load factor n = L / W; simply supported midspan M_max = PL / 4</p>
          </div>
          <div class="formula-card">
            <div class="formula-name">Power Plant — Ideal Cycles &amp; Efficiency</div>
            <code>η_Otto = 1 − r^(1−γ)  |  η_Brayton = 1 − r_p^((1−γ)/γ)</code>
            <p>BSFC = ṁ_fuel / P_brake; net jet thrust F = ṁ(V_e − V_0)</p>
          </div>
          <div class="formula-card">
            <div class="formula-name">Weight &amp; Balance · Engineering Economy</div>
            <code>CG = Σ(W · arm) / ΣW  |  F = P(1 + i)ⁿ</code>
            <p>PD 1570 Sec. 17 reference: 75% weighted avg, no subject &lt; 50%</p>
          </div>
        </div>
      </div>
    </div>
  `;

  const exprEl = modalRoot.querySelector('#calc-expr');
  const resEl = modalRoot.querySelector('#calc-result');
  const angleBtn = modalRoot.querySelector('#btn-angle-mode');

  const updateDisplay = () => {
    exprEl.textContent = expr || '\u00A0';
    resEl.textContent = result;
    if (angleBtn) angleBtn.textContent = angleMode;
  };

  const handleKey = (key) => {
    if (key === 'ANGLE') {
      angleMode = angleMode === 'DEG' ? 'RAD' : 'DEG';
    } else if (key === 'C') {
      expr = '';
      result = '0';
    } else if (key === 'BS') {
      expr = expr.slice(0, -1);
      if (!expr) result = '0';
    } else if (key === '=') {
      result = evaluateAeExpression(expr, { angleMode });
      if (result !== 'Error') expr = result;
    } else {
      expr += key;
    }
    updateDisplay();
  };

  const onPadClick = (e) => {
    const btn = e.target.closest('[data-key]');
    if (btn) handleKey(btn.dataset.key);
  };

  modalRoot.querySelector('#calc-grid').addEventListener('click', onPadClick);
  modalRoot.querySelector('#calc-sci-grid').addEventListener('click', onPadClick);

  const closeModal = () => {
    modalRoot.classList.remove('open');
    modalRoot.setAttribute('aria-hidden', 'true');
    modalRoot.innerHTML = '';
    window.removeEventListener('keydown', onKeyDown);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeModal();
      return;
    }
    if (/^[0-9+\-*/^().]$/.test(e.key)) {
      e.preventDefault();
      handleKey(e.key);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleKey('=');
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handleKey('BS');
    }
  };

  window.addEventListener('keydown', onKeyDown);
  modalRoot.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', closeModal);
  });
}
