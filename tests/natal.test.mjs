import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf-8');
const html = read('natal.html');

test('natal page stays out of search engines and the sitemap', () => {
  assert.match(html, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.doesNotMatch(read('public/sitemap.xml'), /\/natal/);
});

test('natal page has no inline script (production CSP blocks them)', () => {
  for (const [, attrs, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    assert.match(attrs, /src="/);
    assert.equal(body.trim(), '');
  }
});

test('natal link preview image exists and is light enough for WhatsApp', () => {
  const [, file] = html.match(/og:image" content="https:\/\/www\.wgf-technologies\.site\/([^"]+)"/);
  assert.ok(statSync(new URL(`../public/${file}`, import.meta.url)).size < 300_000);
});

test('natal symbol data has one light per node of the logo', () => {
  const { shapes, lights } = JSON.parse(read('src/natal/symbol.json'));
  assert.equal(lights.length, 23);
  assert.equal(shapes.length, 1);
});
