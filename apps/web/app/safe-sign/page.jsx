'use client';
import {useState} from 'react';
import {evaluate} from '@kavach/engine/rules';
import {runDummy} from './dummy.mjs';
const base={balance:'1000',outflow:'0',dailyLimit:'300'};
export default function SafeSign(){
 const [scenario,setScenario]=useState('airdrop'),[hi,setHi]=useState(false);
 const e=scenario==='airdrop'?{...base,approval:{amount:'18446744073709551615',balance:'1000'},freeReward:true,outflow:'1000'}:{...base,outflow:'10'};
 const [receipt,setReceipt]=useState(null); const result=evaluate(e);
 return <><small>SAFE SIGN · SIMULATED EXAMPLES</small><h1>Inspect permissions</h1><label>Transaction <select value={scenario} onChange={v=>{setScenario(v.target.value);setReceipt(null)}}><option value="airdrop">Claim 500 KAV</option><option value="payment">Small payment</option></select></label><button onClick={()=>setHi(!hi)}>{hi?'English':'Hindi'}</button><section aria-live="polite"><small>RULE VERDICT</small><h2>{result.level==='CRITICAL'?'Block transaction':'No rule matched'}</h2><p>Outgoing mock USDC <b>{e.outflow}</b></p>{result.hits.map(h=><p key={h.id}><b>{h.id}</b> {hi?h.message_hi:h.message_en}</p>)}</section><section><h2>Dummy wallet</h2><p>Starting balance: 1,000 mock USDC</p><button onClick={()=>setReceipt(runDummy(e))}>Run local trial</button>{receipt && <p role="status">{receipt.status} · Final balance: {receipt.balance} mock USDC</p>}</section></>
}
