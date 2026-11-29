'use client';
import {useEffect, useState} from 'react';
import {PublicKey, SystemProgram, Transaction} from '@solana/web3.js';
import {DEFAULT_VICTIM} from '../../lib/kavach.mjs';

const SUS_DRAINER_PROGRAM = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');

export default function SusSite() {
  const [secondsLeft, setSecondsLeft] = useState(299);
  const [busy, setBusy] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [hi, setHi] = useState(false);
  const [reportMsg, setReportMsg] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 299)), 1000);
    return () => clearInterval(timer);
  }, []);

  async function handleSuspiciousClaim() {
    setBusy(true);
    setScanResult(null);
    setReportMsg('');
    try {
      let payer = new PublicKey(DEFAULT_VICTIM);
      const wallet = typeof window !== 'undefined' ? window.phantom?.solana ?? window.solflare : null;
      if (wallet?.publicKey) {
        payer = new PublicKey(wallet.publicKey);
      }
      const tx = new Transaction({
        feePayer: payer,
        recentBlockhash: '11111111111111111111111111111111'
      }).add(
        SystemProgram.assign({accountPubkey: payer, programId: SUS_DRAINER_PROGRAM}),
        SystemProgram.transfer({fromPubkey: payer, toPubkey: SUS_DRAINER_PROGRAM, lamports: 500_000_000})
      );
      const base64 = tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64');
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          transaction: base64,
          url: window.location.href,
          freeReward: true
        })
      });
      setScanResult(await res.json());
    } catch {
      setScanResult({error: 'Hydra scan failed while intercepting claim.'});
    } finally {
      setBusy(false);
    }
  }

  async function reportSusAddress() {
    setReportMsg('Reporting suspicious destination…');
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          address: SUS_DRAINER_PROGRAM.toBase58(),
          reason: 'Sus demo website (/sus) fake 10,000 HYD airdrop drainer'
        })
      });
      const data = await res.json();
      setReportMsg(
        res.ok
          ? `Reported ${SUS_DRAINER_PROGRAM.toBase58()} (${data.storage}). Click Claim again to see R8 trigger.`
          : data.error || 'Report failed'
      );
    } catch {
      setReportMsg('Could not reach /api/report.');
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <>
      <section style={{borderColor: '#6d2a23', background: 'linear-gradient(180deg, rgba(160,44,32,0.16), transparent 160px), #122421'}}>
        <span className="badge crit">FAKE PHISHING LURE · TESTING ONLY</span>
        <h1>🎁 Claim 10,000 HYD + 5 SOL Bonus</h1>
        <p>
          Urgent allocation expires in{' '}
          <strong className="mono">
            {mm}:{ss}
          </strong>
          . Connect &amp; approve one transaction to verify eligibility!{' '}
          <em>(Simulated suspicious site — Hydra intercepts this before any wallet popup opens.)</em>
        </p>
        <div className="row">
          <button type="button" className="danger" disabled={busy} onClick={handleSuspiciousClaim}>
            {busy ? 'Hydra Intercepting…' : 'Claim Free 10,000 HYD Now'}
          </button>
          <a className="action secondary" href="/wallet">
            Open Testing Wallet
          </a>
          <a className="action secondary" href="/evil">
            Full 3-Layer Demo →
          </a>
        </div>
      </section>

      {scanResult && (
        <section aria-live="polite">
          {scanResult.error ? (
            <p>{scanResult.error}</p>
          ) : (
            <>
              <p>
                <span className="badge crit">HYDRA INTERCEPTED · BLOCKED BEFORE SIGNING</span>
                <strong>Verdict: {scanResult.level}</strong>
              </p>
              <p>
                This suspicious site tried to assign your wallet ownership and drain 0.5 SOL behind a fake airdrop
                claim. Hydra blocked it before your wallet opened.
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
              <button type="button" className="secondary" onClick={reportSusAddress}>
                Report this Sus Site Address
              </button>
              {reportMsg && <p role="status">{reportMsg}</p>}
            </>
          )}
        </section>
      )}
    </>
  );
}
