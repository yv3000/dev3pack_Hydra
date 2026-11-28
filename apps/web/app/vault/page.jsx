import VaultDashboard from './VaultDashboard';

export default function VaultPage() {
  return (
    <>
      <small>DEVNET GUARDIAN &amp; VAULT RECOVERY</small>
      <h1>Safe Vault &amp; Guardian Console</h1>
      <p>
        Inspect your on-chain Shield and Safe Vault PDAs, trigger emergency SOL rescue, request timelocked
        withdrawals, or sign as the Guardian wallet to approve recovery and unfreeze a compromised shield.
      </p>
      <VaultDashboard />
    </>
  );
}
