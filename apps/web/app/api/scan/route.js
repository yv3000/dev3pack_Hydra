export const runtime = 'nodejs';
const rpc = 'https://api.devnet.solana.com';

export async function POST(request) {
  let tx;
  try {
    const body = await request.text();
    if (body.length > 2400) return Response.json({error:'Transaction too large'}, {status:413});
    tx = JSON.parse(body).transaction;
    if (typeof tx !== 'string' || !tx || tx.length > 1644 ||
        Buffer.from(tx,'base64').toString('base64') !== tx || Buffer.from(tx,'base64').length > 1232) {
      throw Error('Invalid serialized transaction');
    }
  } catch {
    return Response.json({error:'Provide a base64-encoded Solana transaction'}, {status:400});
  }
  try {
    const response = await fetch(rpc, {
      method:'POST', cache:'no-store', signal:AbortSignal.timeout(10000),
      headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'simulateTransaction',
        params:[tx,{encoding:'base64',sigVerify:false,replaceRecentBlockhash:true,commitment:'confirmed'}]})
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.error) return Response.json({error:'Devnet rejected the transaction encoding'}, {status:422});
    const {err,logs,unitsConsumed} = data.result.value;
    return Response.json({cluster:'devnet',slot:data.result.context.slot,err,logs,unitsConsumed,verdict:'UNASSESSED'});
  } catch {
    return Response.json({error:'Devnet simulation unavailable'}, {status:503});
  }
}
