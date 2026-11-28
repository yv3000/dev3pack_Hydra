const MAX = (1n << 64n) - 1n;
function amount(value) {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value) || BigInt(value) > MAX) throw Error('Expected an unsigned 64-bit integer string');
  return BigInt(value);
}

// Input is normalized simulation evidence. Missing evidence must never yield a safe verdict.
export function evaluate(e) {
  const hits = [];
  const add = (id, severity, en, hi) => hits.push({id,severity,message_en:en,message_hi:hi});
  const delta = amount(e.outflow), balance = amount(e.balance);
  if (e.authorityChanged) add('R1','CRITICAL','Token account authority changes','Token account ka control badlega');
  if (e.approval && !e.approval.allowed) {
    const cap = amount(e.approval.amount);
    add('R2', cap*10n >= MAX*9n || cap >= amount(e.approval.balance) ? 'CRITICAL':'HIGH','An untrusted delegate can spend tokens','Anjaan delegate aapke token kharch kar sakta hai');
  }
  if (e.assigned) add('R3','CRITICAL','Wallet program ownership changes','Wallet ka control badlega');
  if (e.closeRentElsewhere) add('R4','HIGH','Account rent goes to another wallet','Rent doosre wallet ko milega');
  if (delta*10n > balance*3n || delta > amount(e.dailyLimit)) add('R5','HIGH','Large outgoing transfer','Badi rakam bahar jayegi');
  if (e.debitedAccounts >= 3) add('R6','HIGH','Multiple token accounts lose funds','Kai token accounts se paise jayenge');
  if (e.unknownProgram) add('R7','MEDIUM','Unrecognized program','Anjaan program');
  if (e.reported) add('R8','CRITICAL','Reported destination or program','Registry mein report hai');
  if (e.foreignNonce) add('R9','HIGH','Another wallet controls the nonce','Nonce doosre wallet ke control mein hai');
  if (e.freeReward && delta > 0n) add('R10','HIGH','Free reward claim includes an outflow','Free reward ke naam par paise jayenge');
  if (e.lookalike) add('R11','HIGH','Lookalike address detected (possible address poisoning)','Milta-julta nakli address pakda gaya (address poisoning ka khatra)');
  const level = ['CRITICAL','HIGH','MEDIUM'].find(s=>hits.some(h=>h.severity===s)) ?? 'NO_MATCH';
  return {level,hits};
}
