'use client';
import {useState} from 'react';

export default function Simulator() {
  const [tx, setTx] = useState('');
  const [url, setUrl] = useState('');
  const [result, setResult] = useState(null);
  const [hi, setHi] = useState(false);
  const [busy, setBusy] = useState(false);

  const [reportAddr, setReportAddr] = useState('');
  const [reportReason, setReportReason] = useState('Suspicious drainer or phishing destination');
  const [reportStatus, setReportStatus] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  async function simulate(event) {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({transaction: tx.trim(), url: url.trim() || undefined})
      });
      setResult(await response.json());
    } catch {
      setResult({error: 'Could not reach the scan service'});
    } finally {
      setBusy(false);
    }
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
      else setReportStatus(`Reported ${data.report?.address || reportAddr.trim()} to Kavach registry (triggers R8).`);
    } catch {
      setReportStatus('Could not reach report registry');
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <>
      <section>
        <h2>Scan serialized transaction</h2>
        <form onSubmit={simulate}>
          <label>
            Base64 transaction
            <textarea required maxLength={1644} value={tx} onChange={(e) => setTx(e.target.value)} />
          </label>
          <label>
            Origin URL (optional, checks Phantom blocklist &amp; claim language)
            <input type="url" placeholder="https://example.com/claim" value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          <button disabled={busy}>{busy ? 'Scanning…' : 'Decode and simulate'}</button>
        </form>
        {result && (
          <div aria-live="polite">
            {result.error ? (
              <p>{result.error}</p>
            ) : (
              <>
                <h3>{result.level}</h3>
                <p>Signer {result.signer}</p>
                {result.explanation && (
                  <div className="explain-box">
                    <button type="button" onClick={() => setHi(!hi)}>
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
                <details>
                  <summary>Simulation and decoded instructions</summary>
                  <pre>{JSON.stringify(result, null, 2)}</pre>
                </details>
              </>
            )}
          </div>
        )}
      </section>

      <section>
        <h2>Report suspicious address</h2>
        <p>Add a malicious program or recipient to the Supabase registry so future scans trigger R8.</p>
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
            <input
              required
              maxLength={300}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
            />
          </label>
          <button disabled={reportBusy}>{reportBusy ? 'Reporting…' : 'Report address'}</button>
        </form>
        {reportStatus && <p role="status">{reportStatus}</p>}
      </section>
    </>
  );
}
