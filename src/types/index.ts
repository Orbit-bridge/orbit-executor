export type Chain =
  | 'ethereum'
  | 'base'
  | 'arbitrum'
  | 'optimism'
  | 'polygon'
  | 'avalanche'
  | 'bsc'
  | 'solana'
  | 'stellar';

export type BridgeProtocol =
  | 'layerzero'
  | 'wormhole'
  | 'axelar'
  | 'stargate'
  | 'circle-cctp'
  | 'stellar-native';

export type ExecutionStatus =
  | 'pending'
  | 'signing'
  | 'submitted'
  | 'confirming'
  | 'bridging'
  | 'finalizing'
  | 'completed'
  | 'failed'
  | 'refunded';

export interface RouteStep {
  stepId: number;
  type: string;
  protocol: string;
  fromChain: Chain;
  toChain: Chain;
  fromAsset: string;
  toAsset: string;
  fromAmount: string;
  toAmount: string;
  estimatedTimeSeconds: number;
  contractAddress?: string;
}

export interface Route {
  routeId: string;
  fromChain: Chain;
  toChain: Chain;
  fromAsset: string;
  toAsset: string;
  fromAmount: string;
  toAmount: string;
  steps: RouteStep[];
}

export interface ExecutionRequest {
  route: Route;
  signerAddress: string;
  slippageTolerance?: number;
}

export interface StepExecution {
  stepId: number;
  status: ExecutionStatus;
  txHash?: string;
  srcTxHash?: string;
  dstTxHash?: string;
  error?: string;
  startedAt?: number;
  completedAt?: number;
}

export interface ExecutionState {
  executionId: string;
  routeId: string;
  status: ExecutionStatus;
  steps: StepExecution[];
  fromChain: Chain;
  toChain: Chain;
  fromAsset: string;
  toAsset: string;
  fromAmount: string;
  toAmount?: string;
  signerAddress: string;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  error?: string;
}

export interface FeeEstimateParams {
  fromChain: Chain;
  toChain: Chain;
  fromAsset: string;
  toAsset: string;
  amount: string;
}

export interface BuildTxParams extends FeeEstimateParams {
  signerAddress: string;
  slippageTolerance: number;
}

export interface TransactionPayload {
  type: 'evm' | 'stellar' | 'solana';
  to?: string;
  data?: string;
  value?: string;
  stellarXdr?: string;
}

export interface TrackParams {
  srcTxHash: string;
  fromChain: Chain;
  toChain: Chain;
}

export interface BridgeStatus {
  status: 'pending' | 'in_flight' | 'completed' | 'failed';
  dstTxHash?: string;
  completedAt?: number;
  error?: string;
}

export interface BridgeAdapter {
  readonly protocol: BridgeProtocol;
  readonly supportedChains: Chain[];
  estimateFee(params: FeeEstimateParams): Promise<FeeEstimate>;
  buildTransaction(params: BuildTxParams): Promise<TransactionPayload>;
  trackTransaction(params: TrackParams): Promise<BridgeStatus>;
}

export interface FeeEstimate {
  protocol: string;
  fromChain: Chain;
  toChain: Chain;
  gasFeeUSD: string;
  bridgeFeeUSD: string;
  slippagePercent: string;
  toAmount: string;
  estimatedTimeSeconds: number;
  expiresAt: number;
}
