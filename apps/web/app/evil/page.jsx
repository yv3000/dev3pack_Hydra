import GuardTrial from './GuardTrial';

export default function Demo() {
  return (
    <>
      <small>DEVNET LIVE DEMO · THREE-LAYER PROTECTION</small>
      <h1>Claim 500 KAV</h1>
      <p>
        Walk through all three layers of Kavach protection on Solana devnet: pre-sign deterministic blocking with
        bilingual explanation, on-chain boundary rollback via <code>guard_begin</code>/<code>guard_end</code>, and
        PANIC sweep to your guardian-protected Safe Vault.
      </p>
      <a className="action secondary" href="/safe-sign">
        Open Safe Sign Inspector →
      </a>
      <GuardTrial />
    </>
  );
}
