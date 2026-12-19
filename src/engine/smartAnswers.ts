/**
 * Safe, zero-eval instant answers:
 * - Recursive-descent math calculator (no eval / Function)
 * - Unit converter (length, mass, temperature, data, time, speed)
 * - Query intent detector (weather, define, math, unit)
 */

export type SmartAnswerCard =
  | {
      kind: 'calculator';
      expression: string;
      result: string;
      numericValue: number;
    }
  | {
      kind: 'unit';
      inputValue: number;
      fromUnit: string;
      toUnit: string;
      outputValue: number;
      formatted: string;
      category: string;
    };

export type QueryIntent =
  | { kind: 'weather'; location: string }
  | { kind: 'define'; word: string }
  | { kind: 'calculator'; card: Extract<SmartAnswerCard, { kind: 'calculator' }> }
  | { kind: 'unit'; card: Extract<SmartAnswerCard, { kind: 'unit' }> }
  | { kind: 'general' };

// ---------- Safe Recursive-Descent Math Evaluator ----------

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

const MATH_FUNCTIONS: Record<string, (x: number) => number> = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  ln: (x) => Math.log(x),
  log: (x) => Math.log10(x),
  exp: (x) => Math.exp(x),
};

export function evaluateMathExpression(raw: string): number | null {
  let expr = raw.trim().toLowerCase();
  if (!expr || expr.length > 100) return null;

  // Strip leading "calc " / "calculate " / "what is " and trailing "=" / "?"
  expr = expr
    .replace(/^(calculate|calc|compute|evaluate|what\s+is|what's)\s+/i, '')
    .replace(/[=?]+$/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\bplus\b/g, '+')
    .replace(/\bminus\b/g, '-')
    .replace(/\btimes\b/g, '*')
    .replace(/\bdivided\s+by\b/g, '/')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .trim();

  // Handle "X% of Y"
  const pctOf = /^(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)$/.exec(expr);
  if (pctOf) {
    const val = (Number(pctOf[1]) * Number(pctOf[2])) / 100;
    return Number.isFinite(val) ? Number(val.toPrecision(12)) : null;
  }

  // Must contain at least one digit and at least one math operator or function
  if (!/\d/.test(expr)) return null;
  if (!/[+\-*/^%()]|\b(sqrt|abs|round|floor|ceil|sin|cos|tan|ln|log|exp|pi)\b/.test(expr)) {
    return null;
  }

  // Reject any unexpected characters (prevents natural language phrases like "2024 olympics")
  if (!/^[0-9a-z+\-*/^%().,\s]+$/.test(expr)) return null;

  // Tokenize
  type Tok =
    | { t: 'num'; v: number }
    | { t: 'id'; v: string }
    | { t: 'op'; v: string };

  const tokens: Tok[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j += 1;
      const numStr = expr.slice(i, j);
      const num = Number(numStr);
      if (!Number.isFinite(num)) return null;
      tokens.push({ t: 'num', v: num });
      i = j;
      continue;
    }
    if (/[a-z]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[a-z]/.test(expr[j])) j += 1;
      const id = expr.slice(i, j);
      if (!(id in MATH_CONSTANTS) && !(id in MATH_FUNCTIONS)) return null;
      tokens.push({ t: 'id', v: id });
      i = j;
      continue;
    }
    if ('+-*/^%()'.includes(ch)) {
      tokens.push({ t: 'op', v: ch });
      i += 1;
      continue;
    }
    return null;
  }

  if (tokens.length === 0) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];

  function parseAddSub(): number | null {
    let left = parseMulDiv();
    if (left === null) return null;
    while (peek()?.t === 'op' && (peek()!.v === '+' || peek()!.v === '-')) {
      const op = eat().v;
      const right = parseMulDiv();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number | null {
    let left = parsePow();
    if (left === null) return null;
    while (peek()?.t === 'op' && (peek()!.v === '*' || peek()!.v === '/' || peek()!.v === '%')) {
      const op = eat().v;
      const right = parsePow();
      if (right === null) return null;
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) return null;
        left /= right;
      } else {
        if (right === 0) return null;
        left %= right;
      }
    }
    return left;
  }

  function parsePow(): number | null {
    const base = parseUnary();
    if (base === null) return null;
    if (peek()?.t === 'op' && peek()!.v === '^') {
      eat();
      const exp = parsePow();
      if (exp === null) return null;
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number | null {
    if (peek()?.t === 'op' && (peek()!.v === '+' || peek()!.v === '-')) {
      const op = eat().v;
      const val = parseUnary();
      if (val === null) return null;
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number | null {
    const tok = peek();
    if (!tok) return null;

    if (tok.t === 'num') {
      eat();
      return tok.v;
    }

    if (tok.t === 'id') {
      eat();
      if (tok.v in MATH_CONSTANTS) {
        return MATH_CONSTANTS[tok.v];
      }
      const fn = MATH_FUNCTIONS[tok.v];
      if (!fn || peek()?.t !== 'op' || peek()!.v !== '(') return null;
      eat();
      const arg = parseAddSub();
      if (arg === null || peek()?.t !== 'op' || peek()!.v !== ')') return null;
      eat();
      const result = fn(arg);
      return Number.isFinite(result) ? result : null;
    }

    if (tok.t === 'op' && tok.v === '(') {
      eat();
      const val = parseAddSub();
      if (val === null || peek()?.t !== 'op' || peek()!.v !== ')') return null;
      eat();
      return val;
    }

    return null;
  }

  const out = parseAddSub();
  if (out === null || pos !== tokens.length || !Number.isFinite(out)) {
    return null;
  }

  // Avoid rejecting plain years/numbers
  if (tokens.length === 1 && tokens[0].t === 'num') return null;
  return Number(out.toPrecision(12));
}

export function formatNumberResult(num: number): string {
  if (Math.abs(num) < 1e-12) return '0';
  if (Number.isInteger(num) && Math.abs(num) < 1e15) {
    return num.toLocaleString('en-US');
  }
  if (Math.abs(num) >= 1e12 || (Math.abs(num) < 1e-5 && num !== 0)) {
    return num.toExponential(6);
  }
  return Number(num.toPrecision(10)).toLocaleString('en-US', { maximumFractionDigits: 8 });
}

// ---------- Unit Converter ----------

interface UnitDef {
  category: string;
  label: string;
  toBase: number;
}

const UNITS: Record<string, UnitDef> = {
  // Length (base: meter)
  m: { category: 'Length', label: 'meters', toBase: 1 },
  meter: { category: 'Length', label: 'meters', toBase: 1 },
  meters: { category: 'Length', label: 'meters', toBase: 1 },
  km: { category: 'Length', label: 'kilometers', toBase: 1000 },
  kilometer: { category: 'Length', label: 'kilometers', toBase: 1000 },
  kilometers: { category: 'Length', label: 'kilometers', toBase: 1000 },
  cm: { category: 'Length', label: 'centimeters', toBase: 0.01 },
  mm: { category: 'Length', label: 'millimeters', toBase: 0.001 },
  mi: { category: 'Length', label: 'miles', toBase: 1609.344 },
  mile: { category: 'Length', label: 'miles', toBase: 1609.344 },
  miles: { category: 'Length', label: 'miles', toBase: 1609.344 },
  ft: { category: 'Length', label: 'feet', toBase: 0.3048 },
  foot: { category: 'Length', label: 'feet', toBase: 0.3048 },
  feet: { category: 'Length', label: 'feet', toBase: 0.3048 },
  in: { category: 'Length', label: 'inches', toBase: 0.0254 },
  inch: { category: 'Length', label: 'inches', toBase: 0.0254 },
  inches: { category: 'Length', label: 'inches', toBase: 0.0254 },
  yd: { category: 'Length', label: 'yards', toBase: 0.9144 },
  yard: { category: 'Length', label: 'yards', toBase: 0.9144 },
  yards: { category: 'Length', label: 'yards', toBase: 0.9144 },

  // Mass (base: kg)
  kg: { category: 'Mass', label: 'kilograms', toBase: 1 },
  kilogram: { category: 'Mass', label: 'kilograms', toBase: 1 },
  kilograms: { category: 'Mass', label: 'kilograms', toBase: 1 },
  g: { category: 'Mass', label: 'grams', toBase: 0.001 },
  gram: { category: 'Mass', label: 'grams', toBase: 0.001 },
  grams: { category: 'Mass', label: 'grams', toBase: 0.001 },
  mg: { category: 'Mass', label: 'milligrams', toBase: 1e-6 },
  lb: { category: 'Mass', label: 'pounds', toBase: 0.45359237 },
  lbs: { category: 'Mass', label: 'pounds', toBase: 0.45359237 },
  pound: { category: 'Mass', label: 'pounds', toBase: 0.45359237 },
  pounds: { category: 'Mass', label: 'pounds', toBase: 0.45359237 },
  oz: { category: 'Mass', label: 'ounces', toBase: 0.028349523125 },
  ounce: { category: 'Mass', label: 'ounces', toBase: 0.028349523125 },
  ounces: { category: 'Mass', label: 'ounces', toBase: 0.028349523125 },

  // Data (base: byte, binary 1024)
  b: { category: 'Data', label: 'bytes', toBase: 1 },
  byte: { category: 'Data', label: 'bytes', toBase: 1 },
  bytes: { category: 'Data', label: 'bytes', toBase: 1 },
  kb: { category: 'Data', label: 'KB', toBase: 1024 },
  mb: { category: 'Data', label: 'MB', toBase: 1024 ** 2 },
  gb: { category: 'Data', label: 'GB', toBase: 1024 ** 3 },
  tb: { category: 'Data', label: 'TB', toBase: 1024 ** 4 },

  // Time (base: second)
  s: { category: 'Time', label: 'seconds', toBase: 1 },
  sec: { category: 'Time', label: 'seconds', toBase: 1 },
  second: { category: 'Time', label: 'seconds', toBase: 1 },
  seconds: { category: 'Time', label: 'seconds', toBase: 1 },
  min: { category: 'Time', label: 'minutes', toBase: 60 },
  minute: { category: 'Time', label: 'minutes', toBase: 60 },
  minutes: { category: 'Time', label: 'minutes', toBase: 60 },
  hr: { category: 'Time', label: 'hours', toBase: 3600 },
  hour: { category: 'Time', label: 'hours', toBase: 3600 },
  hours: { category: 'Time', label: 'hours', toBase: 3600 },
  day: { category: 'Time', label: 'days', toBase: 86400 },
  days: { category: 'Time', label: 'days', toBase: 86400 },

  // Speed (base: m/s)
  mph: { category: 'Speed', label: 'mph', toBase: 0.44704 },
  kph: { category: 'Speed', label: 'km/h', toBase: 1 / 3.6 },
  kmh: { category: 'Speed', label: 'km/h', toBase: 1 / 3.6 },
  knots: { category: 'Speed', label: 'knots', toBase: 0.514444 },
  knot: { category: 'Speed', label: 'knots', toBase: 0.514444 },
};

const TEMP_ALIAS: Record<string, 'c' | 'f' | 'k'> = {
  c: 'c',
  celsius: 'c',
  centigrade: 'c',
  f: 'f',
  fahrenheit: 'f',
  k: 'k',
  kelvin: 'k',
};

export function tryConvertUnit(
  raw: string
): Extract<SmartAnswerCard, { kind: 'unit' }> | null {
  const cleaned = raw.trim().toLowerCase().replace(/^convert\s+/i, '').replace(/\?+$/, '');
  const match = /^(-?\d+(?:\.\d+)?)\s*°?\s*([a-z]+)\s+(?:to|in|into)\s+°?\s*([a-z]+)$/.exec(cleaned);
  if (!match) return null;

  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const fromKey = match[2];
  const toKey = match[3];

  // Temperature special case
  const tFrom = TEMP_ALIAS[fromKey];
  const tTo = TEMP_ALIAS[toKey];
  if (tFrom && tTo) {
    let celsius = value;
    if (tFrom === 'f') celsius = (value - 32) * (5 / 9);
    else if (tFrom === 'k') celsius = value - 273.15;

    let out = celsius;
    if (tTo === 'f') out = celsius * (9 / 5) + 32;
    else if (tTo === 'k') out = celsius + 273.15;

    const labels = { c: '°C', f: '°F', k: 'K' };
    return {
      kind: 'unit',
      inputValue: value,
      fromUnit: labels[tFrom],
      toUnit: labels[tTo],
      outputValue: out,
      formatted: `${formatNumberResult(out)} ${labels[tTo]}`,
      category: 'Temperature',
    };
  }

  const fromDef = UNITS[fromKey];
  const toDef = UNITS[toKey];
  if (!fromDef || !toDef || fromDef.category !== toDef.category) return null;

  const base = value * fromDef.toBase;
  const out = base / toDef.toBase;
  return {
    kind: 'unit',
    inputValue: value,
    fromUnit: fromDef.label,
    toUnit: toDef.label,
    outputValue: out,
    formatted: `${formatNumberResult(out)} ${toDef.label}`,
    category: fromDef.category,
  };
}

// ---------- Intent Classifier ----------

export function detectQueryIntent(rawQuery: string): QueryIntent {
  const q = rawQuery.trim();
  if (!q) return { kind: 'general' };

  // Unit conversion first
  const unitCard = tryConvertUnit(q);
  if (unitCard) {
    return { kind: 'unit', card: unitCard };
  }

  // Math calculator
  const mathVal = evaluateMathExpression(q);
  if (mathVal !== null) {
    return {
      kind: 'calculator',
      card: {
        kind: 'calculator',
        expression: q,
        result: formatNumberResult(mathVal),
        numericValue: mathVal,
      },
    };
  }

  // Weather intent: "weather in tokyo", "tokyo weather", "forecast paris"
  const weatherIn = /^(?:current\s+)?(?:weather|forecast|temperature)\s+(?:in|for|at)\s+([a-zA-Z\s,.-]{2,48})\??$/i.exec(q);
  if (weatherIn) {
    return { kind: 'weather', location: weatherIn[1].trim() };
  }
  const weatherAfter = /^([a-zA-Z\s,.-]{2,40})\s+(?:weather|forecast)\??$/i.exec(q);
  if (weatherAfter && !/^(the|today|local|current|check|best|live)$/i.test(weatherAfter[1].trim())) {
    return { kind: 'weather', location: weatherAfter[1].trim() };
  }

  // Dictionary intent: "define X", "definition of X", "meaning of X"
  const defineMatch = /^(?:define|definition\s+of|meaning\s+of|what\s+does)\s+([a-zA-Z-]{2,32})(?:\s+mean)?\??$/i.exec(q);
  if (defineMatch) {
    return { kind: 'define', word: defineMatch[1].toLowerCase() };
  }

  return { kind: 'general' };
}
