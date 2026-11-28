'use client';
import {useState} from 'react';
import {Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction, SYSVAR_INSTRUCTIONS_PUBKEY} from '@solana/web3.js';

const program = new PublicKey('FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm');
const rpc = new Connection('https://api.devnet.solana.com','confirmed');
const meta = (pubkey, isSigner=false, isWritable=false) => ({pubkey,isSigner,isWritable});
function u64(n) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0,BigInt(n),true);
  return bytes;
}
async function ix(name,keys,...args) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('global:'+name));
  const data = Uint8Array.from([...new Uint8Array(hash).slice(0,8),...args.flatMap(bytes=>Array.from(bytes))]);
  return new TransactionInstruction({programId:program,keys,data});
}
export default function GuardTrial() {
  const [guardian,setGuardian] = useState('');
  const [status,setStatus] = useState('');
  const [sig,setSig] = useState('');
  const [busy,setBusy] = useState(false);
  async function run(create) {
    setBusy(true); setSig(''); setStatus('Connecting to devnet…');
    try {
      const wallet = window.phantom?.solana ?? window.solflare;
      if (!wallet) throw Error('Open Phantom or Solflare and select devnet.');
      await wallet.connect();
      const owner = new PublicKey(wallet.publicKey);
      const [shield] = PublicKey.findProgramAddressSync([new TextEncoder().encode('shield'),owner.toBytes()],program);
      if (!(await rpc.getAccountInfo(program))?.executable) throw Error('Kavach is awaiting devnet deployment.');
      const tx = new Transaction();
      if (create) {
        const guardianKey = new PublicKey(guardian.trim());
        if (guardianKey.equals(owner)) throw Error('Enter a separate guardian wallet.');
        tx.add(await ix('init_shield',[meta(owner,true,true),meta(shield,false,true),meta(SystemProgram.programId)],guardianKey.toBytes(),u64(1000),u64(60)));
      } else {
        if (!await rpc.getAccountInfo(shield)) throw Error('Create your shield first.');
        const keys = [meta(owner,true,true),meta(shield,false,true),meta(SYSVAR_INSTRUCTIONS_PUBKEY)];
        const transfer = SystemProgram.transfer({fromPubkey:owner,toPubkey:shield,lamports:1});
        const preview = await rpc.simulateTransaction(new Transaction({feePayer:owner}).add(transfer));
        if (preview.value.err) throw Error('Devnet could not simulate the sample transfer.');
        tx.add(await ix('guard_begin',keys,u64(0),new Uint8Array(4)),transfer,await ix('guard_end',keys));
      }
      const latest = await rpc.getLatestBlockhash();
      tx.feePayer = owner;
      tx.recentBlockhash = latest.blockhash;
      const signed = await wallet.signTransaction(tx);
      const signature = await rpc.sendRawTransaction(signed.serialize(),{skipPreflight:!create});
      setSig(signature);
      const receipt = await rpc.confirmTransaction({...latest,signature},'confirmed');
      if (!receipt.value.err) {
        setStatus(create?'Shield created.':'Unexpected outcome: the guard allowed the transfer.');
      } else {
        const details = await rpc.getTransaction(signature,{commitment:'confirmed',maxSupportedTransactionVersion:0});
        setStatus(details?.meta?.logMessages?.some(s=>s.includes('KavachGuardTripped'))?'Guard tripped. The one-lamport transfer rolled back. The network fee still applies.':'Transaction failed. Inspect the Explorer receipt for the reason.');
      }
    } catch(error) { setStatus(error.message); }
    finally { setBusy(false); }
  }
  return <section><h2>Test the guard on devnet</h2><label>Guardian wallet address <input value={guardian} onChange={e=>setGuardian(e.target.value)}/></label><button disabled={busy} onClick={()=>run(true)}>Create shield</button><p>This trial simulates a one-lamport transfer to your shield, then signs it with a zero spending limit.</p><button disabled={busy} onClick={()=>run(false)}>Run guarded transfer</button><p role="status">{status}</p>{sig&&<a href={'https://explorer.solana.com/tx/'+sig+'?cluster=devnet'}>View devnet receipt</a>}</section>;
}
