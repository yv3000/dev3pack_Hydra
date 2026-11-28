#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
provider=.keys/provider.json
rpc=https://api.devnet.solana.com
test -s "$provider" || { echo "Missing deploy wallet" >&2; exit 1; }
program=$(solana-keygen pubkey target/deploy/kavach-keypair.json)
anchor build
anchor test --skip-build --provider.cluster localnet
anchor deploy --provider.cluster devnet --provider.wallet "$provider"
solana -k "$provider" program show "$program" --url "$rpc"
python3 - "$program" <<'PY'
import pathlib, sys
program = sys.argv[1]
for filename, names in [
    ('.env', ['KAVACH_PROGRAM_ID', 'NEXT_PUBLIC_KAVACH_PROGRAM_ID']),
    ('apps/web/.env.local', ['NEXT_PUBLIC_KAVACH_PROGRAM_ID']),
    ('services/engine/.env', ['KAVACH_PROGRAM_ID']),
]:
    path = pathlib.Path(filename)
    lines = path.read_text().splitlines() if path.exists() else []
    lines = [line for line in lines if line.partition('=')[0] not in names]
    path.write_text('\n'.join(lines + [f'{name}={program}' for name in names]) + '\n')
readme = pathlib.Path('README.md')
section = '\n## Verified devnet deployment\n'
base = readme.read_text().partition(section)[0].rstrip()
readme.write_text(f'{base}\n{section}\n[{program}](https://explorer.solana.com/address/{program}?cluster=devnet)\n')
PY
