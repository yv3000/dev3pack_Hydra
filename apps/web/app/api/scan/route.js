import {PublicKey} from '@solana/web3.js';
import {scanTransaction} from '@kavach/engine/solana';
import {explainVerdict} from '@kavach/engine/explain';

export const runtime = 'nodejs';

const recentScans = [];

export async function GET() {
  return Response.json({scans: recentScans});
}

export async function POST(request) {
  let tx, url, freeReward, knownAddresses;
  try {
    const body = await request.text();
    if (body.length > 6144) return Response.json({error: 'Transaction too large'}, {status: 413});
    const parsed = JSON.parse(body);
    tx = parsed.transaction;
    url = typeof parsed.url === 'string' && /^https?:\/\//i.test(parsed.url) ? parsed.url.slice(0, 512) : undefined;
    freeReward = parsed.freeReward === true;
    knownAddresses = Array.isArray(parsed.knownAddresses)
      ? parsed.knownAddresses
          .slice(0, 20)
          .map((a) => {
            try {
              return new PublicKey(String(a).trim()).toBase58();
            } catch {
              return null;
            }
          })
          .filter(Boolean)
      : [];
    if (
      typeof tx !== 'string' ||
      !tx ||
      Buffer.from(tx, 'base64').toString('base64') !== tx ||
      Buffer.from(tx, 'base64').length > 1232
    ) {
      throw Error();
    }
  } catch {
    return Response.json({error: 'Provide a base64-encoded Solana transaction'}, {status: 400});
  }
  try {
    const result = await scanTransaction(tx, {url, freeReward, knownAddresses});
    const explanation = await explainVerdict(result);
    recentScans.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level: result.level,
      hitsCount: result.hits?.length ?? 0,
      hitIds: (result.hits || []).map((h) => h.id),
      signer: result.signer,
      source: explanation.source
    });
    if (recentScans.length > 25) recentScans.length = 25;
    return Response.json({...result, explanation});
  } catch {
    return Response.json({error: 'Could not decode or simulate this transaction on devnet'}, {status: 422});
  }
}
