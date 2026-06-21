import { BaseAdapter } from '../base.js';
import type {
  Chain, FeeEstimateParams, BuildTxParams, TrackParams,
  FeeEstimate, TransactionPayload, BridgeStatus,
} from '../../types/index.js';

export class LayerZeroAdapter extends BaseAdapter {
  readonly protocol = 'layerzero' as const;
  readonly supportedChains: Chain[] = [
    'ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'avalanche', 'bsc',
  ];

  async estimateFee(params: FeeEstimateParams): Promise<FeeEstimate> {
    this.requireChains(params.fromChain, params.toChain);
    // TODO: call LayerZero endpoint id router for native fee quote
    return {
      protocol:             'layerzero',
      fromChain:            params.fromChain,
      toChain:              params.toChain,
      gasFeeUSD:            '2.50',
      bridgeFeeUSD:         (parseFloat(params.amount) * 0.001).toFixed(4),
      slippagePercent:      '0.100',
      toAmount:             params.amount,
      estimatedTimeSeconds: 60,
      expiresAt:            Date.now() + 30_000,
    };
  }

  async buildTransaction(params: BuildTxParams): Promise<TransactionPayload> {
    this.requireChains(params.fromChain, params.toChain);
    // TODO: build OFT send() calldata via LayerZero SDK
    return {
      type: 'evm',
      to:   '0x0000000000000000000000000000000000000000', // OFT contract
      data: '0x',
      value:'0',
    };
  }

  async trackTransaction(params: TrackParams): Promise<BridgeStatus> {
    // TODO: poll LayerZero scan API
    return { status: 'pending' };
  }
}
