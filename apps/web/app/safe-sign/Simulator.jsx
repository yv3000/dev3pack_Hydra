'use client';
import {useState} from 'react';
export default function Simulator(){
 const [tx,setTx]=useState(''),[result,setResult]=useState(null),[busy,setBusy]=useState(false);
 async function simulate(event){event.preventDefault();setBusy(true);setResult(null);
  try{const response=await fetch('/api/scan',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({transaction:tx.trim()})});setResult(await response.json());}
  catch{setResult({error:'Could not reach the scan service'});}finally{setBusy(false);}}
 return <section><h2>Scan serialized transaction</h2><form onSubmit={simulate}><label>Base64 transaction<textarea required maxLength={1644} value={tx} onChange={e=>setTx(e.target.value)}/></label><button disabled={busy}>{busy?'Scanning…':'Decode and simulate'}</button></form>{result&&<div aria-live="polite">{result.error?<p>{result.error}</p>:<><h3>{result.level}</h3><p>Signer {result.signer}</p>{result.hits?.map(h=><p key={h.id}><b>{h.id} · {h.severity}</b> {h.message_en}</p>)}<details><summary>Simulation and decoded instructions</summary><pre>{JSON.stringify(result,null,2)}</pre></details></>}</div>}</section>}
