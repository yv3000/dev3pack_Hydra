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
const program = new PublicKey(JSON.parse(readFileSync(new URL('../target/idl/kavach.json', import.meta.url), 'utf8')).address);
const owner = Keypair.generate();
const guardian = Keypair.generate().publicKey;
const [shield] = PublicKey.findProgramAddressSync([Buffer.from('shield'), owner.publicKey.toBuffer()], program);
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
  await assert.rejects(send(guard('guard_begin'), ix, guard('guard_end')), /KavachGuardTripped/);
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
