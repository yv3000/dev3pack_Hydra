# Kavach

Kavach helps Solana wallet users inspect spending permissions before signing. The local web demo includes a bilingual rule inspector, an educational mock airdrop and a read-only devnet transaction simulator.

Built during Dev3pack Global Hackathon 27–29 Nov 2026 by Team Minus Zero (Mumbai).

## Run locally

Install Node.js 22 and pnpm 10. From the repository root run:

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

Open http://localhost:3000/safe-sign. Compare the claim with a small payment and switch the rule explanations to Hindi. Paste a serialized transaction to request raw simulation logs from the public Solana devnet endpoint. This endpoint does not broadcast transactions. A successful simulation alone gives no safety verdict.

## Implementation status

The engine applies ten deterministic rules to normalized evidence. The interactive examples supply fixtures. Connecting live transaction decoding and balance differences to these rules is pending.

The Rust source includes shield initialization, paired transaction guard instructions, SPL Token account snapshots, SOL rescue to an owner-derived vault, withdrawal requests, cancellation, timelock and guardian approval. The instructions sysvar binds the first guard instruction to a final guard instruction for the same signer. Only accounts supplied to the guard are inspected. Transactions signed elsewhere require a separate monitoring and rescue service.

The Anchor program is unverified. The source program address is a development placeholder. No verified deployment or hackathon submission links are available. Wallet signing, automated rescue, token vault transfers, registry reporting and hosted integrations are pending. The SQL migration defines the initial storage schema with RLS.

## Verification

The Node tests exercise R1–R10 and integer boundaries. Validator integration tests, real wallet flows and devnet deployment are pending. Use only test funds.
