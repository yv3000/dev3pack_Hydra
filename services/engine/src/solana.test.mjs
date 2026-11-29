import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  createApproveInstruction,
  createSetAuthorityInstruction,
  createCloseAccountInstruction,
  AuthorityType
} from '@solana/spl-token';
import {scanTransaction, parsePhantomBlocklist, detectLookalikeAddress} from './solana.mjs';

function encodeTokenAccount(owner, amount) {
  const buf = Buffer.alloc(165);
  owner.toBuffer().copy(buf, 32);
  buf.writeBigUInt64LE(BigInt(amount), 64);
  return buf;
}

function encodeB58(buf) {
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = [0];
  for (const byte of buf) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = '';
  for (const byte of buf) {
    if (byte === 0) out += '1';
    else break;
  }
  for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
  return out;
}

function buildTx(signer, ...instructions) {
  const tx = new Transaction();
  tx.feePayer = signer.publicKey;
  tx.recentBlockhash = '11111111111111111111111111111111';
  tx.add(...instructions);
  return tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64');
}

function mockDeps({preMap = {}, postMap = {}, inner = [], fetchImpl} = {}) {
  return {
    connection: {
      async getMultipleAccountsInfo(pubkeys) {
        return pubkeys.map((pk) => preMap[pk.toBase58()] ?? null);
      },
      async simulateTransaction(_tx, config) {
        const addresses = config.accounts.addresses;
        return {
          context: {slot: 123},
          value: {
            err: null,
            logs: ['Program log: mock sim ok'],
            unitsConsumed: 4200,
            innerInstructions: inner,
            accounts: addresses.map((addr) => postMap[addr] ?? null)
          }
        };
      }
    },
    fetch: fetchImpl || (async () => ({ok: false, async json() { return []; }, async text() { return ''; }}))
  };
}

test('flags R1 SetAuthority, R2 Approve with pre-balance, and R4 CloseAccount', async () => {
  const signer = Keypair.generate();
  const attacker = Keypair.generate().publicKey;
  const tokenAcc = Keypair.generate().publicKey;

  const b64 = buildTx(
    signer,
    createApproveInstruction(tokenAcc, attacker, signer.publicKey, 500n),
    createSetAuthorityInstruction(tokenAcc, signer.publicKey, AuthorityType.AccountOwner, attacker),
    createCloseAccountInstruction(tokenAcc, attacker, signer.publicKey)
  );

  const deps = mockDeps({
    preMap: {
      [signer.publicKey.toBase58()]: {lamports: 1_000_000_000, owner: SystemProgram.programId, data: Buffer.alloc(0)},
      [tokenAcc.toBase58()]: {lamports: 2_039_280, owner: TOKEN_PROGRAM_ID, data: encodeTokenAccount(signer.publicKey, 500n)}
    },
    postMap: {
      [signer.publicKey.toBase58()]: {lamports: 1_000_000_000, data: ['', 'base64']}
    }
  });

  const res = await scanTransaction(b64, {}, deps);
  const ids = res.hits.map((h) => h.id);
  assert.equal(res.level, 'CRITICAL');
  assert(ids.includes('R1'));
  assert(ids.includes('R2'));
  assert(ids.includes('R4'));
});

test('flags R3 Assign, R5 large SOL outflow, and R6 multi-token debit', async () => {
  const signer = Keypair.generate();
  const attacker = Keypair.generate().publicKey;
  const t1 = Keypair.generate().publicKey;
  const t2 = Keypair.generate().publicKey;
  const t3 = Keypair.generate().publicKey;

  const b64 = buildTx(
    signer,
    SystemProgram.assign({accountPubkey: signer.publicKey, programId: attacker}),
    new TransactionInstruction({
      programId: SystemProgram.programId,
      keys: [
        {pubkey: t1, isSigner: false, isWritable: true},
        {pubkey: t2, isSigner: false, isWritable: true},
        {pubkey: t3, isSigner: false, isWritable: true}
      ],
      data: Buffer.from([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    })
  );

  const deps = mockDeps({
    preMap: {
      [signer.publicKey.toBase58()]: {lamports: 1_000_000_000, owner: SystemProgram.programId, data: Buffer.alloc(0)},
      [t1.toBase58()]: {lamports: 2000000, owner: TOKEN_PROGRAM_ID, data: encodeTokenAccount(signer.publicKey, 100n)},
      [t2.toBase58()]: {lamports: 2000000, owner: TOKEN_PROGRAM_ID, data: encodeTokenAccount(signer.publicKey, 100n)},
      [t3.toBase58()]: {lamports: 2000000, owner: TOKEN_PROGRAM_ID, data: encodeTokenAccount(signer.publicKey, 100n)}
    },
    postMap: {
      [signer.publicKey.toBase58()]: {lamports: 500_000_000, data: ['', 'base64']},
      [t1.toBase58()]: {lamports: 2000000, data: [encodeTokenAccount(signer.publicKey, 0n).toString('base64'), 'base64']},
      [t2.toBase58()]: {lamports: 2000000, data: [encodeTokenAccount(signer.publicKey, 0n).toString('base64'), 'base64']},
      [t3.toBase58()]: {lamports: 2000000, data: [encodeTokenAccount(signer.publicKey, 0n).toString('base64'), 'base64']}
    }
  });

  const res = await scanTransaction(b64, {}, deps);
  const ids = res.hits.map((h) => h.id);
  assert(ids.includes('R3'));
  assert(ids.includes('R5'));
  assert(ids.includes('R6'));
});

test('flags R7 unknown program and inner instruction SetAuthority', async () => {
  const signer = Keypair.generate();
  const unknownProg = Keypair.generate().publicKey;
  const tokenAcc = Keypair.generate().publicKey;
  const attacker = Keypair.generate().publicKey;

  const tx = new Transaction();
  tx.feePayer = signer.publicKey;
  tx.recentBlockhash = '11111111111111111111111111111111';
  tx.add(
    new TransactionInstruction({
      programId: unknownProg,
      keys: [
        {pubkey: tokenAcc, isSigner: false, isWritable: true},
        {pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false},
        {pubkey: attacker, isSigner: false, isWritable: false}
      ],
      data: Buffer.from([1, 2, 3])
    })
  );
  const compiled = tx.compileMessage();
  const keys = compiled.accountKeys.map((k) => k.toBase58());
  const setAuthIx = createSetAuthorityInstruction(tokenAcc, signer.publicKey, AuthorityType.AccountOwner, attacker);

  const deps = mockDeps({
    preMap: {
      [signer.publicKey.toBase58()]: {lamports: 1_000_000_000, owner: SystemProgram.programId, data: Buffer.alloc(0)}
    },
    postMap: {
      [signer.publicKey.toBase58()]: {lamports: 1_000_000_000, data: ['', 'base64']}
    },
    inner: [
      {
        index: 0,
        instructions: [
          {
            programIdIndex: keys.indexOf(TOKEN_PROGRAM_ID.toBase58()),
            accounts: [keys.indexOf(tokenAcc.toBase58()), keys.indexOf(signer.publicKey.toBase58())],
            data: encodeB58(setAuthIx.data)
          }
        ]
      }
    ]
  });

  const b64 = tx.serialize({requireAllSignatures: false, verifySignatures: false}).toString('base64');
  const res = await scanTransaction(b64, {}, deps);
  const ids = res.hits.map((h) => h.id);
  assert(ids.includes('R7'));
  assert(ids.includes('R1'));
});

test('flags R8 Supabase report, R9 foreign durable nonce, and R10 freeReward via Firecrawl', async () => {
  const signer = Keypair.generate();
  const nonceAcc = Keypair.generate().publicKey;
  const foreignAuth = Keypair.generate().publicKey;
  const b64 = buildTx(
    signer,
    SystemProgram.nonceAdvance({noncePubkey: nonceAcc, authorizedPubkey: foreignAuth}),
    SystemProgram.transfer({fromPubkey: signer.publicKey, toPubkey: foreignAuth, lamports: 1000})
  );

  const prevEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    FIRECRAWL_API_KEY: process.env.FIRECRAWL_API_KEY
  };
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  process.env.FIRECRAWL_API_KEY = 'fc-key';

  try {
    const deps = mockDeps({
      preMap: {
        [signer.publicKey.toBase58()]: {lamports: 1_000_000_000, owner: SystemProgram.programId, data: Buffer.alloc(0)}
      },
      postMap: {
        [signer.publicKey.toBase58()]: {lamports: 999_999_000, data: ['', 'base64']}
      },
      fetchImpl: async (url) => {
        if (String(url).includes('/rest/v1/reports')) {
          return {ok: true, async json() { return [{address: foreignAuth.toBase58()}]; }};
        }
        if (String(url).includes('firecrawl.dev')) {
          return {ok: true, async json() { return {data: {markdown: 'Claim your FREE airdrop reward now!'}}; }};
        }
        if (String(url).includes('phantom/blocklist')) {
          return {ok: true, async text() { return '- url: evil-claim.example\n'; }};
        }
        return {ok: false};
      }
    });

    const res = await scanTransaction(b64, {url: 'https://evil-claim.example/airdrop'}, deps);
    const ids = res.hits.map((h) => h.id);
    assert(ids.includes('R8'));
    assert(ids.includes('R9'));
    assert(ids.includes('R10'));
    assert.equal(res.blocklistMatch, true);
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('parsePhantomBlocklist extracts domains cleanly', () => {
  const set = parsePhantomBlocklist('# comment\n- url: https://bad-site.xyz/claim\n- drain.example\n');
  assert(set.has('bad-site.xyz'));
  assert(set.has('drain.example'));
});

test('detectLookalikeAddress and R11 flag address poisoning while ignoring exact match', async () => {
  const signer = Keypair.generate();
  const s = signer.publicKey.toBase58();
  const mid = s[6] === 'A' ? 'B' : 'A';
  const poisonedStr = s.slice(0, 6) + mid + s.slice(7);
  // Make sure poisonedStr is valid 32-byte base58 or test detectLookalikeAddress directly + valid pubkey pair
  assert.equal(detectLookalikeAddress([s, poisonedStr], [s]).length, 1);
  assert.equal(detectLookalikeAddress([s], [s]).length, 0);

  // Build valid keypair-based lookalike test via knownAddresses
  const ref = Keypair.generate().publicKey.toBase58();
  const fake = ref.slice(0, 6) + (ref[6] === '1' ? '2' : '1') + ref.slice(7);
  assert.deepEqual(detectLookalikeAddress([fake], [ref]), [{address: fake, mimics: ref}]);

  // Valid tx with matching 6+6 pubkey found via brute-force? Instead test via real PublicKey bytes:
  // Construct a valid 32-byte PublicKey or test scanTransaction with a knownAddress sharing 6+6 with recipient:
  let recipient = Keypair.generate().publicKey;
  const rStr = recipient.toBase58();
  const knownMimic = rStr.slice(0, 6) + (rStr[6] === 'X' ? 'Y' : 'X') + rStr.slice(7);
  const b64 = buildTx(signer, SystemProgram.transfer({fromPubkey: signer.publicKey, toPubkey: recipient, lamports: 100}));
  const deps = mockDeps({
    preMap: {[signer.publicKey.toBase58()]: {lamports: 1_000_000_000, owner: SystemProgram.programId, data: Buffer.alloc(0)}},
    postMap: {[signer.publicKey.toBase58()]: {lamports: 999_999_900, data: ['', 'base64']}}
  });
  const res = await scanTransaction(b64, {knownAddresses: [knownMimic]}, deps);
  assert(res.hits.some((h) => h.id === 'R11'));
  assert.equal(res.lookalikeMatches.length, 1);
});

test('still evaluates static rules R3/R7/R10 when devnet simulation returns an error', async () => {
  const signer = Keypair.generate();
  const attacker = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
  const b64 = buildTx(
    signer,
    SystemProgram.transfer({fromPubkey: signer.publicKey, toPubkey: attacker, lamports: 500_000_000}),
    SystemProgram.assign({accountPubkey: signer.publicKey, programId: attacker})
  );
  const deps = {
    connection: {
      async getMultipleAccountsInfo() {
        return [{lamports: 1_000_000_000, owner: SystemProgram.programId, data: Buffer.alloc(0)}];
      },
      async simulateTransaction() {
        return {context: {slot: 1}, value: {err: {InstructionError: [1, 'InvalidArgument']}, logs: []}};
      }
    },
    fetch: async () => ({ok: false})
  };
  const res = await scanTransaction(b64, {freeReward: true}, deps);
  const ids = res.hits.map((h) => h.id);
  assert.equal(res.level, 'CRITICAL');
  assert(ids.includes('R3'));
  assert(ids.includes('R5'));
  assert(ids.includes('R10'));
});

