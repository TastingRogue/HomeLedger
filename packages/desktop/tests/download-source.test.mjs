import { test } from 'node:test';
import assert from 'node:assert/strict';
import { downloadSource } from '../scripts/download-source.mjs';

test('source download recovers from transient errors with bounded backoff', async () => {
  const waits = [];
  let calls = 0;
  const bytes = await downloadSource('https://example.test/source', {
    fetchImpl: async () => ++calls < 3 ? new Response('', { status: 503 }) : new Response('source'),
    wait: async ms => { waits.push(ms); },
  });
  assert.equal(bytes.toString(), 'source');
  assert.deepEqual(waits, [1000, 2000]);
});

test('source download rejects permanent errors without retries', async () => {
  let calls = 0;
  await assert.rejects(downloadSource('https://example.test/missing', {
    fetchImpl: async () => { calls++; return new Response('', { status: 404 }); },
    wait: async () => assert.fail('must not wait'),
  }), /404/);
  assert.equal(calls, 1);
});

test('source download stops after five network failures', async () => {
  let calls = 0;
  await assert.rejects(downloadSource('https://example.test/unavailable', {
    fetchImpl: async () => { calls++; throw new Error('network unavailable'); },
    wait: async () => {},
  }), /network unavailable/);
  assert.equal(calls, 5);
});
