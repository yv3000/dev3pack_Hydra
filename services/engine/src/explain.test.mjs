import test from 'node:test';
import assert from 'node:assert/strict';
import {explainVerdict, fallbackExplanation} from './explain.mjs';

const sampleVerdict = {
  level: 'CRITICAL',
  hits: [{id: 'R3', severity: 'CRITICAL', message_en: 'Wallet program ownership changes', message_hi: 'Wallet ka control badlega'}],
  outflowLamports: '1000000'
};

test('fallbackExplanation formats bilingual message without changing verdict', () => {
  const res = fallbackExplanation(sampleVerdict);
  assert.equal(res.source, 'fallback');
  assert(res.en.includes('CRITICAL'));
  assert(res.en.includes('R3'));
  assert(res.hi.includes('CRITICAL'));
  assert(res.hi.includes('R3'));
});

test('explainVerdict falls back when API key is missing', async () => {
  const res = await explainVerdict(sampleVerdict, {apiKey: ''});
  assert.equal(res.source, 'fallback');
  assert(res.en.length > 10);
  assert(res.hi.length > 10);
});

test('explainVerdict falls back when Gemini HTTP fails or returns invalid JSON', async () => {
  const errRes = await explainVerdict(sampleVerdict, {
    apiKey: 'fake-key',
    fetch: async () => ({ok: false, status: 500})
  });
  assert.equal(errRes.source, 'fallback');

  const badJsonRes = await explainVerdict(sampleVerdict, {
    apiKey: 'fake-key',
    fetch: async () => ({
      ok: true,
      async json() {
        return {candidates: [{content: {parts: [{text: 'not-json'}]}}]};
      }
    })
  });
  assert.equal(badJsonRes.source, 'fallback');
});

test('explainVerdict returns Gemini bilingual explanation when API succeeds', async () => {
  const res = await explainVerdict(sampleVerdict, {
    apiKey: 'fake-key',
    fetch: async () => ({
      ok: true,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      en: 'This transaction tries to take over your wallet ownership. Reject it immediately.',
                      hi: 'Yeh transaction aapke wallet ka control lena chahta hai. Isse turant reject karein.'
                    })
                  }
                ]
              }
            }
          ]
        };
      }
    })
  });
  assert.equal(res.source, 'gemini');
  assert(res.en.includes('ownership'));
  assert(res.hi.includes('control'));
});

