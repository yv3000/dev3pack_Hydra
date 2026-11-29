'use client';
import {useState} from 'react';
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  Transaction,
  TransactionInstruction
} from '@solana/web3.js';

const PROGRAM_ID = new PublicKey(
  (process.env.NEXT_PUBLIC_HYDRA_PROGRAM_ID || process.env.NEXT_PUBLIC_KAVACH_PROGRAM_ID || 'FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm').trim()
);
const RPC_URL = (process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com').trim();
const rpc = new Connection(RPC_URL, 'confirmed');

const DEFAULT_VICTIM = '8u7RXR5czBZaoZwRKfj82oo31M5tAUs4CaeUSwtuN1xy';
const DEFAULT_GUARDIAN = 'FZBfVQeKfZJmPDTxYJasf8qXs7LMqJfpdxeTvbpkfrp2';
const DEMO_ATTACKER_PROGRAM = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const EXPLORER = (kind, id) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;

const meta = (pubkey, isSigner = false, isWritable = false) => ({pubkey, isSigner, isWritable});

function u64(n) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(n), true);
  return bytes;
}

async function ix(name, keys, ...args) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('global:' + name));
  const data = Uint8Array.from([...new Uint8Array(hash).slice(0, 8), ...args.flatMap((bytes) => Array.from(bytes))]);
  return new TransactionInstruction({programId: PROGRAM_ID, keys, data});
}

function derivePdas(owner) {
  const [shield] = PublicKey.findProgramAddressSync([new TextEncoder().encode('shield'), owner.toBytes()], PROGRAM_ID);
  const [vault] = PublicKey.findProgramAddressSync([new TextEncoder().encode('vault'), owner.toBytes()], PROGRAM_ID);
  return {shield, vault};
}

export default function GuardTrial() {
  const [walletAddr, setWalletAddr] = useState('');
  const [demoMode, setDemoMode] = useState(false);
  const [guardian, setGuardian] = useState(DEFAULT_GUARDIAN);
  const [walletStatus, setWalletStatus] = useState('');

  // (a) Pre-sign rule block state
  const [scanBusy, setScanBusy] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [hi, setHi] = useState(false);
  const [reportMsg, setReportMsg] = useState('');

  // (b) On-chain guard rollback state
  const [guardBusy, setGuardBusy] = useState(false);
  const [guardStatus, setGuardStatus] = useState('');
  const [shieldStatus, setShieldStatus] = useState('');
  const [guardSig, setGuardSig] = useState('');

  // (c) PANIC sweep state
  const [panicBusy, setPanicBusy] = useState(false);
  const [panicStatus, setPanicStatus] = useState('');
  const [panicSig, setPanicSig] = useState('');
  const [vaultBalance, setVaultBalance] = useState(null);

  const activeOwner = new PublicKey(walletAddr || DEFAULT_VICTIM);
  const {shield, vault} = derivePdas(activeOwner);

  async function connectWallet() {
    setWalletStatus('Connecting wallet on devnet…');
    try {
      const wallet = window.phantom?.solana ?? window.solflare;
      if (!wallet) throw Error('Open Phantom or Solflare and switch network to Devnet.');
      await wallet.connect();
      const addr = new PublicKey(wallet.publicKey).toBase58();
      setWalletAddr(addr);
      const {vault: vPda} = derivePdas(new PublicKey(addr));
      const vLamports = await rpc.getBalance(vPda).catch(() => 0);
      setVaultBalance(vLamports);
      setWalletStatus(`Connected ${addr}`);
      return {wallet, owner: new PublicKey(addr)};
    } catch (e) {
      setWalletStatus(e.message);
      throw e;
    }
  }

  // (a) Build malicious unsigned tx -> /api/scan -> blocked BEFORE signing
  async function runPreSignScan() {
    setScanBusy(true);
    setScanResult(null);
    setReportMsg('');
    try {
      const payer = activeOwner;
      const tx = new Transaction({
        feePayer: payer,
        recentBlockhash: '11111111111111111111111111111111'
      }).add(
        SystemProgram.assign({accountPubkey: payer, programId: DEMO_ATTACKER_PROGRAM}),
        SystemProgram.transfer({fromPubkey: payer, toPubkey: DEMO_ATTACKER_PROGRAM, lamports: 500_000_000})
      );
      const base64 = tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64');
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({transaction: base64, freeReward: true})
      });
      setScanResult(await res.json());
    } catch {
      setScanResult({error: 'Could not scan malicious claim transaction.'});
    } finally {
      setScanBusy(false);
    }
  }

  async function reportAttacker() {
    setReportMsg('Reporting attacker address…');
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          address: DEMO_ATTACKER_PROGRAM.toBase58(),
          reason: 'Malicious Claim 500 HYD wallet assign + drain demo'
        })
      });
      const data = await res.json();
      if (!res.ok) setReportMsg(data.error || 'Report failed');
      else setReportMsg(`Reported ${DEMO_ATTACKER_PROGRAM.toBase58()} (${data.storage}). Click Scan again to verify R8.`);
    } catch {
      setReportMsg('Could not reach /api/report.');
    }
  }

  // (b) Create shield + Guarded transfer rollback
  async function createShield() {
    if (demoMode) {
      setShieldStatus('[TESTING ONLY · SIMULATED] Demo Shield active for ' + DEFAULT_VICTIM.slice(0, 10) + '…');
      return;
    }
    setGuardBusy(true);
    setShieldStatus('Checking Shield PDA on devnet…');
    try {
      const {wallet, owner} = await connectWallet();
      const {shield: shieldPda} = derivePdas(owner);
      const existing = await rpc.getAccountInfo(shieldPda);
      if (existing) {
        setShieldStatus('Shield PDA already exists on devnet. Ready for guarded transfer or PANIC sweep.');
        return;
      }
      const guardianKey = new PublicKey(guardian.trim());
      if (guardianKey.equals(owner)) throw Error('Guardian must be a separate wallet.');

      const tx = new Transaction().add(
        await ix(
          'init_shield',
          [meta(owner, true, true), meta(shieldPda, false, true), meta(SystemProgram.programId)],
          guardianKey.toBytes(),
          u64(1000),
          u64(60)
        )
      );
      const latest = await rpc.getLatestBlockhash();
      tx.feePayer = owner;
      tx.recentBlockhash = latest.blockhash;
      const signed = await wallet.signTransaction(tx);
      const signature = await rpc.sendRawTransaction(signed.serialize());
      await rpc.confirmTransaction({...latest, signature}, 'confirmed');
      setShieldStatus(`Shield created on devnet (${signature.slice(0, 12)}…).`);
    } catch (error) {
      setShieldStatus(error.message);
    } finally {
      setGuardBusy(false);
    }
  }

  async function runGuardedRollback() {
    if (demoMode) {
      setGuardSig('');
      setGuardStatus(
        '[TESTING ONLY · SIMULATED] Plain 1-lamport simulation PASSED, then guard_end tripped HydraGuardTripped and rolled back atomically.'
      );
      return;
    }
    setGuardBusy(true);
    setGuardSig('');
    setGuardStatus('Running pre-flight simulation of 1-lamport transfer…');
    try {
      const {wallet, owner} = await connectWallet();
      const {shield: shieldPda} = derivePdas(owner);
      if (!(await rpc.getAccountInfo(shieldPda))) throw Error('Create your shield first.');

      const keys = [meta(owner, true, true), meta(shieldPda, false, true), meta(SYSVAR_INSTRUCTIONS_PUBKEY)];
      const transfer = SystemProgram.transfer({fromPubkey: owner, toPubkey: shieldPda, lamports: 1});
      const preview = await rpc.simulateTransaction(new Transaction({feePayer: owner}).add(transfer));
      if (preview.value.err) throw Error('Plain transfer simulation failed.');

      setGuardStatus('Plain simulation PASSED (0 errors). Wrapping with guard_begin(0) + guard_end and signing…');
      const tx = new Transaction().add(
        await ix('guard_begin', keys, u64(0), new Uint8Array(4)),
        transfer,
        await ix('guard_end', keys)
      );
      const latest = await rpc.getLatestBlockhash();
      tx.feePayer = owner;
      tx.recentBlockhash = latest.blockhash;
      const signed = await wallet.signTransaction(tx);
      const signature = await rpc.sendRawTransaction(signed.serialize(), {skipPreflight: true});
      setGuardSig(signature);
      const receipt = await rpc.confirmTransaction({...latest, signature}, 'confirmed');
      if (!receipt.value.err) {
        setGuardStatus('Unexpected: guard allowed the transfer.');
      } else {
        const details = await rpc.getTransaction(signature, {commitment: 'confirmed', maxSupportedTransactionVersion: 0});
        const tripped = details?.meta?.logMessages?.some(
          (s) => s.includes('HydraGuardTripped') || s.includes('KavachGuardTripped')
        );
        setGuardStatus(
          tripped
            ? 'ROLLED BACK ON-CHAIN (HydraGuardTripped): Plain simulation passed, but guard_end reverted the 1-lamport transfer atomically.'
            : 'Transaction failed on devnet. Inspect the Explorer receipt.'
        );
      }
    } catch (error) {
      setGuardStatus(error.message);
    } finally {
      setGuardBusy(false);
    }
  }

  // (c) PANIC emergency sweep to Safe Vault PDA
  async function runPanicSweep() {
    if (demoMode) {
      setPanicSig('');
      setVaultBalance(4.499 * LAMPORTS_PER_SOL);
      setPanicStatus(
        '[TESTING ONLY · SIMULATED] SHIELD FROZEN & 4.4990 SOL SWEPT TO SAFE VAULT PDA (testing simulation).'
      );
      return;
    }
    setPanicBusy(true);
    setPanicSig('');
    setPanicStatus('Preparing PANIC emergency sweep to Safe Vault PDA…');
    try {
      const {wallet, owner} = await connectWallet();
      const {shield: shieldPda, vault: vaultPda} = derivePdas(owner);
      if (!(await rpc.getAccountInfo(shieldPda))) throw Error('Create your shield first.');

      const tx = new Transaction().add(
        await ix('emergency_sweep', [
          meta(owner, true, true),
          meta(shieldPda, false, true),
          meta(vaultPda, false, true),
          meta(SystemProgram.programId)
        ])
      );
      const latest = await rpc.getLatestBlockhash();
      tx.feePayer = owner;
      tx.recentBlockhash = latest.blockhash;
      const signed = await wallet.signTransaction(tx);
      const signature = await rpc.sendRawTransaction(signed.serialize());
      setPanicSig(signature);
      await rpc.confirmTransaction({...latest, signature}, 'confirmed');
      const vLamports = await rpc.getBalance(vaultPda);
      setVaultBalance(vLamports);
      setPanicStatus(
        `SHIELD FROZEN & FUNDS SWEPT TO SAFE VAULT (${(vLamports / LAMPORTS_PER_SOL).toFixed(4)} SOL in vault).`
      );
    } catch (error) {
      setPanicStatus(error.message);
    } finally {
      setPanicBusy(false);
    }
  }

  return (
    <>
      <section>
        <h2>Wallet &amp; Devnet PDAs</h2>
        <div className="row">
          <button type="button" onClick={() => { setDemoMode(false); connectWallet().catch(() => {}); }}>
            {walletAddr ? 'Reconnect Phantom / Solflare' : 'Connect Phantom / Solflare (Devnet)'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setDemoMode(!demoMode);
              setWalletStatus(!demoMode ? 'Demo Testing Wallet enabled (Testing Purpose Only — No Phantom needed).' : '');
            }}
          >
            {demoMode ? 'Exit Demo Testing Mode' : 'Use Fake Testing Wallet (No Phantom)'}
          </button>
          <a className="action secondary" href="/wallet">
            Open Full Testing Wallet
          </a>
        </div>
        {demoMode && (
          <div className="explain-box" style={{borderLeftColor: '#ffb4a2'}}>
            <span className="badge crit">TESTING PURPOSE ONLY</span>
            Simulated Fake Wallet active for on-chain steps (b) and (c). Step (a) still runs live via{' '}
            <code>/api/scan</code>.
          </div>
        )}
        {walletStatus && <p role="status">{walletStatus}</p>}
        <p className="mono">
          Active Wallet ({walletAddr ? 'connected' : 'demo victim'}):{' '}
          <a href={EXPLORER('address', activeOwner.toBase58())} target="_blank" rel="noreferrer">
            {activeOwner.toBase58()}
          </a>
        </p>
        <p className="mono">
          Shield PDA:{' '}
          <a href={EXPLORER('address', shield.toBase58())} target="_blank" rel="noreferrer">
            {shield.toBase58()}
          </a>
        </p>
        <p className="mono">
          Safe Vault PDA:{' '}
          <a href={EXPLORER('address', vault.toBase58())} target="_blank" rel="noreferrer">
            {vault.toBase58()}
          </a>
          {vaultBalance !== null && ` · Balance: ${(vaultBalance / LAMPORTS_PER_SOL).toFixed(4)} SOL`}
        </p>
        <p className="mono">
          Hydra Program:{' '}
          <a href={EXPLORER('address', PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer">
            {PROGRAM_ID.toBase58()}
          </a>
        </p>
      </section>

      <section>
        <span className="badge crit">LAYER 1 · PRE-SIGN</span>
        <h2>(a) Drain blocked before signing by rules</h2>
        <p>
          Builds an unsigned malicious devnet claim transaction (<code>SystemProgram.assign</code> + 0.5 SOL drain +
          free-reward lure) and scans it via <code>/api/scan</code>. Your wallet never sees a sign prompt.
        </p>
        <button type="button" disabled={scanBusy} onClick={runPreSignScan}>
          {scanBusy ? 'Scanning…' : '1. Scan Malicious Claim Transaction'}
        </button>
        {scanResult && (
          <div aria-live="polite">
            {scanResult.error ? (
              <p>{scanResult.error}</p>
            ) : (
              <>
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
                  Report attacker address to registry
                </button>
                {reportMsg && <p role="status">{reportMsg}</p>}
              </>
            )}
          </div>
        )}
      </section>

      <section>
        <span className="badge ok">LAYER 2 · ON-CHAIN GUARD</span>
        <h2>(b) Simulation passes, guard_end rolls back on-chain</h2>
        <p>
          Simulates a 1-lamport transfer (passes devnet simulation), then executes it inside{' '}
          <code>guard_begin(0)</code> + <code>guard_end()</code>. On-chain enforcement trips{' '}
          <code>HydraGuardTripped</code> and reverts the transfer atomically.
        </p>
        <label>
          Guardian wallet address (pre-filled devnet guardian)
          <input value={guardian} onChange={(e) => setGuardian(e.target.value)} />
        </label>
        <button type="button" className="secondary" disabled={guardBusy} onClick={createShield}>
          Create / Check Shield
        </button>
        <button type="button" disabled={guardBusy} onClick={runGuardedRollback}>
          {guardBusy ? 'Executing…' : '2. Run Guarded Transfer (0-lamport limit)'}
        </button>
        {shieldStatus && <p role="status">{shieldStatus}</p>}
        {guardStatus && <p role="status">{guardStatus}</p>}
        {guardSig && (
          <p>
            <a href={EXPLORER('tx', guardSig)} target="_blank" rel="noreferrer">
              View rolled-back transaction on Devnet Explorer →
            </a>
          </p>
        )}
      </section>

      <section>
        <span className="badge crit">LAYER 3 · PANIC VAULT</span>
        <h2>(c) PANIC sweep to pre-registered Safe Vault</h2>
        <p>
          If compromise is suspected, one tap executes <code>emergency_sweep</code>: moves remaining SOL (minus rent
          reserve) into your PDA Safe Vault and freezes the shield until the guardian approves recovery.
        </p>
        <button type="button" className="danger" disabled={panicBusy} onClick={runPanicSweep}>
          {panicBusy ? 'Sweeping…' : '3. PANIC: Emergency Sweep to Safe Vault'}
        </button>
        {panicStatus && <p role="status">{panicStatus}</p>}
        {panicSig && (
          <p>
            <a href={EXPLORER('tx', panicSig)} target="_blank" rel="noreferrer">
              View PANIC sweep tx on Devnet Explorer →
            </a>{' '}
            ·{' '}
            <a href={EXPLORER('address', vault.toBase58())} target="_blank" rel="noreferrer">
              View Safe Vault PDA →
            </a>
          </p>
        )}
      </section>
    </>
  );
}
