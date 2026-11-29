import {Connection, Transaction, VersionedTransaction, PublicKey, SystemProgram} from '@solana/web3.js';
import {TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID} from '@solana/spl-token';
import {evaluate} from './rules.mjs';

const HYDRA_PROGRAM_ID =
  process.env.HYDRA_PROGRAM_ID ||
  process.env.NEXT_PUBLIC_HYDRA_PROGRAM_ID ||
  process.env.KAVACH_PROGRAM_ID ||
  process.env.NEXT_PUBLIC_KAVACH_PROGRAM_ID ||
  'FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm';
const KNOWN_PROGRAMS = new Set([
  SystemProgram.programId.toBase58(),
  'ComputeBudget111111111111111111111111111111',
  TOKEN_PROGRAM_ID.toBase58(),
  TOKEN_2022_PROGRAM_ID.toBase58(),
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
  HYDRA_PROGRAM_ID
]);

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const B58_MAP = Object.fromEntries([...B58].map((c, i) => [c, i]));

export function decodeBase58(str) {
  if (!str) return Buffer.alloc(0);
  const bytes = [0];
  for (const ch of str) {
    const val = B58_MAP[ch];
    if (val === undefined) throw new Error('Invalid base58 character');
    let carry = val;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const ch of str) {
    if (ch === '1') bytes.push(0);
    else break;
  }
  return Buffer.from(bytes.reverse());
}

let defaultConn = null;
function getConnection() {
  if (!defaultConn) {
    const rpcUrl = process.env.HELIUS_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    defaultConn = new Connection(rpcUrl, 'confirmed');
  }
  return defaultConn;
}

export function decodeTransaction(base64) {
  const raw = Buffer.from(base64, 'base64');
  try {
    const tx = VersionedTransaction.deserialize(raw);
    const message = tx.message;
    const accountKeys = message.staticAccountKeys.map((k) => new PublicKey(k));
    return {
      versioned: true,
      tx,
      signer: accountKeys[0].toBase58(),
      accountKeys,
      signatures: tx.signatures.filter((sig) => sig.some((b) => b !== 0)).length,
      instructions: message.compiledInstructions.map((ix) => ({
        program: accountKeys[ix.programIdIndex],
        keys: ix.accountKeyIndexes.map((i) => accountKeys[i]).filter(Boolean),
        data: Buffer.from(ix.data)
      }))
    };
  } catch {
    const tx = Transaction.from(raw);
    const message = tx.compileMessage();
    const accountKeys = message.accountKeys.map((k) => new PublicKey(k));
    return {
      versioned: false,
      tx,
      signer: accountKeys[0].toBase58(),
      accountKeys,
      signatures: tx.signatures.filter((s) => s.signature).length,
      instructions: tx.instructions.map((ix) => ({
        program: new PublicKey(ix.programId),
        keys: ix.keys.map((k) => new PublicKey(k.pubkey)),
        data: Buffer.from(ix.data)
      }))
    };
  }
}

function isTokenProgram(program) {
  return program.equals(TOKEN_PROGRAM_ID) || program.equals(TOKEN_2022_PROGRAM_ID);
}

export function inspectInstruction(ix, signer, state, {isFirstTopLevel = false} = {}) {
  const progStr = ix.program.toBase58();
  if (!KNOWN_PROGRAMS.has(progStr)) {
    state.flags.unknownProgram = true;
    state.unknownPrograms.add(progStr);
  }
  if (ix.program.equals(SystemProgram.programId) && ix.data.length >= 4) {
    const tag = ix.data.readUInt32LE(0);
    if ((tag === 1 || tag === 10) && ix.keys[0]?.equals(signer)) {
      state.flags.assigned = true;
    }
    if (tag === 4 && isFirstTopLevel) {
      const nonceAuthority = ix.keys[2];
      if (nonceAuthority && !nonceAuthority.equals(signer)) {
        state.flags.foreignNonce = true;
      }
    }
  }
  if (isTokenProgram(ix.program) && ix.data.length >= 1) {
    const tag = ix.data[0];
    if ((tag === 4 || tag === 13) && ix.data.length >= 9) {
      const amount = ix.data.readBigUInt64LE(1);
      const tokenAccount = ix.keys[0]?.toBase58() || null;
      const prev = state.flags.approval ? BigInt(state.flags.approval.amount) : -1n;
      if (amount >= prev) {
        state.flags.approval = {amount: amount.toString(), balance: '0', allowed: false};
        state.approvalAccount = tokenAccount;
      }
    }
    if (tag === 6) {
      state.flags.authorityChanged = true;
    }
    if (tag === 9) {
      const dest = ix.keys[1];
      if (dest && !dest.equals(signer)) {
        state.flags.closeRentElsewhere = true;
      }
    }
  }
}

let blocklistCache = {domains: null, expiresAt: 0};

export function parsePhantomBlocklist(yamlText) {
  const domains = new Set();
  for (const rawLine of String(yamlText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:-\s*)?(?:url:\s*)?["']?(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})/i);
    if (match) domains.add(match[1].toLowerCase().replace(/^www\./, ''));
  }
  return domains;
}

async function checkPhantomBlocklist(url, fetchImpl = fetch) {
  if (!url) return false;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return false;
  }
  try {
    const now = Date.now();
    if (!blocklistCache.domains || now > blocklistCache.expiresAt) {
      const res = await fetchImpl('https://raw.githubusercontent.com/phantom/blocklist/master/blocklist.yaml', {
        signal: AbortSignal.timeout(4000)
      });
      if (res.ok) {
        blocklistCache = {
          domains: parsePhantomBlocklist(await res.text()),
          expiresAt: now + 600_000
        };
      }
    }
    if (!blocklistCache.domains) return false;
    if (blocklistCache.domains.has(host)) return true;
    const parts = host.split('.');
    for (let i = 1; i < parts.length - 1; i++) {
      if (blocklistCache.domains.has(parts.slice(i).join('.'))) return true;
    }
    return false;
  } catch {
    return false;
  }
}

const localReported = new Set();
export function markReportedAddress(address) {
  if (address) localReported.add(address);
}

async function checkSupabaseReports(addresses, fetchImpl = fetch) {
  const localHits = addresses.filter((a) => localReported.has(a));
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !serviceKey || addresses.length === 0) return localHits;
  try {
    const filter = addresses.map((a) => encodeURIComponent(a)).join(',');
    const res = await fetchImpl(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/reports?select=address&address=in.(${filter})`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      },
      signal: AbortSignal.timeout(3000)
    });
    if (!res.ok) return localHits;
    const rows = await res.json();
    const dbHits = Array.isArray(rows) ? rows.map((r) => r.address).filter(Boolean) : [];
    return [...new Set([...localHits, ...dbHits])];
  } catch {
    return localHits;
  }
}

async function checkFirecrawlFreeReward(url, fetchImpl = fetch) {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!url || !apiKey) return false;
  try {
    const res = await fetchImpl('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({url, formats: ['markdown']}),
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return false;
    const payload = await res.json();
    const text = payload?.data?.markdown || payload?.data?.content || '';
    return /\b(free|claim|airdrop|reward|bonus|gift)\b/i.test(text);
  } catch {
    return false;
  }
}

function parseTokenAccount(data, ownerFilter) {
  if (!data || data.length < 72) return null;
  const owner = new PublicKey(data.subarray(32, 64));
  const amount = data.readBigUInt64LE(64);
  return {
    ownerMatches: ownerFilter ? owner.equals(ownerFilter) : true,
    amount
  };
}

export function detectLookalikeAddress(addresses, knownAddresses = []) {
  const known = [...new Set((knownAddresses || []).filter((a) => typeof a === 'string' && a.length >= 32))];
  if (known.length === 0) return [];
  const matches = [];
  for (const addr of addresses) {
    if (typeof addr !== 'string' || addr.length < 32) continue;
    for (const ref of known) {
      if (addr === ref) continue;
      if (addr.slice(0, 6) === ref.slice(0, 6) && addr.slice(-6) === ref.slice(-6)) {
        matches.push({address: addr, mimics: ref});
        break;
      }
    }
  }
  return matches;
}

export async function scanTransaction(base64, options = {}, deps = {}) {
  const conn = deps.connection || getConnection();
  const fetchImpl = deps.fetch || fetch;
  const d = decodeTransaction(base64);
  const signer = new PublicKey(d.signer);

  const state = {
    flags: {
      authorityChanged: false,
      approval: null,
      assigned: false,
      closeRentElsewhere: false,
      debitedAccounts: 0,
      unknownProgram: false,
      reported: false,
      foreignNonce: false,
      freeReward: Boolean(options?.freeReward),
      lookalike: false,
      outflow: '0',
      balance: '0',
      dailyLimit: String(process.env.DEFAULT_DAILY_LIMIT_LAMPORTS || '1000000000')
    },
    approvalAccount: null,
    unknownPrograms: new Set()
  };

  d.instructions.forEach((ix, index) => {
    inspectInstruction(ix, signer, state, {isFirstTopLevel: index === 0});
  });

  const addressSet = new Set([d.signer]);
  for (const k of d.accountKeys) addressSet.add(k.toBase58());
  for (const ix of d.instructions) {
    addressSet.add(ix.program.toBase58());
    for (const k of ix.keys) addressSet.add(k.toBase58());
  }
  const uniqueAddresses = [...addressSet];
  const uniquePubkeys = uniqueAddresses.map((a) => new PublicKey(a));

  let preInfos = [];
  try {
    preInfos = await conn.getMultipleAccountsInfo(uniquePubkeys);
  } catch {
    preInfos = [];
  }

  const preSignerLamports = BigInt(preInfos[0]?.lamports ?? 0);
  state.flags.balance = preSignerLamports.toString();

  const preTokenAmounts = new Map();
  const signerTokenAccounts = new Set();
  uniqueAddresses.forEach((addr, idx) => {
    const info = preInfos[idx];
    if (!info || !isTokenProgram(info.owner)) return;
    const parsed = parseTokenAccount(Buffer.from(info.data), signer);
    if (!parsed) return;
    preTokenAmounts.set(addr, parsed.amount);
    if (parsed.ownerMatches) signerTokenAccounts.add(addr);
  });

  if (state.approvalAccount && preTokenAmounts.has(state.approvalAccount)) {
    state.flags.approval.balance = preTokenAmounts.get(state.approvalAccount).toString();
  }

  const simConfig = {
    sigVerify: false,
    replaceRecentBlockhash: true,
    innerInstructions: true,
    accounts: {encoding: 'base64', addresses: uniqueAddresses}
  };
  const sim = await conn.simulateTransaction(d.tx, simConfig);
  const simAccounts = sim.value.accounts || [];
  if (!sim.value.err && simAccounts[0] && typeof simAccounts[0].lamports === 'number') {
    const postSignerLamports = BigInt(simAccounts[0].lamports);
    const outflow = preSignerLamports > postSignerLamports ? preSignerLamports - postSignerLamports : 0n;
    state.flags.outflow = outflow.toString();
  } else {
    let declaredOutflow = 0n;
    for (const ix of d.instructions) {
      if (ix.program.equals(SystemProgram.programId) && ix.data.length >= 12 && ix.data.readUInt32LE(0) === 2 && ix.keys[0]?.equals(signer)) {
        declaredOutflow += ix.data.readBigUInt64LE(4);
      }
    }
    state.flags.outflow = declaredOutflow.toString();
  }

  let debited = 0;
  if (!sim.value.err) {
    uniqueAddresses.forEach((addr, idx) => {
      if (!signerTokenAccounts.has(addr)) return;
      const rawData = simAccounts[idx]?.data?.[0];
      if (!rawData) return;
      const parsed = parseTokenAccount(Buffer.from(rawData, 'base64'), signer);
      if (!parsed) return;
      const preAmount = preTokenAmounts.get(addr) ?? 0n;
      if (parsed.amount < preAmount) debited++;
    });
  }
  state.flags.debitedAccounts = debited;

  const innerGroups = sim.value.innerInstructions || [];
  let innerCount = 0;
  for (const group of innerGroups) {
    for (const inner of group.instructions || []) {
      const program = d.accountKeys[inner.programIdIndex];
      if (!program) continue;
      innerCount++;
      const keys = (inner.accounts || []).map((i) => d.accountKeys[i]).filter(Boolean);
      const data = typeof inner.data === 'string' ? decodeBase58(inner.data) : Buffer.from(inner.data || []);
      inspectInstruction({program, keys, data}, signer, state, {isFirstTopLevel: false});
    }
  }

  const [reportedAddresses, blocklistMatch, firecrawlFreeReward] = await Promise.all([
    checkSupabaseReports(uniqueAddresses, fetchImpl),
    checkPhantomBlocklist(options?.url, fetchImpl),
    state.flags.freeReward ? Promise.resolve(true) : checkFirecrawlFreeReward(options?.url, fetchImpl)
  ]);

  if (reportedAddresses.length > 0 || blocklistMatch) state.flags.reported = true;
  if (firecrawlFreeReward) state.flags.freeReward = true;

  const knownList = [d.signer, ...(Array.isArray(options?.knownAddresses) ? options.knownAddresses : [])];
  const lookalikeMatches = detectLookalikeAddress(uniqueAddresses, knownList);
  if (lookalikeMatches.length > 0) state.flags.lookalike = true;

  const result = evaluate(state.flags);
  if (sim.value.err && result.hits.length === 0) {
    return {
      level: 'SIMULATION_FAILED',
      hits: [],
      signer: d.signer,
      simulationError: sim.value.err,
      logs: sim.value.logs ?? []
    };
  }
  return {
    ...result,
    simulationFailed: Boolean(sim.value.err),
    simulationError: sim.value.err || null,
    signer: d.signer,
    outflowLamports: state.flags.outflow,
    balanceLamports: state.flags.balance,
    reportedAddresses,
    blocklistMatch,
    lookalikeMatches,
    unknownPrograms: [...state.unknownPrograms],
    simulation: {
      slot: sim.context.slot,
      logs: sim.value.logs ?? [],
      unitsConsumed: sim.value.unitsConsumed ?? null,
      innerInstructionCount: innerCount
    },
    decoded: {
      instructionCount: d.instructions.length,
      programs: [...new Set(d.instructions.map((i) => i.program.toBase58()))],
      requestsSignatureApproval: d.signatures === 0
    }
  };
}
