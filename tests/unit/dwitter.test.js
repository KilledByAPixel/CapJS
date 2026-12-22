import { test, expect } from 'vitest'
import { compress, uncompress, isCompressed, minify, beautify, countChars, countBytes } from '../../src/code/dwitter.js'
const prog = 'c.width|=0\nfor(i=1e3;i--;)\nx.fillRect(960+900*S(i*2),540+500*C(t*PI/2+i*3),29,29)'

test('compress round-trips (odd length is padded with ;)', () => {
  const c = compress(prog)
  expect(c.startsWith('eval(unescape(escape`')).toBe(true)
  expect(countChars(c)).toBe(84)
  expect(uncompress(c)).toBe(prog + ';')
  expect(uncompress(compress('ab;c'))).toBe('ab;c')
  expect(uncompress(compress('abc'))).toBe('abc;')
})
test('compress escapes characters above 255 as \\uXXXX', () => {
  expect(uncompress(compress('s="█"'))).toBe('s="\\u2588"')
})
test('uncompress keeps text before and after, passes plain code through', () => {
  expect(uncompress('// hi\n' + compress('ab'))).toBe('// hi\nab')
  expect(uncompress(compress('ab') + '\n//x')).toBe('ab\n//x')
  expect(uncompress('x.fillRect(0,0,9,9)')).toBe('x.fillRect(0,0,9,9)')
  expect(isCompressed(compress('ab'))).toBe(true)
  expect(isCompressed('ab')).toBe(false)
})
test('minify is conservative: trims lines, drops blank lines and whole-line // comments', () => {
  expect(minify('  a = 1\n\n  // note\n  s = "a  b" // keep\n')).toBe('a = 1\ns = "a  b" // keep')
})
test('beautify breaks after top-level ; but leaves for heads, calls and strings alone', () => {
  expect(beautify('for(i=9;i--;)x.fillRect(i,0,9,9);c.width|=0')).toBe('for(i=9;i--;)\nx.fillRect(i,0,9,9);\nc.width|=0')
  expect(beautify('a=1;b="x;y";c=`p;${q;r}`;d=2 // e;f')).toBe('a=1;\nb="x;y";\nc=`p;${q;r}`;\nd=2 // e;f')
})
test('beautify puts blocks on indented lines', () => {
  expect(beautify('if(t){a=1;b=2}c=3')).toBe('if(t){\n  a=1;\n  b=2\n}\nc=3')
  expect(beautify('if(a){b()}else{c()}')).toBe('if(a){\n  b()\n}else{\n  c()\n}')
  expect(beautify('f=x=>{return x};g={}')).toBe('f=x=>{\n  return x\n};\ng={}')
  expect(beautify('if(t){if(u){v()}}')).toBe('if(t){\n  if(u){\n    v()\n  }\n}')
})
test('beautify breaks after for/while/with/if heads that have a brace-less body', () => {
  const dweet = 'with(x)for(w=c.width|=i=10;i--;)for(j=99;j--;fillRect((u=300*(i+t%1))-2940+j*6,u/2-j*2,w,150))fillStyle=`hsl(${i&&210} 99% ${99-j}%`'
  expect(beautify(dweet)).toBe('with(x)\nfor(w=c.width|=i=10;i--;)\nfor(j=99;j--;fillRect((u=300*(i+t%1))-2940+j*6,u/2-j*2,w,150))\nfillStyle=`hsl(${i&&210} 99% ${99-j}%`')
  expect(beautify('if(a)b();c()')).toBe('if(a)\nb();\nc()')
  expect(beautify('for(;;){x()}')).toBe('for(;;){\n  x()\n}')
  expect(beautify('o.if(1)+x.while(2)')).toBe('o.if(1)+x.while(2)')
  expect(beautify('while(i--);')).toBe('while(i--);')
})
test('beautify leaves formatted code alone, adds no trailing blank line, uncompresses first', () => {
  expect(beautify('a=1;\nb=2')).toBe('a=1;\nb=2')
  expect(beautify('a=1; b=2;')).toBe('a=1;\nb=2;')
  expect(beautify(compress('a=1;b=2'))).toBe('a=1;\nb=2;')
})
test('counts', () => {
  expect(countChars('a█')).toBe(2)
  expect(countBytes('a█')).toBe(4)
})
test('compress leaves already-compressed code alone', () => {
  const once = compress(prog)
  expect(compress(once)).toBe(once)
  expect(compress('// note\n' + once)).toBe('// note\n' + once)
})

// Dweets pack their text in several ways; each wrapper names its own regex and replacement.
test('uncompress follows the wrapper\'s own regex and replacement, whatever the packing', () => {
  const code = 'for(i=9;i--;)x.fillRect(i*99,t*60,50,50)' // even length
  const pairs = code.match(/../g).map(p => [p.charCodeAt(0), p.charCodeAt(1)])
  const bmp = pairs.map(([a, b]) => String.fromCharCode(a << 8 | b)).join('') // %uAABB -> %AA%BB
  const astral = pairs.map(([a, b]) => String.fromCharCode(0xD800 | a, 0xDC00 | b)).join('') // %uD8AA%uDCBB -> %AA%BB
  const wrappers = [
    'eval(unescape(escape`' + bmp + '`.replace(/u(..)/g,"$1%")))',
    "eval(unescape(escape`" + bmp + "`.replace(/u([^D].)/g,'$1%')))",
    'eval(unescape(escape`' + astral + "`.replace(/uD./g,'')))",
    'eval(unescape(escape`' + astral + '`.replace(/uD./g,``)))',
    'eval(unescape(escape("' + astral + '").replace(/uD./g,"")))', // escape("…") with parentheses
    "eval(unescape(escape`" + astral.slice(0, -1) + '\\u' + astral.charCodeAt(astral.length - 1).toString(16).toUpperCase() + "`.replace(/uD./g,'')))", // a lone surrogate written as \uXXXX
  ]
  for (const w of wrappers) {
    expect(isCompressed(w), w).toBe(true)
    expect(uncompress(w), w).toBe(code)
    expect(compress(w)).toBe(w) // already compressed: left alone
  }
  expect(isCompressed('eval(unescape(escape`ab`.replace(/u(/g,"")))')).toBe(false) // an invalid regex
})
test('uncompress reads a /u\\D*/g dweet, which packs up to three characters into one', () => {
  const dweet = 'eval(unescape(escape`򩡯򬠨򪐽㓤򞱩򛐭򞱸򛡦򪑬򫁒򩑣򭀨򦀫㥠򛁙򛀸򛀸򛁸򛡦򪑬򫁓򭁹򫁥򟑒򚁦⨞򜰬򩠪ㅐ򛀭򩰪򩠪򜠩򚐩򩡯򬠨򦀽򪐥㉀򚠸ⶖ򜀬򦐽򪐯㉀򟀼򜰬򩠽򛐨򩰽򚀨򦐭򞐩򚠨ㄇ򜠭򦐩򚠪򛠵򚠴򛑘򚡘򚐪򚠮򝐩򛱧򛁫򟐶򞱫򛐭򞰩򩠫򟑫⪐򜀯򚀨򦀭򤰨򨐽򭀯򝀫򪰩򚠶򜀩򚠪򜠫򚁙ⵔ򜀫򠰨򨐩⩆򜀩򚠪򜠯򜠩`.replace(/u\\D*/g,\'\')))'
  const out = uncompress(dweet)
  expect(isCompressed(dweet)).toBe(true)
  expect(out.startsWith('for(i=')).toBe(true)
  expect(() => new Function('t', out)).not.toThrow()

  // Compress makes the same dweet from the code as typed: 203 characters, too long for the
  // standard packing (194), fit by packing 3 into 1 where a character is followed by two hex digits.
  const typed = out.replace(/(\d)E(\d)/g, '$1e$2')
  expect(typed).toContain('i=4e4')
  expect(typed).toHaveLength(203)
  expect(compress(typed)).toBe(dweet)
  expect(countChars(dweet)).toBe(140)
})
test('compress keeps the standard packing when it fits a dweet; longer code gets the smaller of the two', () => {
  const standard = c => c.endsWith("`.replace(/u../g,'')))")
  const long = n => 'x.fillRect(960,540,t*100,s="1e3");'.repeat(9).slice(0, n)
  // 194 characters fit as they are: number literals stay as typed
  expect(standard(compress(long(194)))).toBe(true)
  expect(countChars(compress(long(194)))).toBe(140)
  expect(uncompress(compress(prog + ';a=.1e3'))).toBe(prog + ';a=.1e3')
  // longer: the denser packing, when it gets under 140
  const dense = compress(long(210))
  expect(standard(dense)).toBe(false)
  expect(countChars(dense)).toBeLessThanOrEqual(140)
  expect(uncompress(dense)).toBe(long(210))
  // number literals are upper-cased for it (the same values); strings are not
  const numbers = compress('a=1e3+2.5e-3+0xff+.5e9;s="1e3 0xff";' + long(164))
  expect(uncompress(numbers)).toBe('a=1E3+2.5E-3+0xFF+.5E9;s="1e3 0xff";' + long(164))
  // too long for either: still the smaller one, to show how far there is to go
  expect(standard(compress(long(300)))).toBe(false)
  expect(countChars(compress(long(300)))).toBeLessThan(300 / 2 + 43)
  expect(countChars(compress(long(300)))).toBeGreaterThan(140)
  // too long, and the denser packing is no smaller: standard, as typed
  const wordy = 'x.fillStyle=R(r,g,b);'.repeat(10) + 'a=.1e3'
  expect(standard(compress(wordy))).toBe(true)
  expect(uncompress(compress(wordy))).toBe(wordy)
  // holding a character the denser packing can't take (160 to 255): standard, as typed
  const accented = 'a=1e3;s="é";' + long(190)
  expect(standard(compress(accented))).toBe(true)
  expect(uncompress(compress(accented))).toBe(accented)
})
