import { BaseAdapter } from '../base.js';
import type {
  Chain, FeeEstimateParams, BuildTxParams, TrackParams,
  FeeEstimate, TransactionPayload, BridgeStatus,
} from '../../types/index.js';

export class AxelarAdapter extends BaseAdapter {
  readonly protocol = 'axelar' as const;
  readonly supportedChains: Chain[] = [
    'ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'avalanche',
  ];

  async estimateFee(params: FeeEstimateParams): Promise<FeeEstimate> {
    this.requireChains(params.fromChain, params.toChain);
    // TODO: call Axelar Gas Service estimateGasFee
    return {
      protocol:             'axelar',
      fromChain:            params.fromChain,
      toChain:              params.toChain,
      gasFeeUSD:            '3.20',
      bridgeFeeUSD:         (parseFloat(params.amount) * 0.0015).toFixed(4),
      slippagePercent:      '0.150',
      toAmount:             params.amount,
      estimatedTimeSeconds: 180,
      expiresAt:            Date.now() + 30_000,
    };
  }

  async buildTransaction(params: BuildTxParams): Promise<TransactionPayload> {
    this.requireChains(params.fromChain, params.toChain);
    // TODO: build callContractWithToken via @axelar-network/axelarjs-sdk
    return { type: 'evm', to: '0x0', data: '0x', value: '0' };
  }

  async trackTransaction(params: TrackParams): Promise<BridgeStatus> {
    // TODO: poll Axelar GM API
    return { status: 'pending' };
  }
}
