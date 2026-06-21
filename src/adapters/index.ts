import type { BridgeProtocol, BridgeAdapter } from '../types/index.js';
import { LayerZeroAdapter } from './layerzero/index.js';
import { WormholeAdapter } from './wormhole/index.js';
import { AxelarAdapter } from './axelar/index.js';
import { StellarNativeAdapter } from './stellar/index.js';

const adapters: BridgeAdapter[] = [
  new LayerZeroAdapter(),
  new WormholeAdapter(),
  new AxelarAdapter(),
  new StellarNativeAdapter(),
];

export function getAdapter(protocol: BridgeProtocol): BridgeAdapter {
  const adapter = adapters.find((a) => a.protocol === protocol);
  if (!adapter) throw new Error(`No adapter registered for protocol: ${protocol}`);
  return adapter;
}

export function listAdapters(): BridgeAdapter[] {
  return adapters;
}

export { LayerZeroAdapter, WormholeAdapter, AxelarAdapter, StellarNativeAdapter };
