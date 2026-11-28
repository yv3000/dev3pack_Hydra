import {Connection, Transaction, VersionedTransaction, PublicKey, SystemProgram} from '@solana/web3.js';
import {TOKEN_PROGRAM_ID} from '@solana/spl-token';
import {evaluate} from './rules.mjs';

const conn = new Connection(process.env.HELIUS_RPC_URL || 'https://api.devnet.solana.com', 'confirmed');
export function decodeTransaction(base64) {
  const raw=Buffer.from(base64,'base64');
  try {
    const tx=VersionedTransaction.deserialize(raw), message=tx.message;
    return {signer:message.staticAccountKeys[0].toBase58(), signatures:tx.signatures.length,
      instructions:message.compiledInstructions.map(ix=>({program:message.staticAccountKeys[ix.programIdIndex],keys:ix.accountKeyIndexes.map(i=>message.staticAccountKeys[i]),data:Buffer.from(ix.data)}))};
  } catch {
    const tx=Transaction.from(raw), message=tx.compileMessage();
    return {signer:message.accountKeys[0].toBase58(),signatures:tx.signatures.filter(Boolean).length,
      instructions:tx.instructions.map(ix=>({program:new PublicKey(ix.programId),keys:ix.keys.map(k=>new PublicKey(k.pubkey)),data:Buffer.from(ix.data)}))};
  }
}
export async function scanTransaction(base64) {
  const d=decodeTransaction(base64), hits=[], signer=new PublicKey(d.signer);
  const f={authorityChanged:false,approval:null,assigned:false,closeRentElsewhere:false,debitedAccounts:0,unknownProgram:false,reported:false,foreignNonce:false,freeReward:false,outflow:'0',balance:'0',dailyLimit:String(process.env.DEFAULT_DAILY_LIMIT_LAMPORTS||'1000000000')};
  for(const ix of d.instructions){
    if(ix.program.equals(SystemProgram.programId)&&ix.data[0]===1&&ix.keys[0]?.equals(signer)) f.assigned=true;
    if(ix.program.equals(TOKEN_PROGRAM_ID)){
      const tag=ix.data[0];
      if(tag===6||tag===13) f.approval={amount:(tag===6?ix.data.readBigUInt64LE(1):ix.data.readBigUInt64LE(1)).toString(),balance:'0',allowed:false};
      if(tag===4||tag===10) f.authorityChanged=true;
      if(tag===9&&ix.keys[0]?.equals(signer)) f.closeRentElsewhere=true;
    }
  }
  let sim;
  try { sim=await conn.simulateTransaction(VersionedTransaction.deserialize(Buffer.from(base64,'base64')),{sigVerify:false,replaceRecentBlockhash:true,innerInstructions:true}); }
  catch { sim=await conn.simulateTransaction(Transaction.from(Buffer.from(base64,'base64')),{sigVerify:false,replaceRecentBlockhash:true,innerInstructions:true}); }
  if(sim.value.err) return {level:'SIMULATION_FAILED',hits,signer:d.signer,simulationError:sim.value.err,logs:sim.value.logs??[]};
  const result=evaluate(f);
  return {...result,signer:d.signer,simulation:{slot:sim.context.slot,logs:sim.value.logs??[],unitsConsumed:sim.value.unitsConsumed??null},
    decoded:{instructionCount:d.instructions.length,programs:[...new Set(d.instructions.map(i=>i.program.toBase58()))],requestsSignatureApproval:d.signatures===0}};
}
