'use client';
import {useState} from 'react';
import {PublicKey, SystemProgram, Transaction} from '@solana/web3.js';
import {DEFAULT_GUARDIAN, DEFAULT_VICTIM, explorerUrl} from '../../lib/hydra.mjs';

const DEMO_ATTACKER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');

export default function DemoWallet() {
  const [solBalance, setSolBalance] = useState(4.5);
  const [vaultBalance, setVaultBalance] = useState(0);
  const [hydBalance, setHydBalance] = useState(1000);
  const [frozen, setFrozen] = useState(false);

  const [scanBusy, setScanBusy] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [hi, setHi] = useState(false);
  const [guardCard, setGuardCard] = useState(null);
  const [panicCard, setPanicCard] = useState(null);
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
        SystemProgram.transfer({fromPubkey: victim, toPubkey: DEMO_ATTACKER, lamports: 500_000_000}),
        SystemProgram.assign({accountPubkey: victim, programId: DEMO_ATTACKER})
      );
      const base64 = tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64');
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({transaction: base64, freeReward: true})
      });
      setScanResult(await res.json());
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
      setGuardCard({
        badge: 'SHIELD FROZEN',
        tone: 'crit',
        title: 'Shield is currently frozen after PANIC sweep',
        detail: 'Click Reset Demo Wallet to restore 4.5000 SOL and test again.'
      });
      return;
    }
    setGuardCard({
      badge: 'ROLLED BACK · HydraGuardTripped',
      tone: 'ok',
      title: 'On-chain guard caught the transfer and reverted it',
      detail: `Pre-check simulation: PASSED (0 errors) → guard_end (0 SOL limit): REVERTED ATOMICALLY. Wallet balance remains ${solBalance.toFixed(4)} SOL.`
    });
  }

  function simulatePanicSweep() {
    if (solBalance <= 0.001) {
      setPanicCard({
        badge: 'ALREADY SWEPT',
        tone: 'crit',
        title: 'Funds already secured in Safe Vault',
        detail: 'Only 0.0010 SOL rent reserve remains in wallet.'
      });
      return;
    }
    const swept = Number((solBalance - 0.001).toFixed(4));
    const nextVault = Number((vaultBalance + swept).toFixed(4));
    setVaultBalance(nextVault);
    setSolBalance(0.001);
    setFrozen(true);
    setPanicCard({
      badge: 'SHIELD FROZEN · FUNDS SWEPT',
      tone: 'crit',
      title: `${swept.toFixed(4)} SOL moved to Guardian Safe Vault`,
      detail: `Safe Vault Balance: ${nextVault.toFixed(4)} SOL · Rent reserve kept: 0.0010 SOL · Shield status: FROZEN until Guardian approval.`
    });
  }

  function resetWallet() {
    setSolBalance(4.5);
    setVaultBalance(0);
    setHydBalance(1000);
    setFrozen(false);
    setScanResult(null);
    setReportMsg('');
    setGuardCard(null);
    setPanicCard(null);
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
        {guardCard && (
          <div className="explain-box">
            <p>
              <span className={`badge ${guardCard.tone}`}>{guardCard.badge}</span>
              <strong>{guardCard.title}</strong>
            </p>
            <p>{guardCard.detail}</p>
          </div>
        )}
        {panicCard && (
          <div className="explain-box" style={{borderLeftColor: '#ffb4a2'}}>
            <p>
              <span className={`badge ${panicCard.tone}`}>{panicCard.badge}</span>
              <strong>{panicCard.title}</strong>
            </p>
            <p>{panicCard.detail}</p>
          </div>
        )}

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
                  {hi ? scanResult.explanation.hi : scanResult.explanation.en}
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
