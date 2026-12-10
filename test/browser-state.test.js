// Corrupt saved browser data (tabs, closed tabs, history, bookmarks, permissions) must never break the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserModel } from '../src/lib/browser.js';

const mk = (init) => { const d = { ...init }; return { get: (k, f) => (k in d ? d[k] : f), set: (k, v) => { d[k] = v; }, remove: (k) => { delete d[k]; } }; };

test('tabs with no usable pages get a blank page', () => {
  for (const stack of [['javascript:alert(1)'], [null, 5, {}], []]) {
    const m = createBrowserModel(mk({ session: { tabs: [{ id: 'a', stack, index: 3 }], active: 'a' } }));
    assert.deepEqual(m.tabs[0].stack, ['']);
    assert.equal(m.tabs[0].index, 0);
  }
});
test('saved groups, tabs and lists of the wrong type are ignored', () => {
  const m = createBrowserModel(mk({ session: { tabs: 'nope', groups: 7 }, 'tabs.closed': 'x', history: 4, bookmarks: {}, 'bookmarks.folders': 'y', 'site.permissions': [], 'browser.sessions': 9 }));
  assert.equal(m.tabs.length, 1);
  assert.deepEqual([m.history(), m.bookmarks(), m.folders(), m.sessions(), m.permissionSites()], [[], [], [], [], []]);
  assert.equal(m.permissions('example.com').forms, true);
});

import { createGameState } from '../src/lib/games.js';
test('game lists and counters of the wrong type do not break favourites, recents or play counts', () => {
  const g = createGameState(mk({ 'games.favorites': 'x', 'games.recent': 5, 'games.plays': 'str', 'games.time': [], 'games.last': 7, 'games.prefs': 'p' }));
  assert.deepEqual(g.favorites(), []);
  assert.equal(g.toggleFavorite('a'), true);
  g.recordPlay('a'); g.addTime('a', 30);
  assert.equal(g.plays().a, 1); assert.equal(g.time().a, 30); assert.equal(g.prefs().layout, 'grid');
});
