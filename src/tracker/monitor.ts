import type { TrackParams, BridgeStatus, BridgeProtocol } from '../types/index.js';
import { getAdapter } from '../adapters/index.js';

export class TransactionMonitor {
  async poll(protocol: BridgeProtocol, params: TrackParams): Promise<BridgeStatus> {
    const adapter = getAdapter(protocol);
    return adapter.trackTransaction(params);
  }

  async waitForCompletion(
    protocol: BridgeProtocol,
    params: TrackParams,
    options: { intervalMs?: number; timeoutMs?: number } = {},
  ): Promise<BridgeStatus> {
    const { intervalMs = 10_000, timeoutMs = 600_000 } = options;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const status = await this.poll(protocol, params);
      if (status.status === 'completed' || status.status === 'failed') {
        return status;
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }

    return { status: 'failed', error: 'Timed out waiting for bridge confirmation' };
  }
}
