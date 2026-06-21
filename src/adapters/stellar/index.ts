import { BaseAdapter } from '../base.js';
import type {
  Chain, FeeEstimateParams, BuildTxParams, TrackParams,
  FeeEstimate, TransactionPayload, BridgeStatus,
} from '../../types/index.js';

export class StellarNativeAdapter extends BaseAdapter {
  readonly protocol = 'stellar-native' as const;
  readonly supportedChains: Chain[] = ['stellar', 'ethereum'];

  async estimateFee(params: FeeEstimateParams): Promise<FeeEstimate> {
    this.requireChains(params.fromChain, params.toChain);
    // Stellar base fee is ~0.00001 XLM — essentially free
    return {
      protocol:             'stellar-native',
      fromChain:            params.fromChain,
      toChain:              params.toChain,
      gasFeeUSD:            '0.0001',
      bridgeFeeUSD:         '0',
      slippagePercent:      '0',
      toAmount:             params.amount,
      estimatedTimeSeconds: 5, // Stellar settles in ~5s
      expiresAt:            Date.now() + 30_000,
    };
  }

  async buildTransaction(params: BuildTxParams): Promise<TransactionPayload> {
    this.requireChains(params.fromChain, params.toChain);
    // TODO: build Stellar PathPaymentStrictSend or ChangeTrust XDR
    // using @stellar/stellar-sdk TransactionBuilder
    return {
      type:       'stellar',
      stellarXdr: '', // unsigned XDR — signed externally by wallet
    };
  }

  async trackTransaction(params: TrackParams): Promise<BridgeStatus> {
    // TODO: poll Horizon /transactions/{hash} endpoint
    return { status: 'pending' };
  }
}
