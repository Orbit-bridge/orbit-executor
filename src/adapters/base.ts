import type { BridgeAdapter } from '../types/index.js';

export abstract class BaseAdapter implements BridgeAdapter {
  abstract readonly protocol: import('../types/index.js').BridgeProtocol;
  abstract readonly supportedChains: import('../types/index.js').Chain[];

  abstract estimateFee(
    params: import('../types/index.js').FeeEstimateParams,
  ): Promise<import('../types/index.js').FeeEstimate>;

  abstract buildTransaction(
    params: import('../types/index.js').BuildTxParams,
  ): Promise<import('../types/index.js').TransactionPayload>;

  abstract trackTransaction(
    params: import('../types/index.js').TrackParams,
  ): Promise<import('../types/index.js').BridgeStatus>;

  protected supports(chain: import('../types/index.js').Chain): boolean {
    return this.supportedChains.includes(chain);
  }

  protected requireChains(from: import('../types/index.js').Chain, to: import('../types/index.js').Chain): void {
    if (!this.supports(from) || !this.supports(to)) {
      throw new Error(`${this.protocol} does not support ${from} → ${to}`);
    }
  }
}
