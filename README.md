# orbit-executor

> The execution layer of [Orbit](https://github.com/Orbit-bridge) — transaction orchestration, bridge adapters, and cross-chain state tracking.

`orbit-executor` takes a route from `orbit-core` and **makes it happen safely**.  
It owns signing, submission, retry logic, and confirmation tracking.

---

## What it does

| Module | Responsibility |
|--------|---------------|
| `orchestrator/` | Sequences multi-step bridge flows, handles retries and failures |
| `adapters/` | Protocol-specific bridge integrations (LayerZero, Wormhole, Axelar, Stellar) |
| `tracker/` | Polls bridge status until destination finality |

---

## Bridge adapters

| Adapter | Chains |
|---------|--------|
| `LayerZeroAdapter` | Ethereum, Base, Arbitrum, Optimism, Polygon, Avalanche, BSC |
| `WormholeAdapter` | Ethereum, Base, Polygon, Avalanche, Solana, **Stellar** |
| `AxelarAdapter` | Ethereum, Base, Arbitrum, Optimism, Polygon, Avalanche |
| `StellarNativeAdapter` | Stellar ↔ Ethereum |

---

## Usage

```ts
import { Executor } from '@orbit-bridge/executor';

const executor = new Executor();

// route comes from orbit-core
const state = await executor.execute({
  route,
  signerAddress: '0xYourWallet',
});

console.log(state.executionId); // track this

// poll status
const current = executor.getState(state.executionId);
console.log(current?.status); // 'bridging' | 'completed' | ...
```

---

## Execution state machine

```
pending → signing → submitted → confirming → bridging → finalizing → completed
                                                                    ↘ failed → refunded
```

---

## Design rules

- **Stateless where possible** — each step is idempotent
- **Event-driven** — long-running confirmations are polled, not blocked
- **No wallet custody** — executor builds and returns unsigned tx payloads; signing happens externally

---

## Development

```bash
npm install
npm run build
npm test
```

---

## Adding a new bridge adapter

1. Create `src/adapters/<protocol>/index.ts`
2. Extend `BaseAdapter`
3. Implement `estimateFee`, `buildTransaction`, `trackTransaction`
4. Register in `src/adapters/index.ts`
