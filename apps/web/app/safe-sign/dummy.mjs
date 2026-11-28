import {evaluate} from '@kavach/engine/rules';
export function runDummy(evidence) {
  const verdict = evaluate(evidence);
  const blocked = verdict.level !== 'NO_MATCH';
  const balance = BigInt(evidence.balance);
  return {
    status: blocked ? 'Blocked' : 'Payment simulated',
    balance: String(blocked ? balance : balance - BigInt(evidence.outflow))
  };
}
