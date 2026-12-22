// Dwitter code utilities: 2-in-1 character compression, conservative minify, simple beautify, counting.

import { mask } from './mask.js'

// A compressed dweet: eval(unescape(escape`…`.replace(/u../g,''))). Dweets pack their text
// in several ways, each with its own regex and replacement (/u../g and '', /u(..)/g and
// '$1%', /uD./g, /u\D*/g, …), and some write escape("…") with parentheses.
// Groups: the packed text (1-4, by quoting), the regex and its flags (5, 6), the replacement (7-9).
const WRAPPER = /eval\(unescape\(escape(?:`([^`]*)`|\((?:`([^`]*)`|"([^"]*)"|'([^']*)')\))\.replace\(\/((?:[^\/\\\n]|\\.)+)\/([a-z]*),\s*(?:'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\\n]*)`)\)\)\)/

// The match and the text it unpacks to, found by doing what the wrapper does, minus the eval.
// Null when the code holds no wrapper (or one whose regex is invalid).
function unpack(code) {
  const match = WRAPPER.exec(code)
  if (!match) return null
  // A character the dweet wrote as \uXXXX (a lone surrogate, usually) counts as that character.
  const packed = (match[1] ?? match[2] ?? match[3] ?? match[4])
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  const replacement = match[7] ?? match[8] ?? match[9]
  try {
    return { match, text: unescape(escape(packed).replace(new RegExp(match[5], match[6]), replacement)) }
  } catch {
    return null
  }
}

export const DWEET_LIMIT = 140 // characters Dwitter accepts

// Characters above 255 can't be packed: they are written as \uXXXX escapes.
function packable(code) {
  let text = ''
  for (const ch of code.trim()) {
    text += ch.charCodeAt(0) > 255 ? escape(ch).replace(/%u/g, '\\u') : ch
  }
  return text
}

// The standard packing: two characters of code in each character (a surrogate pair that
// escapes to %uDBaa%uDFbb, from which /u../g leaves %aa%bb). Odd lengths are padded with ";".
function packPairs(text) {
  if (text.length % 2) text += ';'
  const packed = String.fromCharCode(
    ...[...text].map((e, i) => e.charCodeAt(0) | (i % 2 ? 0xDF00 : 0xDB00)))
  return 'eval(unescape(escape`' + packed + "`.replace(/u../g,'')))"
}

// The denser packing, for code too long for the standard one. Its regex, /u\D*/g, removes
// "u" and the non-digits after it, which reads two kinds of character:
//   a pair    %uDAaa%uDCbb -> %aa%bb   two characters of code, as above
//   a triple  %uaaXY       -> %aaXY    a character, then the hex digits X and Y as they are
// So a character followed by two of 0-9 A-F (as in 960 or *1E) takes one character, not 1.5.
// Each escaped character must start with a digit, or \D* would eat it too: that rules out
// code with characters from 160 to 255. Returns null when the code can't be packed this way.
const TRIPLE_TAIL = /^[0-9A-F]{2}$/
// A triple's character is left out when a site might drop or change it: spaces, invisible and
// combining characters, and any that Unicode normalization rewrites.
const FRAGILE = /[\p{Z}\p{Cc}\p{Cf}\p{M}]/u
function tripleAt(text, i) {
  const code = text.charCodeAt(i)
  if (code < 0x20 || code > 0x7E || !TRIPLE_TAIL.test(text.slice(i + 1, i + 3))) return null
  const ch = String.fromCharCode(code << 8 | parseInt(text.slice(i + 1, i + 3), 16))
  return FRAGILE.test(ch) || ch.normalize('NFC') !== ch ? null : ch
}

function packTriples(text) {
  if (/[^\0-\x9f]/.test(text)) return null
  const n = text.length
  // cost[i]: the fewest characters that pack text from i on. A last character left alone is
  // padded with ";", which costs a little more so that an exact fit wins a tie.
  const PAD = 1.001
  const cost = new Array(n + 4).fill(0), step = new Array(n).fill(2)
  for (let i = n - 1; i >= 0; i--) {
    cost[i] = i === n - 1 ? PAD : 1 + cost[i + 2]
    if (tripleAt(text, i) && 1 + cost[i + 3] < cost[i]) {
      cost[i] = 1 + cost[i + 3]
      step[i] = 3
    }
  }
  let packed = ''
  for (let i = 0; i < n; i += step[i]) {
    packed += step[i] === 3 ? tripleAt(text, i)
      : String.fromCharCode(0xDA00 | text.charCodeAt(i), 0xDC00 | (i + 1 < n ? text.charCodeAt(i + 1) : 59))
  }
  return 'eval(unescape(escape`' + packed + "`.replace(/u\\D*/g,'')))"
}

// Number literals in the form that makes the most triples: 1e3 as 1E3, 0xff as 0xFF.
// The values are the same; strings and comments are left alone.
function upperCaseNumbers(code) {
  const m = mask(code)
  const NUMBER = /(?<![\w$])(?:0x[\da-f]+|(?:\d+\.?\d*|\.\d+)e(?=[+-]?\d))/gi
  let out = '', last = 0
  for (const match of m.matchAll(NUMBER)) {
    const text = match[0]
    out += code.slice(last, match.index) + (/^0x/i.test(text) ? text.slice(0, 2) + text.slice(2).toUpperCase() : text.slice(0, -1) + 'E')
    last = match.index + text.length
  }
  return out + code.slice(last)
}

// Already-compressed code is returned unchanged, so pressing Compress twice does nothing.
// Code that fits a dweet with the standard packing gets it, as typed. Longer code gets
// whichever packing is smaller, fit or not, so the count shows how far there is to go:
// the denser one upper-cases number literals.
export function compress(code) {
  if (isCompressed(code)) return code
  const standard = packPairs(packable(code))
  if (countChars(standard) <= DWEET_LIMIT) return standard
  const text = packable(upperCaseNumbers(code))
  const dense = packTriples(text)
  // Checked by unpacking: the text must come back as it went in (but for a final ";").
  const smaller = dense && countChars(dense) < countChars(standard) && [text, text + ';'].includes(uncompress(dense))
  return smaller ? dense : standard
}

export function uncompress(code) {
  const unpacked = unpack(code)
  if (!unpacked) return code
  const { match, text } = unpacked
  return code.slice(0, match.index) + text + code.slice(match.index + match[0].length)
}

export function isCompressed(code) {
  return !!unpack(code)
}

export function minify(code) {
  return code.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).join('\n')
}

// Spread squeezed code onto lines: break after top-level ";", after for/while/with/if heads
// with a brace-less body, and around top-level { } blocks, indenting by block depth.
// Text inside ( ), [ ], strings and comments is never touched.
export function beautify(code) {
  code = uncompress(code)
  const m = mask(code)
  const indent = d => '  '.repeat(Math.max(d, 0))
  const rest = i => m.slice(i + 1).replace(/^[ \t]+/, '')
  let out = '', paren = 0, depth = 0, inHead = false
  const breakLine = i => { // newline + indent, swallowing the spaces that followed
    out = out.replace(/[ \t]+$/, '') + '\n' + indent(depth)
    while (code[i + 1] === ' ' || code[i + 1] === '\t') i++
    return i
  }
  for (let i = 0; i < code.length; i++) {
    const c = m[i]
    if (paren === 0 && c === '}') {
      depth--
      if (/\{[ \t]*$/.test(out)) out = out.replace(/[ \t]+$/, '') // empty block stays {}
      else if (/\n[ \t]*$/.test(out)) out = out.replace(/[ \t]*$/, indent(depth))
      else out = out.replace(/[ \t]+$/, '') + '\n' + indent(depth)
    }
    out += code[i]
    if (c === '(' || c === '[') {
      if (paren === 0 && c === '(') inHead = /(^|[^.\w$])(for|while|with|if)\s*$/.test(m.slice(0, i))
      paren++
    }
    else if (c === ')' || c === ']') {
      paren = Math.max(0, paren - 1)
      if (paren === 0 && inHead) {
        inHead = false
        if (!/^(\n|$|[{;])/.test(rest(i))) i = breakLine(i)
      }
    }
    else if (paren > 0) continue
    else if (c === '{') {
      depth++
      if (!/^(\n|$|\})/.test(rest(i))) i = breakLine(i)
    }
    else if (c === ';') {
      if (!/^(\n|$)/.test(rest(i))) i = breakLine(i)
    }
    else if (c === '}') {
      if (!/^(\n|$|[;,)\]]|else\b|catch\b|finally\b|while\b)/.test(rest(i))) i = breakLine(i)
    }
  }
  return out
}

export function countChars(code) {
  return [...code].length
}

export function countBytes(code) {
  return new TextEncoder().encode(code).length
}
