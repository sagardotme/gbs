const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync('src/services/dom_utils.ts', 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText;
const loaded = new Module('dom_utils');
loaded._compile(compiled, 'dom_utils.js');
const {normalize_keywords, highlight} = loaded.exports;

test('empty, missing and whitespace-only input does not trigger highlighting', () => {
  for (const input of [undefined, null, '', '  ', [''], [' ', null]]) {
    const keywords = normalize_keywords(input);
    assert.deepEqual(keywords, []);
    assert.equal(highlight('A story', keywords, false), 'A story');
  }
});

test('preserves real array keywords and accepts comma-separated route strings', () => {
  assert.deepEqual(normalize_keywords(['hello', '', 'world']), ['hello', 'world']);
  assert.deepEqual(normalize_keywords('hello,world'), ['hello', 'world']);
  assert.match(highlight('hello world', normalize_keywords('hello,world'), false), /highlighted/);
});
