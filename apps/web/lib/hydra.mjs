import {Connection, PublicKey, SystemProgram, SYSVAR_INSTRUCTIONS_PUBKEY, TransactionInstruction} from '@solana/web3.js';

export const PROGRAM_ID = new PublicKey(
  (process.env.NEXT_PUBLIC_HYDRA_PROGRAM_ID || process.env.NEXT_PUBLIC_KAVACH_PROGRAM_ID || 'FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm').trim()
);
export const RPC_URL = (process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com').trim();
export const DEFAULT_VICTIM = '8u7RXR5czBZaoZwRKfj82oo31M5tAUs4CaeUSwtuN1xy';
export const DEFAULT_GUARDIAN = 'FZBfVQeKfZJmPDTxYJasf8qXs7LMqJfpdxeTvbpkfrp2';

export function getRpcConnection() {
  return new Connection(RPC_URL, 'confirmed');
}

export function explorerUrl(kind, id) {
  return `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;
}

export const meta = (pubkey, isSigner = false, isWritable = false) => ({pubkey, isSigner, isWritable});

export function u64(n) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(n), true);
  return bytes;
}

export function i64(n) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigInt64(0, BigInt(n), true);
  return bytes;
}

export function shieldPda(owner) {
  return PublicKey.findProgramAddressSync([new TextEncoder().encode('shield'), owner.toBytes()], PROGRAM_ID)[0];
}

export function vaultPda(owner) {
  return PublicKey.findProgramAddressSync([new TextEncoder().encode('vault'), owner.toBytes()], PROGRAM_ID)[0];
}

export function pendingPda(owner, id) {
  return PublicKey.findProgramAddressSync(
    [new TextEncoder().encode('pending'), owner.toBytes(), u64(id)],
    PROGRAM_ID
  )[0];
}

export async function anchorIx(name, keys, ...args) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('global:' + name));
  const data = Uint8Array.from([...new Uint8Array(hash).slice(0, 8), ...args.flatMap((b) => Array.from(b))]);
  return new TransactionInstruction({programId: PROGRAM_ID, keys, data});
}

export const ixInitShield = (owner, guardian, maxOutLamports = 1000, timelockSecs = 60) =>
  anchorIx(
    'init_shield',
    [meta(owner, true, true), meta(shieldPda(owner), false, true), meta(SystemProgram.programId)],
    guardian.toBytes(),
    u64(maxOutLamports),
    i64(timelockSecs)
  );

export const ixGuardBegin = (owner, limitLamports = 0) =>
  anchorIx(
    'guard_begin',
    [meta(owner, true, true), meta(shieldPda(owner), false, true), meta(SYSVAR_INSTRUCTIONS_PUBKEY)],
    u64(limitLamports),
    new Uint8Array(4)
  );

export const ixGuardEnd = (owner) =>
  anchorIx('guard_end', [meta(owner, true, true), meta(shieldPda(owner), false, true), meta(SYSVAR_INSTRUCTIONS_PUBKEY)]);

export const ixEmergencySweep = (owner) =>
  anchorIx('emergency_sweep', [
    meta(owner, true, true),
    meta(shieldPda(owner), false, true),
    meta(vaultPda(owner), false, true),
    meta(SystemProgram.programId)
  ]);

export const ixRequestWithdraw = (owner, id, amountLamports, dest) =>
  anchorIx(
    'request_withdraw',
    [
      meta(owner, true, true),
      meta(shieldPda(owner)),
      meta(pendingPda(owner, id), false, true),
      meta(SystemProgram.programId)
    ],
    u64(id),
    u64(amountLamports),
    dest.toBytes()
  );

export const ixGuardianApprove = (guardian, owner, id) =>
  anchorIx('guardian_approve', [
    meta(guardian, true, false),
    meta(shieldPda(owner)),
    meta(pendingPda(owner, id), false, true)
  ]);

export const ixExecuteWithdraw = (owner, id, dest) =>
  anchorIx('execute_withdraw', [
    meta(owner, true, true),
    meta(shieldPda(owner)),
    meta(pendingPda(owner, id), false, true),
    meta(vaultPda(owner), false, true),
    meta(dest, false, true),
    meta(SystemProgram.programId)
  ]);

export const ixCancelWithdraw = (actor, owner, id) =>
  anchorIx('cancel_withdraw', [
    meta(actor, true, false),
    meta(shieldPda(owner)),
    meta(owner, false, true),
    meta(pendingPda(owner, id), false, true)
  ]);

export const ixUnfreeze = (guardian, owner) =>
  anchorIx('unfreeze', [meta(guardian, true, false), meta(shieldPda(owner), false, true)]);

export function decodeShield(raw) {
  if (!raw || raw.length < 110) return null;
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entriesLen = view.getUint32(97, true);
  const tail = 101 + entriesLen * 48;
  if (bytes.length < tail + 9) return null;
  return {
    owner: new PublicKey(bytes.slice(8, 40)).toBase58(),
    guardian: new PublicKey(bytes.slice(40, 72)).toBase58(),
    maxOut: view.getBigUint64(72, true).toString(),
    before: view.getBigUint64(80, true).toString(),
    limit: view.getBigUint64(88, true).toString(),
    active: bytes[96] === 1,
    entriesCount: entriesLen,
    frozen: bytes[tail] === 1,
    timelockSecs: Number(view.getBigInt64(tail + 1, true))
  };
}

export function decodePending(raw) {
  if (!raw || raw.length < 97) return null;
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    owner: new PublicKey(bytes.slice(8, 40)).toBase58(),
    id: view.getBigUint64(40, true).toString(),
    amount: view.getBigUint64(48, true).toString(),
    dest: new PublicKey(bytes.slice(56, 88)).toBase58(),
    unlock: Number(view.getBigInt64(88, true)),
    approved: bytes[96] === 1
  };
}
