'use client';
import {useState} from 'react';

export default function Simulator() {
  const [tx, setTx] = useState('');
  const [url, setUrl] = useState('');
  const [result, setResult] = useState(null);
  const [hi, setHi] = useState(false);
  const [busy, setBusy] = useState(false);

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

  return (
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
  );
}
