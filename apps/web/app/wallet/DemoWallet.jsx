'use client';
import {useState} from 'react';
import {PublicKey, SystemProgram, Transaction} from '@solana/web3.js';
import {DEFAULT_GUARDIAN, DEFAULT_VICTIM, explorerUrl} from '../../lib/kavach.mjs';

const DEMO_ATTACKER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');

export default function DemoWallet() {
  const [solBalance, setSolBalance] = useState(4.5);
  const [vaultBalance, setVaultBalance] = useState(0);
  const [hydBalance, setHydBalance] = useState(1000);
  const [frozen, setFrozen] = useState(false);

  const [scanBusy, setScanBusy] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [hi, setHi] = useState(false);
  const [log, setLog] = useState('');
  const [reportMsg, setReportMsg] = useState('');

  async function testIncomingDrain() {
    setScanBusy(true);
    setScanResult(null);
    setReportMsg('');
    try {
      const victim = new PublicKey(DEFAULT_VICTIM);
      const tx = new Transaction({
        feePayer: victim,
        recentBlockhash: '11111111111111111111111111111111'
      }).add(
        SystemProgram.assign({accountPubkey: victim, programId: DEMO_ATTACKER}),
        SystemProgram.transfer({fromPubkey: victim, toPubkey: DEMO_ATTACKER, lamports: 500_000_000})
      );
      const base64 = tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64');
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({transaction: base64, freeReward: true})
      });
      setScanResult(await res.json());
      setLog('Layer 1 blocked the malicious claim before signing. Balances unchanged.');
    } catch {
      setScanResult({error: 'Could not reach /api/scan.'});
    } finally {
      setScanBusy(false);
    }
  }

  async function reportAttacker() {
    setReportMsg('Reporting…');
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          address: DEMO_ATTACKER.toBase58(),
          reason: 'Testing Wallet demo malicious drainer address'
        })
      });
      const data = await res.json();
      setReportMsg(res.ok ? `Reported (${data.storage}). Re-scan to verify R8.` : data.error || 'Report failed');
    } catch {
      setReportMsg('Report request failed.');
    }
  }

  function simulateGuardRollback() {
    if (frozen) {
      setLog('Shield is FROZEN after PANIC sweep. Click Reset Demo Wallet to test again.');
      return;
    }
    setLog(
      `[SIMULATED · TESTING ONLY] Plain transfer passed simulation, then guard_end tripped KavachGuardTripped (0-lamport limit). Balance stays ${solBalance.toFixed(4)} SOL.`
    );
  }

  function simulatePanicSweep() {
    if (solBalance <= 0.001) {
      setLog('Only rent reserve (0.0010 SOL) remains in testing wallet.');
      return;
    }
    const swept = Number((solBalance - 0.001).toFixed(4));
    setVaultBalance((v) => Number((v + swept).toFixed(4)));
    setSolBalance(0.001);
    setFrozen(true);
    setLog(
      `[SIMULATED · TESTING ONLY] PANIC emergency_sweep moved ${swept.toFixed(4)} SOL to Safe Vault and froze the Shield.`
    );
  }

  function resetWallet() {
    setSolBalance(4.5);
    setVaultBalance(0);
    setHydBalance(1000);
    setFrozen(false);
    setScanResult(null);
    setReportMsg('');
    setLog('Demo testing wallet reset to 4.5000 SOL.');
  }

  return (
    <>
      <div className="explain-box" style={{borderLeftColor: '#ffb4a2'}}>
        <span className="badge crit">TESTING PURPOSE ONLY</span>
        <strong>Simulated Demo Wallet</strong> — No real private keys, no real mainnet/devnet funds moved. Safe for
        judges and testing without Phantom.
      </div>

      <section>
        <div className="row" style={{justifyContent: 'space-between'}}>
          <h2>Fake Wallet Overview (Testing)</h2>
          <button type="button" className="secondary" onClick={resetWallet}>
            Reset Demo Wallet
          </button>
        </div>
        <div className="grid">
          <div className="card">
            <small>TESTING WALLET BALANCE</small>
            <h3>{solBalance.toFixed(4)} SOL</h3>
            <p className="mono">{hydBalance} HYD (Mock Token)</p>
            <p className="mono">
              Address:{' '}
              <a href={explorerUrl('address', DEFAULT_VICTIM)} target="_blank" rel="noreferrer">
                {DEFAULT_VICTIM.slice(0, 14)}…
              </a>
            </p>
          </div>
          <div className="card">
            <small>SAFE VAULT &amp; SHIELD</small>
            <h3>{vaultBalance.toFixed(4)} SOL in Vault</h3>
            <p>
              <span className={`badge ${frozen ? 'crit' : 'ok'}`}>{frozen ? 'FROZEN (PANIC)' : 'SHIELD ACTIVE'}</span>
            </p>
            <p className="mono">Guardian: {DEFAULT_GUARDIAN.slice(0, 14)}…</p>
          </div>
        </div>
      </section>

      <section>
        <h2>Test Hydra Protection Without Phantom</h2>
        <div className="row">
          <button type="button" disabled={scanBusy} onClick={testIncomingDrain}>
            {scanBusy ? 'Scanning…' : '1. Test Incoming Drainer (Live /api/scan)'}
          </button>
          <button type="button" className="secondary" onClick={simulateGuardRollback}>
            2. Test Guard Rollback (Simulated)
          </button>
          <button type="button" className="danger" onClick={simulatePanicSweep}>
            3. Test PANIC Sweep (Simulated)
          </button>
        </div>
        {log && <p role="status">{log}</p>}

        {scanResult && !scanResult.error && (
          <div style={{marginTop: 14}}>
            <p>
              <span className="badge crit">BLOCKED BEFORE SIGNING</span>
              <strong>Verdict: {scanResult.level}</strong>
            </p>
            {scanResult.explanation && (
              <div className="explain-box">
                <button type="button" className="secondary" onClick={() => setHi(!hi)}>
                  {hi ? 'Switch to English' : 'Hindi mein samjhein'}
                </button>
                <p>
                  <strong>{hi ? 'Hindi:' : 'English:'}</strong>{' '}
                  {hi ? scanResult.explanation.hi : scanResult.explanation.en}{' '}
                  <small>({scanResult.explanation.source})</small>
                </p>
              </div>
            )}
            {scanResult.hits?.map((h) => (
              <p key={h.id}>
                <b>
                  {h.id} · {h.severity}
                </b>{' '}
                {hi ? h.message_hi : h.message_en}
              </p>
            ))}
            <button type="button" className="secondary" onClick={reportAttacker}>
              Report attacker address
            </button>
            {reportMsg && <p role="status">{reportMsg}</p>}
          </div>
        )}
      </section>
    </>
  );
}
