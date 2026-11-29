import SusSite from './SusSite';

export default function SusPage() {
  return (
    <>
      <div className="explain-box" style={{borderLeftColor: '#ffb4a2'}}>
        <span className="badge crit">TESTING PURPOSE ONLY</span>
        <strong>Simulated Suspicious Website for Hydra Demo.</strong> This page mimics a fake airdrop drainer to test
        Hydra pre-sign blocking. Never connect a real mainnet wallet with real funds.
      </div>
      <SusSite />
    </>
  );
}
