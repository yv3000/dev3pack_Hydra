import {PROGRAM_ID, explorerUrl} from '../lib/kavach.mjs';

export default function Home() {
  return (
    <>
      <small>SOLANA DEVNET · THREE-LAYER WALLET PROTECTION</small>
      <h1>Stop drainers before signing, on-chain, and in emergencies.</h1>
      <p>
        Kavach protects Solana wallets across three stages: deterministic pre-sign inspection with plain English &amp;
        Hindi explanations, atomic on-chain rollback via <code>guard_begin</code>/<code>guard_end</code>, and a
        guardian-locked Safe Vault with one-tap PANIC rescue.
      </p>
      <div className="row">
        <a className="action" href="/evil">
          Launch 3-Layer Devnet Demo →
        </a>
        <a className="action secondary" href="/safe-sign">
          Safe Sign Inspector
        </a>
        <a className="action secondary" href="/vault">
          Guardian Vault Console
        </a>
        <a className="action secondary" href="/registry">
          Threat Registry
        </a>
      </div>
      <p className="mono" style={{marginTop: 14}}>
        Devnet Program:{' '}
        <a href={explorerUrl('address', PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer">
          {PROGRAM_ID.toBase58()}
        </a>
      </p>

      <section>
        <h2>Three-Layer Defense Architecture</h2>
        <div className="grid">
          <div className="card">
            <span className="badge crit">LAYER 1 · PRE-SIGN</span>
            <h3>R1–R11 Rules + Bilingual AI</h3>
            <p>
              Simulates pre/post balances and inner instructions, detects address poisoning (R11), Phantom blocklist
              sites, foreign nonces, and token hijacks. Gemini explains the verdict in English &amp; Hindi without ever
              overriding the rules.
            </p>
          </div>
          <div className="card">
            <span className="badge ok">LAYER 2 · ON-CHAIN</span>
            <h3>Atomic Boundary Guard</h3>
            <p>
              Anchor program binds <code>guard_begin</code> and <code>guard_end</code> via the{' '}
              <code>instructions</code> sysvar. Even if a tx passes simulation, violating outflow or authority limits
              trips <code>KavachGuardTripped</code> and rolls it back.
            </p>
          </div>
          <div className="card">
            <span className="badge crit">LAYER 3 · RECOVERY</span>
            <h3>PANIC Sweep &amp; Guardian Vault</h3>
            <p>
              One-tap <code>emergency_sweep</code> moves remaining SOL into a PDA Safe Vault and freezes the shield
              until a separate Guardian wallet approves recovery or the timelock expires.
            </p>
          </div>
        </div>
      </section>

      <section>
        <h2>Prior Art &amp; How Kavach Differs</h2>
        <table>
          <thead>
            <tr>
              <th>Capability</th>
              <th>Warn-Only Scanners (Phantom / Blockaid)</th>
              <th>Assertion Guards (Lighthouse / TxShield)</th>
              <th>Kavach</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Deterministic pre-sign rules + EN/HI explanation</td>
              <td>Warnings only (English-centric)</td>
              <td>No</td>
              <td>Yes (R1–R11 + Gemini EN/HI + fallback)</td>
            </tr>
            <tr>
              <td>On-chain rollback when simulation is bypassed</td>
              <td>No</td>
              <td>Yes (assertions)</td>
              <td>Yes (guard_begin / guard_end sysvar binding)</td>
            </tr>
            <tr>
              <td>Guardian-protected Safe Vault + PANIC sweep</td>
              <td>No</td>
              <td>No</td>
              <td>Yes (emergency_sweep + timelock/guardian)</td>
            </tr>
          </tbody>
        </table>
      </section>
    </>
  );
}
