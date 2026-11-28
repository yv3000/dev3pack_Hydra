import RegistryClient from './RegistryClient';

export default function RegistryPage() {
  return (
    <>
      <small>COMMUNITY THREAT INTELLIGENCE &amp; RULEBOOK</small>
      <h1>Kavach Threat Registry</h1>
      <p>
        Browse reported Solana addresses, live scan telemetry, and the complete deterministic R1–R11 protection
        rulebook powering pre-sign blocking.
      </p>
      <RegistryClient />
    </>
  );
}
