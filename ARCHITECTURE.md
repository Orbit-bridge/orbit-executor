# orbit-executor — Execution Engine Architecture

> This document covers the internal design of `orbit-executor`. For the full system architecture, see [`orbit-api/ARCHITECTURE.md`](https://github.com/Orbit-bridge/orbit-api/blob/main/ARCHITECTURE.md).

---

## 1. Role in the System

`orbit-executor` is the **hands** of Orbit. It takes a `Route` from `orbit-core` and makes it happen safely.

Its responsibilities:
- Build the exact transaction payloads needed for each bridge step
- Manage ERC20 approvals before bridge calls
- Simulate transactions before submission to catch reverts
- Track cross-chain confirmation through to destination finality
- Retry stuck EVM transactions with gas replacement
- Detect bridge refunds and update state accordingly

What it does **not** do:
- Hold private keys
- Sign transactions
- Submit transactions to the chain (the caller does this)
- Make routing decisions (that is `orbit-core`'s job)

---

## 2. Module Structure

```
src/
├── types/          → ExecutionState, BridgeAdapter, TransactionPayload, etc.
├── adapters/       → One adapter per bridge protocol
│   ├── base.ts          → Abstract BaseAdapter class
│   ├── layerzero/       → LayerZero OFT adapter
│   ├── wormhole/        → Wormhole NTT adapter (EVM ↔ Stellar)
│   ├── cctp/            → Circle CCTP adapter (USDC, zero slippage)
│   ├── axelar/          → Axelar GMP adapter
│   ├── stargate/        → Stargate V2 pool adapter
│   ├── stellar/         → Stellar native adapter (SDEX, PathPayment)
│   └── index.ts         → Registry: getAdapter(protocol), listAdapters()
├── orchestrator/   → Execution lifecycle
│   ├── executor.ts      → Executor class (main entry point)
│   └── tx-watcher.ts    → TxWatcher (confirmation + gas replacement)
├── tracker/        → Cross-chain completion tracking
│   ├── monitor.ts       → TransactionMonitor (polling fallback)
│   ├── event-listener.ts → WebSocket event subscriptions (primary)
│   └── refund-detector.ts → Automatic refund detection
├── wallet/         → Pre-submission checks
│   └── approval-manager.ts → ERC20 allowance checking + approval building
├── simulator/      → Pre-submission safety
│   └── tx-simulator.ts  → eth_call simulation, revert decoding
├── db/             → Execution state persistence
│   ├── schema.ts        → Drizzle schema (executions + execution_steps tables)
│   └── repository.ts    → ExecutionRepository (CRUD operations)
└── index.ts        → Public exports
```

---

## 3. Execution State Machine

Every transfer begins as `pending` and progresses through states. Only forward transitions are valid (no cycling back).

```
                    ┌─────────┐
                    │ pending │  ← ExecutionState created, persisted
                    └────┬────┘
                         │
                    ┌────▼────┐
                    │ signing │  ← Building unsigned tx payloads
                    └────┬────┘
                         │ payloads returned to client for wallet signing
                    ┌────▼─────────┐
                    │  submitted   │  ← Client has signed + broadcast to chain
                    └────┬─────────┘
                         │
                    ┌────▼──────────┐
                    │  confirming   │  ← Waiting for source chain confirmation
                    └────┬──────────┘
                         │ source tx confirmed
                    ┌────▼──────────┐
                    │   bridging    │  ← Cross-chain message in flight
                    └────┬──────────┘
                         │ destination tx detected
                    ┌────▼──────────┐
                    │  finalizing   │  ← Destination tx confirming
                    └────┬──────────┘
                         │
              ┌──────────▼──────────┐
              │                     │
         ┌────▼────┐           ┌────▼────┐
         │completed│           │  failed │
         └─────────┘           └────┬────┘
                                    │ bridge protocol refunds source
                               ┌────▼────┐
                               │refunded │
                               └─────────┘
```

Transitions are persisted to SQLite on every change. The state at any point in time is authoritative — if the process restarts mid-execution, the executor reads the last persisted state and resumes from there.

### Per-step state

Each `RouteStep` tracks its own execution independently:

```ts
interface StepExecution {
  stepId:      number;
  status:      ExecutionStatus;
  srcTxHash?:  string;    // source chain tx
  dstTxHash?:  string;    // destination chain tx
  error?:      string;
  startedAt?:  number;
  completedAt?: number;
}
```

Multi-step routes (indirect paths with a hub chain) execute sequentially — step 2 does not begin until step 1 is `completed`.

---

## 4. Bridge Adapter Pattern

Every bridge protocol implements the `BridgeAdapter` interface:

```ts
interface BridgeAdapter {
  readonly protocol:       BridgeProtocol;
  readonly supportedChains: Chain[];

  estimateFee(params: FeeEstimateParams):   Promise<FeeEstimate>;
  buildTransaction(params: BuildTxParams):  Promise<TransactionPayload>;
  trackTransaction(params: TrackParams):    Promise<BridgeStatus>;
}
```

### `estimateFee()`

Returns a quoted cost for the transfer — gas, bridge fee, slippage, estimated time — with an `expiresAt` timestamp. This is called during the quote phase by `orbit-core`'s `PricingEngine` via the adapter's fee model.

### `buildTransaction()`

Returns the unsigned transaction payload(s) needed to execute one bridge step. This is the most protocol-specific method — each bridge has its own contract ABI, calldata structure, and fee attachment requirements.

Returns a `TransactionPayload`:

```ts
// EVM chain
{ type: 'evm', to: '0x...', data: '0x...', value: '0' }

// Stellar
{ type: 'stellar', stellarXdr: 'AAAAAQAAAA...' }  // unsigned XDR envelope

// Solana (future)
{ type: 'solana', transaction: '...' }
```

### `trackTransaction()`

Given a source chain tx hash, returns the current bridge status. Implementations poll their respective explorer APIs (LayerZero Scan, Wormhole Guardian, Horizon, etc.).

---

## 5. Adapter Reference

### WormholeAdapter (most important)

The only production-grade EVM ↔ Stellar bridge. Uses Wormhole's NTT (Native Token Transfer) protocol.

**Flow:**
1. Source: `transferTokens()` on Wormhole Token Bridge contract → emits VAA (Verifiable Action Approval)
2. Guardian network (19 validators) attest the VAA — typically 15–30s
3. Destination: `completeTransfer()` on destination chain using the signed VAA

For Stellar destination:
- Step 3 is a Stellar `SubmitTransaction` with the signed VAA as a Soroban contract call
- The `TransactionPayload` for this step has `type: 'stellar'` and contains XDR

**Tracking:** Poll `https://api.wormholescan.io/api/v1/transactions/{hash}` for VAA status.

---

### CctpAdapter (zero-slippage USDC)

Circle's Cross-Chain Transfer Protocol burns USDC on source and mints canonical USDC on destination — no bridge contract, no liquidity pool, 1:1 transfer.

**Flow:**
1. `TokenMessenger.depositForBurn()` on source chain
2. Wait for Circle attestation at `https://iris-api.circle.com/v1/attestations/{messageHash}`
3. `MessageTransmitter.receiveMessage()` on destination chain using attestation

Fee: gas only. `bridgeFeeUSD: '0'`, `slippagePercent: '0'` always.

Note: CCTP does not support Stellar yet. For USDC transfers to Stellar, use Wormhole NTT.

---

### StellarNativeAdapter

Handles intra-Stellar operations and direct Stellar ↔ Ethereum paths.

**For SDEX path payments (intra-Stellar):**
Builds a `PathPaymentStrictSend` XDR using `@stellar/stellar-sdk`:
```ts
new StellarSdk.TransactionBuilder(account)
  .addOperation(StellarSdk.Operation.pathPaymentStrictSend({
    sendAsset:   sourceAsset,
    sendAmount:  amount,
    destination: recipientAddress,
    destAsset:   destinationAsset,
    destMin:     minDestAmount,  // slippage applied
    path:        intermediateAssets,
  }))
  .setTimeout(300)  // 5-minute expiry
  .build()
```

**Finality:** Stellar transactions are final within one ledger (~5 seconds). There is no confirmation wait — if the transaction is accepted, it is final.

**Tracking:** Poll `https://horizon.stellar.org/transactions/{hash}` once — success or failure is immediate.

---

### LayerZeroAdapter

Handles OFT (Omnichain Fungible Token) transfers across all major EVM chains.

**Flow:**
1. `OFT.send()` with `SendParam` struct — wraps token, sends cross-chain message
2. LayerZero DVN (Decentralised Verifier Network) validates the message
3. Destination `OFT.lzReceive()` called automatically

**Fee:** Native gas fee on source chain + small LayerZero messaging fee (in native token). `estimateFee()` calls `OFT.quoteSend()` for exact amount.

**Tracking:** `https://api.layerzero-scan.com/tx/{hash}`

---

### StargateAdapter

Stargate V2 uses LayerZero messaging under the hood but operates on liquidity pools rather than mint/burn. More liquid than raw OFT for large amounts.

**Flow:**
1. `StargatePool.send()` — deducts from source pool, credits destination pool
2. LayerZero message carries the credit instruction

**Fee:** Pool spread (6 bps) + gas. Large transfers may have price impact.

---

### AxelarAdapter

Uses Axelar's General Message Passing (GMP) for token + data transfers.

**Flow:**
1. `AxelarGateway.sendToken()` on source chain
2. Axelar validator set relays to destination
3. `AxelarGateway.executeWithToken()` on destination

---

## 6. Pre-Submission Safety

### ApprovalManager

Before any EVM bridge call, `ApprovalManager` checks whether the bridge contract has sufficient allowance to pull tokens from the user's address:

```
checkAllowance(token, owner, spender, chain)
  → eth_call allowance(owner, spender) → bigint
  → if allowance < transferAmount:
      → buildApproval() → TransactionPayload (approve or permit2)
      → prepend to step's payload list
```

Native assets (ETH on Ethereum, MATIC on Polygon) bypass this entirely.

**Permit2 support:** If the bridge supports Uniswap's Permit2, `ApprovalManager` builds a typed-data signature request instead of an on-chain `approve()` call — saving gas and reducing approval surface.

### TxSimulator

Before submitting any EVM transaction, `TxSimulator` runs `eth_call` with the exact payload:

```
simulate(payload, from, chain)
  → eth_call { to, data, value, from }
  → success: { success: true, gasUsed }
  → revert: { success: false, revertReason }
      → parse ABI-encoded revert reason
      → map to human-readable error
      → throw SimulationRevertError (no submission)
```

Known revert codes and their messages:

| Revert | Message shown to user |
|--------|----------------------|
| `ERC20InsufficientAllowance` | Token approval required |
| `SlippageExceeded` | Price moved — refresh your quote |
| `BridgePaused` | Bridge temporarily paused |
| `InsufficientFunds` | Insufficient balance |

---

## 7. Confirmation and Retry

### TxWatcher

After submission, `TxWatcher.waitForConfirmation()` polls `eth_getTransactionReceipt` every 5s.

If no receipt after `STUCK_THRESHOLD_MS` (default: 60s):
1. Build a replacement transaction — same nonce, `maxFeePerGas` bumped +20% (EIP-1559 minimum replacement requirement)
2. Submit replacement, wait again
3. Repeat up to 3 times (+50%, +100% bumps)
4. After 3 failed replacements: step status → `'failed'`, error logged

Stellar transactions have no stuck-transaction problem — they are accepted or rejected within one ledger.

### BridgeEventListener

Rather than polling, `BridgeEventListener` subscribes to destination chain events via WebSocket RPC:

```
eth_subscribe('logs', {
  address: [bridgeContractAddress],
  topics:  [eventSignatureHash, ...indexed args]
})
```

Supported event signatures:
- LayerZero v2: `OFTReceived(bytes32,uint32,address,uint256,uint256)`
- CCTP: `MintAndWithdraw(address,uint256,address)`
- Wormhole: `TransferRedeemed(uint16,bytes32,uint64)`

On WebSocket disconnect, automatically falls back to `TransactionMonitor` polling.

### RefundDetector

Monitors bridge-specific APIs and source chain events for refund activity up to 7 days after execution:

- Wormhole: poll Wormholescan for failed delivery + refund status
- CCTP: watch for attestation expiry (rare)
- Stellar: watch Horizon for failed PathPayment returning funds to sender

On refund detected: `ExecutionState.status → 'refunded'`, `refundTxHash` stored on `StepExecution`, `refund_detected` event emitted for webhook delivery.

---

## 8. Persistence

### ExecutionRepository (SQLite via Drizzle ORM)

```sql
executions (
  execution_id    TEXT PRIMARY KEY,
  route_id        TEXT,
  status          TEXT,
  from_chain      TEXT,
  to_chain        TEXT,
  from_asset      TEXT,
  to_asset        TEXT,
  from_amount     TEXT,
  to_amount       TEXT,
  signer_address  TEXT,
  started_at      INTEGER,
  updated_at      INTEGER,
  completed_at    INTEGER,
  error           TEXT
)

execution_steps (
  execution_id    TEXT REFERENCES executions,
  step_id         INTEGER,
  status          TEXT,
  src_tx_hash     TEXT,
  dst_tx_hash     TEXT,
  error           TEXT,
  started_at      INTEGER,
  completed_at    INTEGER,
  PRIMARY KEY (execution_id, step_id)
)
```

All state transitions call `repository.updateStatus()` or `repository.updateStep()` before returning. On restart, the executor can recover all in-flight executions and resume tracking.

DB file path is configurable via `DB_PATH` env var (default: `./orbit.db`).

---

## 9. Non-Custodial Contract

The most important architectural constraint in this package:

**`orbit-executor` returns `TransactionPayload` objects. It never calls `eth_sendRawTransaction` or `submitTransaction` (Stellar). The caller is always responsible for signing and submission.**

This means:
- No Orbit-controlled private keys exist anywhere in this codebase
- A compromised `orbit-executor` process cannot move funds
- Users can inspect unsigned payloads before signing
- Any wallet (MetaMask, Freighter, hardware wallet, raw keypair) can be used

The `Executor.runSteps()` flow makes this concrete: it calls `adapter.buildTransaction()`, stores the payload in `ExecutionState`, and then waits. The next state transition (from `'signing'` to `'submitted'`) only happens when the caller reports that they have submitted the signed transaction to the chain.

---

## 10. Adding a New Bridge Adapter

1. Create `src/adapters/<protocol>/index.ts`
2. Extend `BaseAdapter`
3. Implement `estimateFee()`, `buildTransaction()`, `trackTransaction()`
4. Declare `readonly protocol` and `readonly supportedChains`
5. Register in `src/adapters/index.ts` adapters array
6. Add to `PROTOCOL_CHAIN_SUPPORT` in `orbit-core/src/routes/discovery.ts`
7. Add fee model to `FeeCalculator` in `orbit-core/src/pricing/fees.ts`
8. Write unit tests (mock external calls) and integration tests (Anvil fork)

The adapter is the only thing that needs to change when adding a new bridge. The orchestrator, state machine, and tracking infrastructure work automatically.
