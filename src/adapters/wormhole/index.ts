import { BaseAdapter } from '../base.js';
import type {
  Chain, FeeEstimateParams, BuildTxParams, TrackParams,
  FeeEstimate, TransactionPayload, BridgeStatus,
} from '../../types/index.js';

export class WormholeAdapter extends BaseAdapter {
  readonly protocol = 'wormhole' as const;
  readonly supportedChains: Chain[] = [
    'ethereum', 'base', 'arbitrum', 'polygon', 'avalanche', 'solana', 'stellar',
  ];

  async estimateFee(params: FeeEstimateParams): Promise<FeeEstimate> {
    this.requireChains(params.fromChain, params.toChain);
    // TODO: integrate @wormhole-foundation/sdk for live fee quote
    return {
      protocol:             'wormhole',
      fromChain:            params.fromChain,
      toChain:              params.toChain,
      gasFeeUSD:            '1.80',
      bridgeFeeUSD:         (parseFloat(params.amount) * 0.0008).toFixed(4),
      slippagePercent:      '0.080',
      toAmount:             params.amount,
      estimatedTimeSeconds: 120,
      expiresAt:            Date.now() + 30_000,
    };
  }

  async buildTransaction(params: BuildTxParams): Promise<TransactionPayload> {
    this.requireChains(params.fromChain, params.toChain);

    if (params.toChain === 'stellar') {
      // TODO: build Wormhole → Stellar XDR via SDK
      return { type: 'stellar', stellarXdr: '' };
    }

    // TODO: build Wormhole token bridge tx
    return { type: 'evm', to: '0x0', data: '0x', value: '0' };
  }

  async trackTransaction(params: TrackParams): Promise<BridgeStatus> {
    // TODO: poll Wormhole Guardian API for VAA status
    return { status: 'pending' };
  }
}
