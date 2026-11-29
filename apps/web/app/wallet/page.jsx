import DemoWallet from './DemoWallet';

export default function WalletPage() {
  return (
    <>
      <small>SIMULATED TESTING WALLET · NO REAL FUNDS</small>
      <h1>Testing Wallet Sandbox</h1>
      <p>
        Built for testing and hackathon demos without installing a browser wallet extension. All balances and on-chain
        actions here are simulated locally, while transaction scanning calls the live Hydra rules engine.
      </p>
      <DemoWallet />
    </>
  );
}
