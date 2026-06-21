import { v4 as uuid } from 'uuid';
import type { ExecutionRequest, ExecutionState, ExecutionStatus, StepExecution } from '../types/index.js';
import { getAdapter } from '../adapters/index.js';

export class Executor {
  private store = new Map<string, ExecutionState>();

  async execute(request: ExecutionRequest): Promise<ExecutionState> {
    const executionId = uuid();
    const state: ExecutionState = {
      executionId,
      routeId:       request.route.routeId,
      status:        'pending',
      steps:         request.route.steps.map((s) => ({ stepId: s.stepId, status: 'pending' as ExecutionStatus })),
      fromChain:     request.route.fromChain,
      toChain:       request.route.toChain,
      fromAsset:     request.route.fromAsset,
      toAsset:       request.route.toAsset,
      fromAmount:    request.route.fromAmount,
      signerAddress: request.signerAddress,
      startedAt:     Date.now(),
      updatedAt:     Date.now(),
    };

    this.store.set(executionId, state);
    this.runSteps(state, request).catch((err) => {
      this.updateStatus(executionId, 'failed', String(err));
    });

    return state;
  }

  getState(executionId: string): ExecutionState | undefined {
    return this.store.get(executionId);
  }

  private async runSteps(state: ExecutionState, request: ExecutionRequest): Promise<void> {
    this.updateStatus(state.executionId, 'signing');

    for (const step of request.route.steps) {
      const stepState = state.steps.find((s) => s.stepId === step.stepId);
      if (!stepState) continue;

      this.updateStep(state.executionId, step.stepId, { status: 'submitted' });

      const adapter = getAdapter(step.protocol as import('../types/index.js').BridgeProtocol);

      const tx = await adapter.buildTransaction({
        fromChain:         step.fromChain,
        toChain:           step.toChain,
        fromAsset:         step.fromAsset,
        toAsset:           step.toAsset,
        amount:            step.fromAmount,
        signerAddress:     request.signerAddress,
        slippageTolerance: request.slippageTolerance ?? 0.5,
      });

      // TODO: submit tx via wallet provider, get txHash back
      const mockTxHash = `0x${uuid().replace(/-/g, '')}`;
      this.updateStep(state.executionId, step.stepId, {
        status:    'confirming',
        srcTxHash: mockTxHash,
      });

      // TODO: await destination confirmation via tracker
      this.updateStep(state.executionId, step.stepId, {
        status:      'completed',
        completedAt: Date.now(),
      });
    }

    this.updateStatus(state.executionId, 'completed');
    const s = this.store.get(state.executionId);
    if (s) s.completedAt = Date.now();
  }

  private updateStatus(executionId: string, status: ExecutionStatus, error?: string): void {
    const s = this.store.get(executionId);
    if (!s) return;
    s.status    = status;
    s.updatedAt = Date.now();
    if (error) s.error = error;
  }

  private updateStep(executionId: string, stepId: number, patch: Partial<StepExecution>): void {
    const s = this.store.get(executionId);
    if (!s) return;
    const step = s.steps.find((st) => st.stepId === stepId);
    if (step) Object.assign(step, patch);
    s.updatedAt = Date.now();
  }
}
