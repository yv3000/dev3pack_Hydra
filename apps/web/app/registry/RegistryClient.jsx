'use client';
import {useEffect, useState} from 'react';
import {explorerUrl} from '../../lib/kavach.mjs';

const RULES = [
  ['R1', 'CRITICAL', 'Token account authority changes (SetAuthority)', 'Token account ka control badlega'],
  ['R2', 'CRITICAL/HIGH', 'Untrusted SPL token delegate approval (Approve / ApproveChecked)', 'Anjaan delegate aapke token kharch kar sakta hai'],
  ['R3', 'CRITICAL', 'Wallet program ownership takeover (SystemProgram.assign)', 'Wallet ka control badlega'],
  ['R4', 'HIGH', 'Account closed with rent redirected to another wallet', 'Rent doosre wallet ko milega'],
  ['R5', 'HIGH', 'Outgoing SOL exceeds 30% of balance or daily limit', 'Badi rakam bahar jayegi'],
  ['R6', 'HIGH', 'Three or more token accounts debited in one transaction', 'Kai token accounts se paise jayenge'],
  ['R7', 'MEDIUM', 'Unrecognized program outside Kavach allowlist', 'Anjaan program'],
  ['R8', 'CRITICAL', 'Address matched in Kavach Registry or Phantom blocklist', 'Registry mein report hai'],
  ['R9', 'HIGH', 'Foreign durable nonce authority controls transaction', 'Nonce doosre wallet ke control mein hai'],
  ['R10', 'HIGH', 'Free reward / airdrop lure combined with asset outflow', 'Free reward ke naam par paise jayenge'],
  ['R11', 'HIGH', 'Lookalike address sharing first 6 & last 6 chars (poisoning)', 'Milta-julta nakli address pakda gaya']
];

export default function RegistryClient() {
  const [reports, setReports] = useState([]);
  const [scans, setScans] = useState([]);
  const [storage, setStorage] = useState('');
  const [query, setQuery] = useState('');
  const [address, setAddress] = useState('');
  const [reason, setReason] = useState('Suspected drainer / phishing destination');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function loadAll() {
    try {
      const [repRes, scanRes] = await Promise.all([fetch('/api/report'), fetch('/api/scan')]);
      const repData = await repRes.json();
      const scanData = await scanRes.json();
      setReports(repData.reports || []);
      setStorage(repData.storage || '');
      setScans(scanData.scans || []);
    } catch {
      // ignore transient load failure
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function submitReport(e) {
    e.preventDefault();
    setBusy(true);
    setStatus('');
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({address: address.trim(), reason: reason.trim()})
      });
      const data = await res.json();
      if (!res.ok) setStatus(data.error || 'Report failed');
      else {
        setStatus(`Added ${data.report?.address || address.trim()} (${data.storage}).`);
        setAddress('');
        await loadAll();
      }
    } catch {
      setStatus('Could not reach /api/report.');
    } finally {
      setBusy(false);
    }
  }

  const filtered = reports.filter(
    (r) =>
      !query.trim() ||
      r.address?.toLowerCase().includes(query.trim().toLowerCase()) ||
      r.reason?.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <>
      <section>
        <h2>Report Malicious Address</h2>
        <form onSubmit={submitReport}>
          <label>
            Solana Address (program, wallet, or token destination)
            <input required placeholder="Base58 Solana address" value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label>
            Reason
            <input required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button disabled={busy}>{busy ? 'Submitting…' : 'Submit to Threat Registry'}</button>
        </form>
        {status && <p role="status">{status}</p>}
      </section>

      <section>
        <div className="row" style={{justifyContent: 'space-between'}}>
          <h2>Reported Addresses ({filtered.length})</h2>
          <button type="button" className="secondary" onClick={loadAll}>
            Refresh
          </button>
        </div>
        {storage && (
          <p>
            <small>STORAGE BACKEND: {storage.toUpperCase()}</small>
          </p>
        )}
        <label>
          Filter by address or reason
          <input placeholder="Search address…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {filtered.length === 0 ? (
          <p>No reported addresses match yet. Report one above or from /evil.</p>
        ) : (
          filtered.map((r) => (
            <div className="card" key={`${r.id}-${r.address}`} style={{marginTop: 12}}>
              <p className="mono">
                <a href={explorerUrl('address', r.address)} target="_blank" rel="noreferrer">
                  {r.address}
                </a>
              </p>
              <p>{r.reason}</p>
              <small>{r.created_at ? new Date(r.created_at).toLocaleString() : ''}</small>
            </div>
          ))
        )}
      </section>

      <section>
        <h2>Recent Scan Telemetry ({scans.length})</h2>
        {scans.length === 0 ? (
          <p>No scans recorded on this server instance yet. Run a preset on /safe-sign or /evil.</p>
        ) : (
          scans.map((s) => (
            <div className="card" key={s.id} style={{marginTop: 10}}>
              <p>
                <span className={`badge ${s.level === 'NO_MATCH' ? 'ok' : 'crit'}`}>{s.level}</span>
                <b>{s.hitIds?.join(', ') || 'CLEAN'}</b> · <small>Signer {s.signer?.slice(0, 10)}…</small> ·{' '}
                <small>Explainer: {s.source}</small>
              </p>
            </div>
          ))
        )}
      </section>

      <section>
        <h2>Deterministic Rulebook (R1–R11)</h2>
        <div className="grid">
          {RULES.map(([id, sev, en, hi]) => (
            <div className="card" key={id}>
              <p>
                <span className={`badge ${sev.includes('CRITICAL') ? 'crit' : ''}`}>
                  {id} · {sev}
                </span>
              </p>
              <p>{en}</p>
              <p>
                <small>{hi}</small>
              </p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
