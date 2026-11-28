'use client';
import {useEffect, useState} from 'react';
import {LAMPORTS_PER_SOL, PublicKey, Transaction} from '@solana/web3.js';
import {
  DEFAULT_GUARDIAN,
  DEFAULT_VICTIM,
  PROGRAM_ID,
  decodePending,
  decodeShield,
  explorerUrl,
  getRpcConnection,
  ixCancelWithdraw,
  ixEmergencySweep,
  ixExecuteWithdraw,
  ixGuardianApprove,
  ixInitShield,
  ixRequestWithdraw,
  ixUnfreeze,
  pendingPda,
  shieldPda,
  vaultPda
} from '../../lib/kavach.mjs';

const rpc = getRpcConnection();

export default function VaultDashboard() {
  const [connectedWallet, setConnectedWallet] = useState('');
  const [ownerInput, setOwnerInput] = useState(DEFAULT_VICTIM);
  const [guardianInput, setGuardianInput] = useState(DEFAULT_GUARDIAN);
  const [maxOutSol, setMaxOutSol] = useState('0.1');
  const [timelockSecs, setTimelockSecs] = useState('60');

  const [withdrawId, setWithdrawId] = useState('1');
  const [withdrawSol, setWithdrawSol] = useState('0.01');
  const [withdrawDest, setWithdrawDest] = useState(DEFAULT_GUARDIAN);

  const [shieldData, setShieldData] = useState(null);
  const [pendingData, setPendingData] = useState(null);
  const [vaultLamports, setVaultLamports] = useState(0);
  const [ownerLamports, setOwnerLamports] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [txSig, setTxSig] = useState('');

  let activeOwner = null;
  try {
    activeOwner = new PublicKey(ownerInput.trim());
  } catch {
    activeOwner = null;
  }

  async function refreshOnChain(targetOwner = activeOwner, targetId = withdrawId) {
    if (!targetOwner) return;
    try {
      const sPda = shieldPda(targetOwner);
      const vPda = vaultPda(targetOwner);
      const pPda = pendingPda(targetOwner, Number(targetId || 1));
      const [sInfo, pInfo, vBal, oBal] = await Promise.all([
        rpc.getAccountInfo(sPda),
        rpc.getAccountInfo(pPda),
        rpc.getBalance(vPda),
        rpc.getBalance(targetOwner)
      ]);
      setShieldData(sInfo ? decodeShield(sInfo.data) : null);
      setPendingData(pInfo ? decodePending(pInfo.data) : null);
      setVaultLamports(vBal);
      setOwnerLamports(oBal);
    } catch {
      // Keep current view on transient RPC hiccup
    }
  }

  useEffect(() => {
    refreshOnChain();
  }, [ownerInput, withdrawId]);

  async function connectWallet(setAsOwner = false) {
    const wallet = window.phantom?.solana ?? window.solflare;
    if (!wallet) throw Error('Open Phantom or Solflare and switch to Devnet.');
    await wallet.connect();
    const pubkey = new PublicKey(wallet.publicKey);
    setConnectedWallet(pubkey.toBase58());
    if (setAsOwner) {
      setOwnerInput(pubkey.toBase58());
      await refreshOnChain(pubkey, withdrawId);
    }
    return {wallet, pubkey};
  }

  async function sendIx(label, buildFn, {useConnectedAsFeePayer = true} = {}) {
    setBusy(true);
    setTxSig('');
    setStatus(`${label}: waiting for wallet signature…`);
    try {
      const {wallet, pubkey} = await connectWallet(false);
      const ix = await buildFn(pubkey);
      const tx = new Transaction().add(ix);
      const latest = await rpc.getLatestBlockhash();
      tx.feePayer = useConnectedAsFeePayer ? pubkey : activeOwner;
      tx.recentBlockhash = latest.blockhash;
      const signed = await wallet.signTransaction(tx);
      const sig = await rpc.sendRawTransaction(signed.serialize());
      setTxSig(sig);
      await rpc.confirmTransaction({...latest, signature: sig}, 'confirmed');
      setStatus(`${label}: confirmed on Solana devnet.`);
      await refreshOnChain();
    } catch (e) {
      setStatus(e.message || `${label} failed.`);
    } finally {
      setBusy(false);
    }
  }

  const sPda = activeOwner ? shieldPda(activeOwner) : null;
  const vPda = activeOwner ? vaultPda(activeOwner) : null;
  const pPda = activeOwner ? pendingPda(activeOwner, Number(withdrawId || 1)) : null;
  const isGuardianConnected = Boolean(shieldData && connectedWallet && shieldData.guardian === connectedWallet);
  const isOwnerConnected = Boolean(activeOwner && connectedWallet && activeOwner.toBase58() === connectedWallet);

  return (
    <>
      <section>
        <h2>Wallet &amp; Shield Inspector</h2>
        <div className="row">
          <button type="button" onClick={() => connectWallet(true).catch((e) => setStatus(e.message))}>
            Connect Wallet as Owner
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => connectWallet(false).catch((e) => setStatus(e.message))}
          >
            Connect Wallet (Guardian / Switch)
          </button>
          <button type="button" className="secondary" onClick={() => refreshOnChain()}>
            Refresh Devnet State
          </button>
        </div>
        {connectedWallet && (
          <p className="mono">
            Connected signer: {connectedWallet}{' '}
            {isOwnerConnected && <span className="badge ok">OWNER</span>}
            {isGuardianConnected && <span className="badge ok">GUARDIAN</span>}
          </p>
        )}
        <label>
          Inspected Owner Wallet (Devnet)
          <input value={ownerInput} onChange={(e) => setOwnerInput(e.target.value)} />
        </label>
        {activeOwner && (
          <div className="grid">
            <div className="card">
              <small>SHIELD STATUS</small>
              <p>
                {shieldData ? (
                  <span className={`badge ${shieldData.frozen ? 'crit' : 'ok'}`}>
                    {shieldData.frozen ? 'FROZEN (PANIC)' : 'ACTIVE'}
                  </span>
                ) : (
                  <span className="badge">NOT INITIALIZED</span>
                )}
              </p>
              <p className="mono">
                Owner Balance: {(ownerLamports / LAMPORTS_PER_SOL).toFixed(4)} SOL
                <br />
                Shield PDA:{' '}
                <a href={explorerUrl('address', sPda.toBase58())} target="_blank" rel="noreferrer">
                  {sPda.toBase58().slice(0, 14)}…
                </a>
              </p>
              {shieldData && (
                <p className="mono">
                  Guardian: {shieldData.guardian.slice(0, 14)}…
                  <br />
                  Max Out: {(Number(shieldData.maxOut) / LAMPORTS_PER_SOL).toFixed(4)} SOL · Timelock:{' '}
                  {shieldData.timelockSecs}s
                </p>
              )}
            </div>
            <div className="card">
              <small>SAFE VAULT PDA</small>
              <h3>{(vaultLamports / LAMPORTS_PER_SOL).toFixed(4)} SOL</h3>
              <p className="mono">
                Vault PDA:{' '}
                <a href={explorerUrl('address', vPda.toBase58())} target="_blank" rel="noreferrer">
                  {vPda.toBase58()}
                </a>
                <br />
                Program:{' '}
                <a href={explorerUrl('address', PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer">
                  {PROGRAM_ID.toBase58().slice(0, 14)}…
                </a>
              </p>
            </div>
          </div>
        )}
      </section>

      <section>
        <h2>Owner Actions (Shield &amp; Vault Withdrawals)</h2>
        {!shieldData && (
          <div className="card" style={{marginBottom: 16}}>
            <h3>Initialize Shield</h3>
            <label>
              Guardian Wallet Address
              <input value={guardianInput} onChange={(e) => setGuardianInput(e.target.value)} />
            </label>
            <div className="grid">
              <label>
                Max Guarded Outflow (SOL)
                <input value={maxOutSol} onChange={(e) => setMaxOutSol(e.target.value)} />
              </label>
              <label>
                Timelock (seconds)
                <input value={timelockSecs} onChange={(e) => setTimelockSecs(e.target.value)} />
              </label>
            </div>
            <button
              type="button"
              disabled={busy || !activeOwner}
              onClick={() =>
                sendIx('Initialize Shield', (signer) =>
                  ixInitShield(
                    signer,
                    new PublicKey(guardianInput.trim()),
                    Math.floor(Number(maxOutSol) * LAMPORTS_PER_SOL),
                    Number(timelockSecs || 60)
                  )
                )
              }
            >
              Initialize Shield on Devnet
            </button>
          </div>
        )}

        <div className="row">
          <button
            type="button"
            className="danger"
            disabled={busy || !shieldData}
            onClick={() => sendIx('PANIC Emergency Sweep', (signer) => ixEmergencySweep(signer))}
          >
            PANIC: Emergency Sweep to Vault
          </button>
        </div>

        <hr style={{borderColor: '#2b4642', margin: '20px 0'}} />
        <h3>Timelocked / Guardian-Approved Vault Withdrawal</h3>
        <div className="grid">
          <label>
            Withdrawal ID (u64)
            <input type="number" min="1" value={withdrawId} onChange={(e) => setWithdrawId(e.target.value)} />
          </label>
          <label>
            Amount (SOL)
            <input value={withdrawSol} onChange={(e) => setWithdrawSol(e.target.value)} />
          </label>
        </div>
        <label>
          Destination Wallet
          <input value={withdrawDest} onChange={(e) => setWithdrawDest(e.target.value)} />
        </label>

        {pendingData && (
          <div className="explain-box">
            <p className="mono">
              Pending #{pendingData.id} · {(Number(pendingData.amount) / LAMPORTS_PER_SOL).toFixed(4)} SOL →{' '}
              {pendingData.dest.slice(0, 14)}… · Approved: <b>{pendingData.approved ? 'YES' : 'NO'}</b> · Unlocks:{' '}
              {new Date(pendingData.unlock * 1000).toLocaleString()}{' '}
              {pPda && (
                <a href={explorerUrl('address', pPda.toBase58())} target="_blank" rel="noreferrer">
                  [PDA]
                </a>
              )}
            </p>
          </div>
        )}

        <div className="row">
          <button
            type="button"
            disabled={busy || !shieldData || Boolean(pendingData)}
            onClick={() =>
              sendIx('Request Withdraw', (signer) =>
                ixRequestWithdraw(
                  signer,
                  Number(withdrawId),
                  Math.floor(Number(withdrawSol) * LAMPORTS_PER_SOL),
                  new PublicKey(withdrawDest.trim())
                )
              )
            }
          >
            Request Withdraw
          </button>
          <button
            type="button"
            disabled={busy || !pendingData}
            onClick={() =>
              sendIx('Execute Withdraw', (signer) =>
                ixExecuteWithdraw(signer, Number(withdrawId), new PublicKey(pendingData.dest))
              )
            }
          >
            Execute Withdraw
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy || !pendingData}
            onClick={() =>
              sendIx('Cancel Withdraw', (signer) => ixCancelWithdraw(signer, activeOwner, Number(withdrawId)))
            }
          >
            Cancel Withdraw
          </button>
        </div>
      </section>

      <section>
        <span className="badge">GUARDIAN CONSOLE</span>
        <h2>Guardian Recovery Actions</h2>
        <p>
          Switch Phantom/Solflare to the Guardian wallet ({shieldData?.guardian || guardianInput}) to approve a pending
          vault withdrawal immediately or unfreeze a frozen shield.
        </p>
        <div className="row">
          <button
            type="button"
            disabled={busy || !pendingData || !activeOwner}
            onClick={() =>
              sendIx('Guardian Approve', (guardianSigner) =>
                ixGuardianApprove(guardianSigner, activeOwner, Number(withdrawId))
              )
            }
          >
            Guardian Approve #{withdrawId}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy || !shieldData?.frozen || !activeOwner}
            onClick={() => sendIx('Unfreeze Shield', (guardianSigner) => ixUnfreeze(guardianSigner, activeOwner))}
          >
            Guardian Unfreeze Shield
          </button>
        </div>
        {status && <p role="status">{status}</p>}
        {txSig && (
          <p>
            <a href={explorerUrl('tx', txSig)} target="_blank" rel="noreferrer">
              View transaction on Solana Devnet Explorer →
            </a>
          </p>
        )}
      </section>
    </>
  );
}
