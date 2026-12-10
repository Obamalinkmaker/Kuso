import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyInput, BUILTIN_SHORTCUTS } from '../src/shared/url.js';
const T = 'https://duckduckgo.com/?q=%s';
test('quick-search shortcuts', () => {
  assert.equal(classifyInput('yt lofi beats', T).url, 'https://www.youtube.com/results?search_query=lofi%20beats');
  assert.equal(classifyInput('YT Cats & dogs', T).url, 'https://www.youtube.com/results?search_query=Cats%20%26%20dogs', 'keyword is case-insensitive, query is encoded');
  assert.equal(classifyInput('w otters', T).url, 'https://en.wikipedia.org/w/index.php?search=otters');
  assert.equal(classifyInput('yt', T).url, 'https://duckduckgo.com/?q=yt', 'keyword alone is an ordinary search');
  assert.equal(classifyInput('hello yt world', T).url, 'https://duckduckgo.com/?q=hello%20yt%20world', 'only the first word counts');
  assert.equal(classifyInput('example.com', T).type, 'url');
  assert.equal(classifyInput('youtube.com/watch', T).type, 'url');
  assert.equal(classifyInput('gh x', T, {}).url, 'https://duckduckgo.com/?q=gh%20x', 'no shortcuts, no magic');
  assert.equal(classifyInput('zz hi', T, { zz: 'https://example.com/s?q=%s' }).url, 'https://example.com/s?q=hi', 'custom shortcut');
  assert.equal(classifyInput('zz hi', T, { zz: 'javascript:alert(%s)' }).url, 'https://duckduckgo.com/?q=zz%20hi', 'unsafe template ignored');
  assert.equal(classifyInput('toString x', T).type, 'search', 'prototype names are not shortcuts');
  assert.ok(Object.values(BUILTIN_SHORTCUTS).every((t) => t.startsWith('https://') && t.includes('%s')));
});
