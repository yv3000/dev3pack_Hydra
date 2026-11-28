'use client';
import {useState} from 'react';
import {Keypair, PublicKey, SystemProgram, Transaction} from '@solana/web3.js';
import {AuthorityType, createApproveInstruction, createSetAuthorityInstruction} from '@solana/spl-token';
import {DEFAULT_GUARDIAN, DEFAULT_VICTIM} from '../../lib/kavach.mjs';

const ATTACKER_PROGRAM = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const LOOKALIKE_VICTIM = new PublicKey('8u7RXR5czBZaoZwRKfj8Aoo31M5tAUs4CaeUSwtuN1xy');

function buildPreset(kind) {
  const victim = new PublicKey(DEFAULT_VICTIM);
  const guardian = new PublicKey(DEFAULT_GUARDIAN);
  const tx = new Transaction({
    feePayer: victim,
    recentBlockhash: '11111111111111111111111111111111'
  });

  if (kind === 'safe') {
    tx.add(SystemProgram.transfer({fromPubkey: victim, toPubkey: guardian, lamports: 1_000_000}));
    return {
      transaction: tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64'),
      freeReward: false,
      knownAddresses: []
    };
  }
  if (kind === 'airdrop') {
    tx.add(
      SystemProgram.assign({accountPubkey: victim, programId: ATTACKER_PROGRAM}),
      SystemProgram.transfer({fromPubkey: victim, toPubkey: ATTACKER_PROGRAM, lamports: 500_000_000})
    );
    return {
      transaction: tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64'),
      freeReward: true,
      knownAddresses: []
    };
  }
  if (kind === 'approve') {
    const tokenAcc = Keypair.generate().publicKey;
    tx.add(
      createApproveInstruction(tokenAcc, guardian, victim, 18446744073709551615n),
      createSetAuthorityInstruction(tokenAcc, victim, AuthorityType.AccountOwner, guardian)
    );
    return {
      transaction: tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64'),
      freeReward: false,
      knownAddresses: []
    };
  }
  if (kind === 'nonce') {
    const nonceAcc = Keypair.generate().publicKey;
    tx.add(
      SystemProgram.nonceAdvance({noncePubkey: nonceAcc, authorizedPubkey: guardian}),
      SystemProgram.transfer({fromPubkey: victim, toPubkey: guardian, lamports: 1000})
    );
    return {
      transaction: tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64'),
      freeReward: false,
      knownAddresses: []
    };
  }
  // lookalike
  tx.add(SystemProgram.transfer({fromPubkey: victim, toPubkey: LOOKALIKE_VICTIM, lamports: 10_000_000}));
  return {
    transaction: tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64'),
    freeReward: false,
    knownAddresses: [DEFAULT_VICTIM]
  };
}

export default function Simulator() {
  const [tx, setTx] = useState('');
  const [url, setUrl] = useState('');
  const [freeReward, setFreeReward] = useState(false);
  const [knownAddresses, setKnownAddresses] = useState([]);
  const [result, setResult] = useState(null);
  const [hi, setHi] = useState(false);
  const [busy, setBusy] = useState(false);

  const [reportAddr, setReportAddr] = useState('');
  const [reportReason, setReportReason] = useState('Suspicious drainer or phishing destination');
  const [reportStatus, setReportStatus] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  async function runScan(payload) {
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(payload)
      });
      setResult(await response.json());
    } catch {
      setResult({error: 'Could not reach the scan service'});
    } finally {
      setBusy(false);
    }
  }

  async function simulate(event) {
    event.preventDefault();
    await runScan({
      transaction: tx.trim(),
      url: url.trim() || undefined,
      freeReward,
      knownAddresses
    });
  }

  async function triggerPreset(kind) {
    const preset = buildPreset(kind);
    setTx(preset.transaction);
    setFreeReward(preset.freeReward);
    setKnownAddresses(preset.knownAddresses);
    await runScan({
      transaction: preset.transaction,
      url: url.trim() || undefined,
      freeReward: preset.freeReward,
      knownAddresses: preset.knownAddresses
    });
  }

  async function submitReport(event) {
    event.preventDefault();
    setReportBusy(true);
    setReportStatus('');
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({address: reportAddr.trim(), reason: reportReason.trim()})
      });
      const data = await res.json();
      if (!res.ok) setReportStatus(data.error || 'Report failed');
      else setReportStatus(`Reported ${data.report?.address || reportAddr.trim()} (${data.storage}) — triggers R8.`);
    } catch {
      setReportStatus('Could not reach report registry');
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <>
      <section>
        <h2>Live Solana Transaction Scanner (Devnet)</h2>
        <p>Load a one-click realistic transaction preset or paste any base64 Solana transaction to decode, simulate, and evaluate R1–R11.</p>
        <div className="row">
          <button type="button" className="secondary" disabled={busy} onClick={() => triggerPreset('safe')}>
            Preset: Safe 0.001 SOL Payment
          </button>
          <button type="button" className="danger" disabled={busy} onClick={() => triggerPreset('airdrop')}>
            Preset: Fake Airdrop Drain (R3/R5/R7/R10)
          </button>
          <button type="button" className="danger" disabled={busy} onClick={() => triggerPreset('approve')}>
            Preset: Token Approve + Hijack (R1/R2)
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => triggerPreset('nonce')}>
            Preset: Foreign Nonce Trap (R9)
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => triggerPreset('lookalike')}>
            Preset: Address Poisoning (R11)
          </button>
        </div>

        <form onSubmit={simulate}>
          <label>
            Base64 transaction
            <textarea required maxLength={1644} value={tx} onChange={(e) => setTx(e.target.value)} />
          </label>
          <label>
            Origin URL (optional, checks Phantom blocklist &amp; Firecrawl claim copy)
            <input type="url" placeholder="https://example.com/claim" value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          <button disabled={busy}>{busy ? 'Scanning…' : 'Decode, Simulate & Explain'}</button>
        </form>

        {result && (
          <div aria-live="polite" style={{marginTop: 16}}>
            {result.error ? (
              <p>{result.error}</p>
            ) : (
              <>
                <p>
                  <span className={`badge ${result.level === 'NO_MATCH' ? 'ok' : 'crit'}`}>{result.level}</span>
                  <span className="mono">Signer: {result.signer}</span>
                </p>
                {result.explanation && (
                  <div className="explain-box">
                    <button type="button" className="secondary" onClick={() => setHi(!hi)}>
                      {hi ? 'Switch explanation to English' : 'Hindi mein samjhein'}
                    </button>
                    <p>
                      <strong>{hi ? 'Hindi:' : 'English:'}</strong> {hi ? result.explanation.hi : result.explanation.en}{' '}
                      <small>({result.explanation.source})</small>
                    </p>
                  </div>
                )}
                {result.hits?.map((h) => (
                  <p key={h.id}>
                    <b>
                      {h.id} · {h.severity}
                    </b>{' '}
                    {hi ? h.message_hi : h.message_en}
                  </p>
                ))}
                {result.lookalikeMatches?.length > 0 && (
                  <p className="mono">
                    Lookalike match: {result.lookalikeMatches[0].address} mimics {result.lookalikeMatches[0].mimics}
                  </p>
                )}
                <details>
                  <summary>Simulation &amp; decoded payload</summary>
                  <pre>{JSON.stringify(result, null, 2)}</pre>
                </details>
              </>
            )}
          </div>
        )}
      </section>

      <section>
        <h2>Report suspicious address</h2>
        <p>Add a malicious program or recipient to the registry so future scans trigger R8.</p>
        <form onSubmit={submitReport}>
          <label>
            Solana address
            <input
              required
              placeholder="Address to flag"
              value={reportAddr}
              onChange={(e) => setReportAddr(e.target.value)}
            />
          </label>
          <label>
            Reason
            <input required maxLength={300} value={reportReason} onChange={(e) => setReportReason(e.target.value)} />
          </label>
          <button disabled={reportBusy}>{reportBusy ? 'Reporting…' : 'Report address'}</button>
        </form>
        {reportStatus && <p role="status">{reportStatus}</p>}
      </section>
    </>
  );
}
