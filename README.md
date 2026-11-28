# Kavach

Kavach is a three-layer wallet protection platform for Solana that helps everyday users avoid transaction drainers before signing, enforces spending and authority limits on-chain during execution, and provides one-tap emergency rescue to a guardian-protected Safe Vault.

Built during Dev3pack Global Hackathon (27–29 Nov 2026) by Team Minus Zero (Mumbai).

## Links

- **Live Web App**: https://dev3pack-kavach.vercel.app
  - **3-Layer Devnet Demo**: https://dev3pack-kavach.vercel.app/evil
  - **Safe Sign Inspector (5 Tx Presets + Raw Base64)**: https://dev3pack-kavach.vercel.app/safe-sign
  - **Guardian & Safe Vault Console**: https://dev3pack-kavach.vercel.app/vault
  - **Threat Registry & R1–R11 Rulebook**: https://dev3pack-kavach.vercel.app/registry
- **Solana Devnet Program ID**: `FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm`
- **Devnet Explorer**: https://explorer.solana.com/address/FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm?cluster=devnet

## Architecture

```
Unsigned Tx ─▶ [1. Pre-Sign Rules (R1–R11) + Bilingual AI Explainer]
                    │
                    ├─▶ CRITICAL/HIGH ─▶ Blocked before Phantom signing + Report to Registry
                    │
                    ▼
               [2. On-Chain Guard (guard_begin / guard_end)]
                    │
                    ├─▶ Policy breach (SOL/SPL outflow, delegate, owner change)
                    │   ─▶ KavachGuardTripped atomic rollback on-chain
                    │
                    ▼
               [3. Guardian Safe Vault + PANIC Sweep (emergency_sweep)]
                    └─▶ Sweeps remaining SOL to PDA vault & freezes shield;
                        Guardian approves withdrawals or unfreezes
```

1. **Deterministic Pre-Sign Rules (`services/engine/src/solana.mjs`, `rules.mjs`) + AI Explainer (`explain.mjs`)**:
   - Decodes legacy and versioned transactions, fetches pre-state accounts, simulates with `innerInstructions` and pre/post account snapshots, and evaluates 11 deterministic rules (`R1`–`R11`): token authority changes, untrusted approvals, `SystemProgram.assign` takeover, close-rent theft, large SOL outflow, multi-token account debits, unknown programs, Supabase reported registry + Phantom blocklist (MIT), foreign durable nonce, Firecrawl-detected free-reward lures, and address-poisoning lookalike detection (matching first 6 + last 6 chars).
   - Gemini 2.5 Flash only translates/explains the already-decided verdict into plain English and Hindi (with a deterministic fallback if the API is unavailable) — it never overrides the rules engine.
2. **On-Chain Boundary Guard (`programs/kavach/src/lib.rs`)**:
   - `guard_begin` and `guard_end` bind the first and last instructions of a transaction via the Solana `instructions` sysvar. Even if a transaction passes off-chain simulation, any violation of SOL/token outflow limits, token delegation, or account ownership trips `KavachGuardTripped` and rolls back the transaction atomically.
3. **Guardian Safe Vault + PANIC (`emergency_sweep` & `/vault`)**:
   - `init_shield` pairs the user's wallet with a separate guardian wallet and a PDA Safe Vault (`["vault", owner]`). Calling `emergency_sweep` moves remaining SOL (minus rent reserve) into the vault and freezes the shield. Pending withdrawals require either guardian approval (`guardian_approve`) or an elapsed timelock while unfrozen.

## Prior art & how Kavach differs

- **Pre-sign scanners (e.g., Phantom Blowfish / Blockaid)** warn users in the wallet UI before signing, but cannot roll back a transaction once signed or recover funds afterward.
- **On-chain assertion guards (e.g., Lighthouse / TxShield)** enforce post-instruction balance assertions on-chain, without pairing them with a bilingual pre-sign rule explainer or a guardian-locked recovery vault.
- **Kavach** combines deterministic pre-sign rules + bilingual English/Hindi explanation, on-chain boundary guard rollback (`KavachGuardTripped`), and a guardian-protected vault with one-tap PANIC emergency sweep.

## Run locally

Install Node.js 22+ and pnpm 10:

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

- Open `http://localhost:3000/evil` for the 3-step devnet demo.
- Open `http://localhost:3000/safe-sign` to test the 5 real transaction presets or scan any base64 transaction.
- Open `http://localhost:3000/vault` to manage Shield, Safe Vault, timelocked withdrawals, and Guardian approvals.
- Open `http://localhost:3000/registry` to browse reported addresses, live scan telemetry, and the R1–R11 rulebook.

### Anchor localnet tests

```sh
anchor test --skip-build --provider.cluster localnet
```

## Verification

- **Engine unit tests (`pnpm test`)**: 26/26 passing across `rules.test.mjs`, `solana.test.mjs`, and `explain.test.mjs`.
- **Anchor localnet tests (`tests/kavach.ts`)**: 8/8 passing against `solana-test-validator` (shield init, bounded transfer, zero-allowance rollback, delegate approval rollback, token owner change rollback, `GuardEndMissing`, `emergency_sweep`, and full `request_withdraw` / `guardian_approve` / `execute_withdraw` / `cancel_withdraw` / `unfreeze` lifecycle).
- **Solana devnet**: Deployed and verified at `FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm`.
