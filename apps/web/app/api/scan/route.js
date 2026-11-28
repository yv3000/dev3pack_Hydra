import {scanTransaction} from '@kavach/engine/solana';
export const runtime = 'nodejs';

export async function POST(request) {
  let tx, url, freeReward;
  try {
    const body = await request.text();
    if (body.length > 4096) return Response.json({error: 'Transaction too large'}, {status: 413});
    const parsed = JSON.parse(body);
    tx = parsed.transaction;
    url = typeof parsed.url === 'string' && /^https?:\/\//i.test(parsed.url) ? parsed.url.slice(0, 512) : undefined;
    freeReward = parsed.freeReward === true;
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
    return Response.json(await scanTransaction(tx, {url, freeReward}));
  } catch {
    return Response.json({error: 'Could not decode or simulate this transaction on devnet'}, {status: 422});
  }
}
