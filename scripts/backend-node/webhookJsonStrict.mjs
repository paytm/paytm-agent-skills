/**
 * Strict JSON helpers for webhook payloads (PVULN-8158).
 * Reject duplicate object keys — JSON.parse() keeps the last value silently.
 */

export class DuplicateJsonKeyError extends Error {
  constructor(key) {
    super(`duplicate JSON object key: ${key}`);
    this.name = "DuplicateJsonKeyError";
  }
}

/** Parse JSON and reject duplicate keys at any object level. */
export function parseJsonRejectDuplicateKeys(text) {
  if (text == null || text === "") {
    throw new SyntaxError("empty JSON");
  }
  const idx = { i: 0 };
  skipWs(text, idx);
  const value = parseValue(text, idx);
  skipWs(text, idx);
  if (idx.i < text.length) {
    throw new SyntaxError("unexpected trailing input");
  }
  return value;
}

function skipWs(text, idx) {
  while (idx.i < text.length && /\s/.test(text[idx.i])) idx.i++;
}

function parseValue(text, idx) {
  skipWs(text, idx);
  const c = text[idx.i];
  if (c === "{") return parseObject(text, idx);
  if (c === "[") return parseArray(text, idx);
  if (c === '"') return parseString(text, idx);
  if (c === "t" && text.startsWith("true", idx.i)) {
    idx.i += 4;
    return true;
  }
  if (c === "f" && text.startsWith("false", idx.i)) {
    idx.i += 5;
    return false;
  }
  if (c === "n" && text.startsWith("null", idx.i)) {
    idx.i += 4;
    return null;
  }
  if (c === "-" || (c >= "0" && c <= "9")) return parseNumber(text, idx);
  throw new SyntaxError(`unexpected token at ${idx.i}`);
}

function parseObject(text, idx) {
  if (text[idx.i] !== "{") throw new SyntaxError("expected object");
  idx.i++;
  skipWs(text, idx);
  const out = {};
  const seen = new Set();
  if (text[idx.i] === "}") {
    idx.i++;
    return out;
  }
  while (true) {
    skipWs(text, idx);
    const key = parseString(text, idx);
    if (seen.has(key)) throw new DuplicateJsonKeyError(key);
    seen.add(key);
    skipWs(text, idx);
    if (text[idx.i] !== ":") throw new SyntaxError("expected :");
    idx.i++;
    out[key] = parseValue(text, idx);
    skipWs(text, idx);
    if (text[idx.i] === ",") {
      idx.i++;
      continue;
    }
    if (text[idx.i] === "}") {
      idx.i++;
      return out;
    }
    throw new SyntaxError("expected , or }");
  }
}

function parseArray(text, idx) {
  if (text[idx.i] !== "[") throw new SyntaxError("expected array");
  idx.i++;
  skipWs(text, idx);
  const out = [];
  if (text[idx.i] === "]") {
    idx.i++;
    return out;
  }
  while (true) {
    out.push(parseValue(text, idx));
    skipWs(text, idx);
    if (text[idx.i] === ",") {
      idx.i++;
      continue;
    }
    if (text[idx.i] === "]") {
      idx.i++;
      return out;
    }
    throw new SyntaxError("expected , or ]");
  }
}

function parseString(text, idx) {
  if (text[idx.i] !== '"') throw new SyntaxError("expected string");
  idx.i++;
  let out = "";
  while (idx.i < text.length) {
    const c = text[idx.i++];
    if (c === '"') return out;
    if (c === "\\") {
      const esc = text[idx.i++];
      if (esc === undefined) throw new SyntaxError("bad escape");
      const map = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
      if (esc in map) out += map[esc];
      else if (esc === "u") {
        const hex = text.slice(idx.i, idx.i + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new SyntaxError("bad unicode escape");
        out += String.fromCharCode(parseInt(hex, 16));
        idx.i += 4;
      } else throw new SyntaxError("bad escape");
      continue;
    }
    out += c;
  }
  throw new SyntaxError("unterminated string");
}

function parseNumber(text, idx) {
  const start = idx.i;
  if (text[idx.i] === "-") idx.i++;
  if (text[idx.i] === "0") idx.i++;
  else if (text[idx.i] >= "1" && text[idx.i] <= "9") {
    while (text[idx.i] >= "0" && text[idx.i] <= "9") idx.i++;
  } else throw new SyntaxError("bad number");
  if (text[idx.i] === ".") {
    idx.i++;
    if (!(text[idx.i] >= "0" && text[idx.i] <= "9")) throw new SyntaxError("bad fraction");
    while (text[idx.i] >= "0" && text[idx.i] <= "9") idx.i++;
  }
  if (text[idx.i] === "e" || text[idx.i] === "E") {
    idx.i++;
    if (text[idx.i] === "+" || text[idx.i] === "-") idx.i++;
    if (!(text[idx.i] >= "0" && text[idx.i] <= "9")) throw new SyntaxError("bad exponent");
    while (text[idx.i] >= "0" && text[idx.i] <= "9") idx.i++;
  }
  return Number(text.slice(start, idx.i));
}