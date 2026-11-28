'use client';
import {useState} from 'react';
import {evaluate} from '@kavach/engine/rules';
import {runDummy} from './dummy.mjs';
import Simulator from './Simulator';

const base = {balance: '1000', outflow: '0', dailyLimit: '300'};

export default function SafeSign() {
  const [scenario, setScenario] = useState('airdrop');
  const [hi, setHi] = useState(false);
  const e =
    scenario === 'airdrop'
      ? {...base, approval: {amount: '18446744073709551615', balance: '1000'}, freeReward: true, outflow: '1000'}
      : {...base, outflow: '10'};
  const [receipt, setReceipt] = useState(null);
  const result = evaluate(e);

  return (
    <>
      <small>SAFE SIGN · INTERACTIVE INSPECTOR</small>
      <h1>Inspect permissions before signing</h1>
      <section>
        <h2>Bilingual Rule Fixture Trial</h2>
        <div className="row">
          <label style={{margin: 0}}>
            Scenario{' '}
            <select
              value={scenario}
              onChange={(ev) => {
                setScenario(ev.target.value);
                setReceipt(null);
              }}
            >
              <option value="airdrop">Claim 500 HYD (Drainer)</option>
              <option value="payment">Small payment (Safe)</option>
            </select>
          </label>
          <button type="button" className="secondary" onClick={() => setHi(!hi)}>
            {hi ? 'Switch to English' : 'Hindi mein dekhein'}
          </button>
          <button type="button" onClick={() => setReceipt(runDummy(e))}>
            Run local trial
          </button>
        </div>
        <div aria-live="polite" style={{marginTop: 12}}>
          <span className={`badge ${result.level === 'NO_MATCH' ? 'ok' : 'crit'}`}>{result.level}</span>
          <strong>{result.level === 'CRITICAL' ? 'Block transaction' : 'No rule matched'}</strong>
          <p>
            Outgoing mock USDC: <b>{e.outflow}</b> (Starting balance: 1,000)
          </p>
          {result.hits.map((h) => (
            <p key={h.id}>
              <b>{h.id}</b> {hi ? h.message_hi : h.message_en}
            </p>
          ))}
          {receipt && (
            <p role="status">
              {receipt.status} · Final balance: {receipt.balance} mock USDC
            </p>
          )}
        </div>
      </section>
      <Simulator />
    </>
  );
}
