import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../api/worker/src/index.js';

const read = path => readFileSync(path, 'utf8');
const request = (path, body) => worker.fetch(new Request('https://local.invalid' + path,
  body === undefined ? {} : { method: 'POST', body }), {});
const rpc = async method => (await request('/mcp', JSON.stringify({
  jsonrpc: '2.0', id: 1, method, params: {}
}))).json();

test('sitemap routes resolve to distinct local pages allowed by current crawl rules', () => {
  const robots = read('robots.txt');
  assert.match(robots, /Sitemap: https:\/\/civ\.fm\/sitemap\.xml/);
  const paths = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(([, loc]) => {
    const url = new URL(loc);
    assert.equal(url.origin, 'https://civ.fm');
    assert.match(read('.' + url.pathname + 'index.html'), /<title>/i);
    for (const [, prefix] of robots.matchAll(/^Disallow:\s*(\S+)/gm))
      assert.ok(!url.pathname.startsWith(prefix), loc);
    return url.pathname;
  });
  assert.ok(paths.includes('/') && paths.includes('/world/'));
  assert.equal(new Set(paths).size, paths.length);
});

test('world data page has a matching canonical and machine-readable WebPage', () => {
  const guide = read('world/index.html');
  assert.ok(guide.includes('rel="canonical" href="https://civ.fm/world/"'));
  const data = JSON.parse(guide.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data['@type'], 'WebPage');
  assert.equal(data.url, 'https://civ.fm/world/');
});

test('REST index and indicator catalogue work offline', async () => {
  assert.equal((await (await request('/')).json()).llms, 'https://civ.fm/llms.txt');
  const indicators = await (await request('/v1/indicators')).json();
  assert.equal(indicators.population.wb_code, 'SP.POP.TOTL');
  assert.equal((await request('/missing')).status, 404);
  assert.equal((await request('/v1/indicators', '{}')).status, 405);
});

test('MCP handshake and published tools agree with llms.txt', async () => {
  assert.equal((await rpc('initialize')).result.serverInfo.name, 'civ-fm');
  const tools = (await rpc('tools/list')).result.tools;
  assert.equal(new Set(tools.map(t => t.name)).size, 13);
  for (const tool of tools) assert.ok(read('llms.txt').includes(tool.name), tool.name);
});

test('MCP errors remain structured', async () => {
  assert.equal((await request('/mcp')).status, 405);
  const malformed = await request('/mcp', '{');
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error.code, -32700);
  assert.equal((await rpc('unknown')).error.code, -32601);
});
