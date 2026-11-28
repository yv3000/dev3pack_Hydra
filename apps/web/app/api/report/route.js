import {PublicKey} from '@solana/web3.js';
import {markReportedAddress} from '@kavach/engine/solana';

export const runtime = 'nodejs';

const memoryReports = [];

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const readKey = serviceKey || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return {url, serviceKey, readKey};
}

export async function GET() {
  const {url, readKey} = supabaseConfig();
  if (!url || !readKey) return Response.json({reports: memoryReports.slice(0, 20), storage: 'memory'});
  try {
    const res = await fetch(`${url}/rest/v1/reports?select=id,address,reason,created_at&order=created_at.desc&limit=20`, {
      headers: {apikey: readKey, Authorization: `Bearer ${readKey}`},
      cache: 'no-store'
    });
    if (!res.ok) return Response.json({reports: memoryReports.slice(0, 20), storage: 'memory'});
    const reports = await res.json();
    return Response.json({reports: Array.isArray(reports) ? reports : [], storage: 'supabase'});
  } catch {
    return Response.json({reports: memoryReports.slice(0, 20), storage: 'memory'});
  }
}

export async function POST(request) {
  let address, reason;
  try {
    const body = await request.json();
    address = new PublicKey(String(body?.address || '').trim()).toBase58();
    reason = String(body?.reason || '').trim();
    if (!reason || reason.length > 300) throw Error('Invalid reason');
  } catch {
    return Response.json({error: 'Provide a valid Solana address and reason (1-300 chars)'}, {status: 400});
  }

  const fallbackRecord = {id: Date.now(), address, reason, created_at: new Date().toISOString()};
  markReportedAddress(address);
  const {url, serviceKey} = supabaseConfig();
  if (!url || !serviceKey) {
    memoryReports.unshift(fallbackRecord);
    return Response.json({ok: true, report: fallbackRecord, storage: 'memory'});
  }

  try {
    const res = await fetch(`${url}/rest/v1/reports`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: 'return=representation'
      },
      body: JSON.stringify({address, reason})
    });
    if (res.status === 404) {
      memoryReports.unshift(fallbackRecord);
      return Response.json({ok: true, report: fallbackRecord, storage: 'memory'});
    }
    if (!res.ok) {
      const detail = await res.text();
      return Response.json({error: `Registry insert failed (${res.status})`, detail}, {status: 502});
    }
    const rows = await res.json();
    return Response.json({ok: true, report: rows?.[0] ?? fallbackRecord, storage: 'supabase'});
  } catch {
    memoryReports.unshift(fallbackRecord);
    return Response.json({ok: true, report: fallbackRecord, storage: 'memory'});
  }
}
