/**
 * Safe recursive-descent arithmetic parser for the BREAK OS Calculator app.
 * Never uses eval, Function, or dynamic code execution.
 * Supports: +, -, *, /, %, ^, parentheses, unary +/-, decimal numbers.
 */
export function evaluateSafeArithmetic(raw: string): { ok: boolean; value?: number; error?: string } {
  const input = raw.trim();
  if (!input) {
    return { ok: false, error: 'Enter an expression' };
  }
  if (input.length > 64) {
    return { ok: false, error: 'Expression too long (max 64 chars)' };
  }
  if (!/^[0-9+\-*/%^().\s]+$/.test(input)) {
    return { ok: false, error: 'Only numbers and + - * / % ^ ( ) allowed' };
  }

  let pos = 0;
  let steps = 0;
  const maxSteps = 200;

  const tick = () => {
    steps += 1;
    if (steps > maxSteps) throw new Error('Expression too complex');
  };

  const skipWs = () => {
    while (pos < input.length && /\s/.test(input[pos])) pos += 1;
  };

  const parseNumber = (): number => {
    skipWs();
    const start = pos;
    let seenDot = false;
    while (pos < input.length) {
      const ch = input[pos];
      if (ch >= '0' && ch <= '9') {
        pos += 1;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        pos += 1;
      } else {
        break;
      }
    }
    if (start === pos || input.slice(start, pos) === '.') {
      throw new Error('Expected number');
    }
    const num = Number(input.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number');
    return num;
  };

  const parseFactor = (): number => {
    tick();
    skipWs();
    const ch = input[pos];
    if (ch === '+') {
      pos += 1;
      return parseFactor();
    }
    if (ch === '-') {
      pos += 1;
      return -parseFactor();
    }
    if (ch === '(') {
      pos += 1;
      const val = parseExpr();
      skipWs();
      if (input[pos] !== ')') throw new Error('Missing closing )');
      pos += 1;
      return val;
    }
    return parseNumber();
  };

  const parsePower = (): number => {
    let base = parseFactor();
    skipWs();
    if (input[pos] === '^') {
      pos += 1;
      const exp = parsePower();
      if (Math.abs(exp) > 12) throw new Error('Exponent out of range');
      base = Math.pow(base, exp);
      if (!Number.isFinite(base)) throw new Error('Result overflow');
    }
    return base;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      tick();
      skipWs();
      const op = input[pos];
      if (op === '*' || op === '/' || op === '%') {
        pos += 1;
        const right = parsePower();
        if ((op === '/' || op === '%') && right === 0) {
          throw new Error('Division by zero');
        }
        left = op === '*' ? left * right : op === '/' ? left / right : left % right;
        if (!Number.isFinite(left)) throw new Error('Result overflow');
      } else {
        break;
      }
    }
    return left;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      tick();
      skipWs();
      const op = input[pos];
      if (op === '+' || op === '-') {
        pos += 1;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
        if (!Number.isFinite(left)) throw new Error('Result overflow');
      } else {
        break;
      }
    }
    return left;
  };

  try {
    const result = parseExpr();
    skipWs();
    if (pos !== input.length) {
      return { ok: false, error: 'Unexpected token in expression' };
    }
    const clamped = Math.max(-999999, Math.min(999999, Math.round(result * 1000) / 1000));
    return { ok: true, value: clamped };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid expression' };
  }
}
