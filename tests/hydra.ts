// @ts-nocheck
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const requireEngine = createRequire(new URL('../services/engine/package.json', import.meta.url));
const { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction,
  SYSVAR_INSTRUCTIONS_PUBKEY, sendAndConfirmTransaction } = requireEngine('@solana/web3.js');
const spl = requireEngine('@solana/spl-token');
const rpc = new Connection('http://127.0.0.1:8899', 'confirmed');
let programId = 'FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm';
try { programId = JSON.parse(readFileSync(new URL('../target/idl/hydra.json', import.meta.url), 'utf8')).address; } catch {}
const program = new PublicKey(programId);
const owner = Keypair.generate();
const guardianKeypair = Keypair.generate();
const guardian = guardianKeypair.publicKey;
const [shield] = PublicKey.findProgramAddressSync([Buffer.from('shield'), owner.publicKey.toBuffer()], program);
const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), owner.publicKey.toBuffer()], program);
const meta = (pubkey, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable });
const ownerMeta = meta(owner.publicKey, true, true);
const shieldMeta = meta(shield, false, true);
function u64(n) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(n));
  return buf;
}
function instruction(name, keys, ...args) {
  const disc = createHash('sha256').update('global:' + name).digest().subarray(0, 8);
  return new TransactionInstruction({ programId: program, keys, data: Buffer.concat([disc, ...args]) });
}
function send(...instructions) {
  return sendAndConfirmTransaction(rpc, new Transaction().add(...instructions), [owner], {commitment:'confirmed'});
}
function sendWith(signers, ...instructions) {
  return sendAndConfirmTransaction(rpc, new Transaction().add(...instructions), signers, {commitment:'confirmed'});
}
let source, recipient;
function guard(name, limit = 0) {
  const keys = [ownerMeta, shieldMeta, meta(SYSVAR_INSTRUCTIONS_PUBKEY), meta(source.address, false, true)];
  return name === 'guard_begin'
    ? instruction(name, keys, u64(0), Buffer.from([1,0,0,0]), u64(limit))
    : instruction(name, keys);
}
before(async () => {
  const sig = await rpc.requestAirdrop(owner.publicKey, 2_000_000_000);
  await rpc.confirmTransaction(sig, 'confirmed');
  const gSig = await rpc.requestAirdrop(guardian, 200_000_000);
  await rpc.confirmTransaction(gSig, 'confirmed');
  const mint = await spl.createMint(rpc, owner, owner.publicKey, null, 6);
  source = await spl.getOrCreateAssociatedTokenAccount(rpc, owner, mint, owner.publicKey);
  recipient = await spl.getOrCreateAssociatedTokenAccount(rpc, owner, mint, guardian);
  await spl.mintTo(rpc, owner, mint, source.address, owner, 1_000_000_000n);
});
test('initialize shield', async () => {
  await send(instruction('init_shield', [ownerMeta, shieldMeta, meta(SystemProgram.programId)], guardian.toBuffer(), u64(1000), u64(60)));
  assert((await rpc.getAccountInfo(shield)).owner.equals(program));
});
test('bounded transfer succeeds', async () => {
  await send(guard('guard_begin', 10), spl.createTransferInstruction(source.address, recipient.address, owner.publicKey, 10n), guard('guard_end'));
  assert.equal((await spl.getAccount(rpc, recipient.address)).amount, 10n);
});
async function expectRollback(ix) {
  const before = await spl.getAccount(rpc, source.address);
  await assert.rejects(send(guard('guard_begin'), ix, guard('guard_end')), /HydraGuardTripped|KavachGuardTripped/);
  assert.deepEqual(await spl.getAccount(rpc, source.address), before);
}
test('transfer exceeding zero allowance rolls back', async () => {
  await expectRollback(spl.createTransferInstruction(source.address, recipient.address, owner.publicKey, 1n));
});
test('delegate permission rolls back', async () => {
  await expectRollback(spl.createApproveInstruction(source.address, guardian, owner.publicKey, 1n));
});
test('token owner change rolls back', async () => {
  await expectRollback(spl.createSetAuthorityInstruction(source.address, owner.publicKey, spl.AuthorityType.AccountOwner, guardian));
});
test('guard end required', async () => {
  await assert.rejects(send(guard('guard_begin')), /GuardEndMissing/);
});
test('emergency sweep moves SOL to vault and freezes shield', async () => {
  await send(instruction('emergency_sweep', [ownerMeta, shieldMeta, meta(vault, false, true), meta(SystemProgram.programId)]));
  const vaultBal = await rpc.getBalance(vault);
  assert(vaultBal > 1_000_000_000);
});
test('request, guardian approve, execute, cancel, and unfreeze vault lifecycle', async () => {
  const topup = await rpc.requestAirdrop(owner.publicKey, 100_000_000);
  await rpc.confirmTransaction(topup, 'confirmed');
  const dest = Keypair.generate().publicKey;
  const id1 = 1n;
  const [pending1] = PublicKey.findProgramAddressSync([Buffer.from('pending'), owner.publicKey.toBuffer(), u64(id1)], program);
  await send(instruction('request_withdraw', [ownerMeta, meta(shield), meta(pending1, false, true), meta(SystemProgram.programId)], u64(id1), u64(50_000_000), dest.toBuffer()));
  await assert.rejects(send(instruction('execute_withdraw', [ownerMeta, meta(shield), meta(pending1, false, true), meta(vault, false, true), meta(dest, false, true), meta(SystemProgram.programId)])), /Locked/);
  await sendWith([guardianKeypair], instruction('guardian_approve', [meta(guardian, true, false), meta(shield), meta(pending1, false, true)]));
  await send(instruction('execute_withdraw', [ownerMeta, meta(shield), meta(pending1, false, true), meta(vault, false, true), meta(dest, false, true), meta(SystemProgram.programId)]));
  assert.equal(await rpc.getBalance(dest), 50_000_000);

  const id2 = 2n;
  const [pending2] = PublicKey.findProgramAddressSync([Buffer.from('pending'), owner.publicKey.toBuffer(), u64(id2)], program);
  await send(instruction('request_withdraw', [ownerMeta, meta(shield), meta(pending2, false, true), meta(SystemProgram.programId)], u64(id2), u64(10_000_000), dest.toBuffer()));
  await sendWith([guardianKeypair], instruction('cancel_withdraw', [meta(guardian, true, false), meta(shield), meta(owner.publicKey, false, true), meta(pending2, false, true)]));
  assert.equal(await rpc.getAccountInfo(pending2), null);

  await sendWith([guardianKeypair], instruction('unfreeze', [meta(guardian, true, false), shieldMeta]));
});
