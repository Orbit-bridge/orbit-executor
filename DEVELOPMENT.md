# orbit-executor — Development Guide

---

## Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | ≥ 20 | Runtime |
| npm | ≥ 10 | Package management |
| Anvil (optional) | any | Mainnet fork for integration tests |
| Foundry (optional) | any | Installs Anvil: `curl -L https://foundry.paradigm.xyz | bash` |

---

## Setup

```bash
git clone https://github.com/Orbit-bridge/orbit-executor
cd orbit-executor
npm install
npm run build
```

---

## Development Workflow

`orbit-executor` is a library. Development is test-driven:

```bash
# Unit tests (no network, all adapters mocked)
npm test

# Build
npm run build

# Watch build (for local linking with orbit-api)
npm run dev
```

---

## Linking for Local Development

```bash
# In orbit-executor root:
npm link

# In orbit-api root:
npm link @orbit-bridge/executor

# Run watch build
npm run dev
```

---

## Testing

### Unit tests

```bash
npm test
```

Unit tests mock all external dependencies — no RPC nodes, no Horizon, no bridge APIs. Tests assert that:
- Adapters return correctly structured `TransactionPayload` objects
- `Executor` state machine transitions are correct
- `ApprovalManager` prepends approval txs when allowance is insufficient
- `TxSimulator` throws `SimulationRevertError` on `eth_call` revert
- `TxWatcher` bumps gas by ≥20% on replacement

### Integration tests (Anvil fork)

Requires Foundry/Anvil installed and a Base mainnet RPC URL:

```bash
BASE_MAINNET_RPC=https://mainnet.base.org \
ANVIL_FORK_BLOCK=25000000 \
npm run test:integration
```

Integration tests:
- Fork Base mainnet at a pinned block
- Simulate real bridge contract calls (Stargate, CCTP, LayerZero OFT)
- Impersonate whale wallets to test allowance checking
- Assert that `buildTransaction()` output passes `eth_call` simulation without reverting

Integration tests are intentionally slow (~30s each) and excluded from `npm test`. Run them before any PR that changes an adapter.

### Testnet tests (Stellar)

```bash
STELLAR_NETWORK=testnet \
STELLAR_SECRET_KEY=S... \
npm run test:stellar
```

Runs a real `StellarNativeAdapter.buildTransaction()` and submits it to Stellar testnet. Requires a funded testnet account.

---

## Test Structure

```
tests/
├── unit/
│   ├── adapters/
│   │   ├── layerzero.test.ts
│   │   ├── wormhole.test.ts
│   │   ├── cctp.test.ts
│   │   ├── axelar.test.ts
│   │   ├── stargate.test.ts
│   │   └── stellar.test.ts
│   ├── orchestrator/
│   │   ├── executor.test.ts
│   │   └── tx-watcher.test.ts
│   ├── tracker/
│   │   └── monitor.test.ts
│   └── wallet/
│       └── approval-manager.test.ts
├── integration/
│   ├── anvil-layerzero.test.ts
│   ├── anvil-cctp.test.ts
│   └── anvil-stargate.test.ts
└── fixtures/
    ├── routes.ts
    └── payloads.ts
```

---

## Adding a New Bridge Adapter

1. Create `src/adapters/<protocol>/index.ts`
2. Extend `BaseAdapter` (enforces the interface at compile time)
3. Implement `estimateFee()`, `buildTransaction()`, `trackTransaction()`
4. Declare `readonly protocol = '<protocol>' as const`
5. Declare `readonly supportedChains: Chain[] = [...]`
6. Register in `src/adapters/index.ts` adapters array
7. Export from `src/index.ts`
8. Write unit tests covering success path + common error cases
9. Write Anvil integration test if the protocol has EVM contracts

**Naming convention:** `<Protocol>Adapter` — e.g. `DeBridgeAdapter`, `HyperlaneAdapter`.

---

## Key npm Scripts

| Script | What it does |
|--------|-------------|
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run dev` | Watch build |
| `npm test` | Unit tests (watch) |
| `npm run test:run` | Unit tests (single run) |
| `npm run test:integration` | Anvil fork integration tests |
| `npm run test:stellar` | Stellar testnet tests |
| `npm run db:migrate` | Run Drizzle migrations (creates `orbit.db`) |
| `npm run lint` | ESLint on `src/` |
| `npm run clean` | Delete `dist/` |

---

## Design Constraints

- **Adapters are stateless** — no adapter stores state between calls. All state lives in `ExecutionRepository` via `Executor`.
- **`buildTransaction()` never submits** — returns `TransactionPayload` only. The caller submits.
- **Fail loudly** — throw typed errors rather than returning `null` or swallowing exceptions. `SimulationRevertError`, `BridgeAdapterError`, `UnsupportedChainError` etc.
- **All monetary values are `string`** — same as `orbit-core`, never `number` for amounts.
- **Adapter tests must not hit the real network** — use `vi.mock` for all RPC calls and bridge APIs. Integration tests are the only place real network calls are permitted.
