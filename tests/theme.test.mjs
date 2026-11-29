import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { THEMES, getTheme, setTheme, cycleTheme, initTheme } from '../app/js/ui/theme.js';

function withDom(run) {
  const dom = new JSDOM('<!doctype html><html><body><button id="theme-toggle"></button></body></html>', {
    url: 'https://opengotha.test/',
  });
  const previous = { document: globalThis.document, window: globalThis.window };
  globalThis.document = dom.window.document;
  globalThis.window = dom.window;
  try {
    return run(dom);
  } finally {
    globalThis.document = previous.document;
    globalThis.window = previous.window;
  }
}

test('themes cycle through dark, medium and light', () => {
  withDom((dom) => {
    setTheme('dark');
    assert.equal(dom.window.document.documentElement.dataset.theme, 'dark');

    cycleTheme();
    assert.equal(getTheme(), 'medium');
    assert.equal(dom.window.document.documentElement.dataset.theme, 'medium');
    assert.equal(dom.window.document.querySelector('#theme-toggle').textContent, '◐');

    cycleTheme();
    assert.equal(getTheme(), 'light');
    assert.equal(dom.window.localStorage.getItem('og.theme'), 'light');

    cycleTheme();
    assert.equal(getTheme(), THEMES[0]);
  });
});

test('initTheme restores a stored theme and rejects unknown values', () => {
  withDom((dom) => {
    dom.window.localStorage.setItem('og.theme', 'light');
    initTheme();
    assert.equal(getTheme(), 'light');
    assert.equal(dom.window.document.documentElement.dataset.theme, 'light');

    dom.window.localStorage.setItem('og.theme', 'neon');
    initTheme();
    assert.equal(getTheme(), 'dark');
  });
});
