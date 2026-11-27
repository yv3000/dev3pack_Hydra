'use client';
import {useState} from 'react';
export default function Simulator(){
  const [tx,setTx]=useState(''),[result,setResult]=useState(null),[busy,setBusy]=useState(false);
  async function simulate(event){
    event.preventDefault();setBusy(true);setResult(null);
    try {
      const response=await fetch('/api/scan',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({transaction:tx.trim()})});
      setResult(await response.json());
    } catch {setResult({error:'Could not reach the scan service'});}
    finally {setBusy(false);}
  }
  return <section><h2>Simulate on devnet</h2><form onSubmit={simulate}><label>Serialized transaction (base64)<textarea required maxLength={1644} value={tx} onChange={e=>setTx(e.target.value)} /></label><button disabled={busy}>{busy?'Simulating…':'Run simulation'}</button></form>{result && <pre aria-live="polite">{JSON.stringify(result,null,2)}</pre>}</section>;
}
