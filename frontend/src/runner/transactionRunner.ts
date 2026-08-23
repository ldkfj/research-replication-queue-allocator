import { TransactionStep, TransactionRecord, ReadbackPredicate } from '../types/transaction';

export class TransactionRunner {
  private readClient: any;
  private writeClient: any;
  private currentRecord: TransactionRecord;
  private lastHash: string | null = null;
  private lastPredicate: ReadbackPredicate | null = null;

  constructor(readClient: any, writeClient: any) {
    this.readClient = readClient;
    this.writeClient = writeClient;
    this.currentRecord = {
      step: 'idle',
      actionName: '',
      hash: null,
      error: null,
    };
  }

  private update(
    step: TransactionStep,
    error: string | null,
    onProgress?: (record: TransactionRecord) => void
  ) {
    this.currentRecord = {
      ...this.currentRecord,
      step,
      error,
    };
    if (onProgress) {
      onProgress({ ...this.currentRecord });
    }
  }

  public async run(
    actionName: string,
    writeFn: (client: any) => Promise<string>,
    readbackPredicate: ReadbackPredicate,
    onProgress?: (record: TransactionRecord) => void,
    pollIntervalMs = 1500,
    maxAttempts = 160
  ): Promise<TransactionRecord> {
    this.lastPredicate = readbackPredicate;
    this.currentRecord = {
      step: 'awaiting_signature',
      actionName,
      hash: null,
      error: null,
    };
    if (onProgress) onProgress({ ...this.currentRecord });

    let hash: string;
    try {
      hash = await writeFn(this.writeClient);
      this.lastHash = hash;
      this.currentRecord.hash = hash;
      this.update('submitted', null, onProgress);
    } catch (err: any) {
      const msg = err?.message || 'Signature rejected or failed';
      this.update('rejected', msg, onProgress);
      return { ...this.currentRecord };
    }

    // Step 3: Polling for on-chain consensus & finality
    this.update('pending_consensus', null, onProgress);

    const pollOutcome = await this.pollReceipt(hash, pollIntervalMs, maxAttempts, onProgress);
    if (pollOutcome.step !== 'finalized') {
      return pollOutcome;
    }

    // Step 5: Authoritative readback verification
    this.update('verifying_readback', null, onProgress);
    try {
      const verified = await readbackPredicate(this.readClient);
      if (verified) {
        this.update('success', null, onProgress);
      } else {
        this.update(
          'readback_mismatch',
          'Readback verification failed: on-chain state does not match expected post-execution state.',
          onProgress
        );
      }
    } catch (err: any) {
      this.update(
        'readback_mismatch',
        `Readback verification error: ${err?.message || String(err)}`,
        onProgress
      );
    }

    return { ...this.currentRecord };
  }

  public async reconcile(
    onProgress?: (record: TransactionRecord) => void,
    pollIntervalMs = 1500,
    maxAttempts = 40
  ): Promise<TransactionRecord> {
    if (!this.lastHash || !this.lastPredicate) {
      this.update('undetermined', 'No prior transaction to reconcile.', onProgress);
      return { ...this.currentRecord };
    }

    // Never resubmit! Only re-poll receipt and run readback
    this.update('pending_consensus', null, onProgress);
    const pollOutcome = await this.pollReceipt(
      this.lastHash,
      pollIntervalMs,
      maxAttempts,
      onProgress
    );

    if (pollOutcome.step !== 'finalized') {
      return pollOutcome;
    }

    this.update('verifying_readback', null, onProgress);
    try {
      const verified = await this.lastPredicate(this.readClient);
      if (verified) {
        this.update('success', null, onProgress);
      } else {
        this.update(
          'readback_mismatch',
          'Reconciliation readback verification failed.',
          onProgress
        );
      }
    } catch (err: any) {
      this.update(
        'readback_mismatch',
        `Reconciliation readback error: ${err?.message || String(err)}`,
        onProgress
      );
    }

    return { ...this.currentRecord };
  }

  private async pollReceipt(
    hash: string,
    intervalMs: number,
    maxAttempts: number,
    onProgress?: (record: TransactionRecord) => void
  ): Promise<TransactionRecord> {
    let attempts = 0;

    while (attempts < maxAttempts) {
      attempts++;
      try {
        // genlayer-js exposes GenLayer consensus data through getTransaction.
        // The inherited EVM getTransactionReceipt API does not accept a bare
        // hash and cannot describe Studionet's FINALIZED/GenVM result lifecycle.
        const receipt = await this.readClient.getTransaction({ hash });
        if (receipt) {
          const rawStatus = receipt.statusName ?? receipt.status_name ?? receipt.status;
          const statusStr =
            typeof rawStatus === 'string'
              ? rawStatus.toUpperCase()
              : rawStatus === 7
                ? 'FINALIZED'
                : '';

          if (statusStr === 'FINALIZED') {
            // Check explicit execution result
            const leaderReceipts = receipt.consensus_data?.leader_receipt;
            const leaderReceipt = Array.isArray(leaderReceipts)
              ? leaderReceipts[0]
              : leaderReceipts;
            const execResult = (
              receipt.txExecutionResultName ||
              receipt.tx_execution_result_name ||
              receipt.execution_result ||
              leaderReceipt?.execution_result ||
              (receipt.status_code === 'SUCCESS' ? 'SUCCESS' : '')
            )?.toString().toUpperCase();

            if (execResult === 'SUCCESS') {
              this.update('finalized', null, onProgress);
              return { ...this.currentRecord };
            } else if (execResult === 'FAILED' || execResult === 'ERROR') {
              const errDetails =
                receipt.error ||
                receipt.error_message ||
                leaderReceipt?.error ||
                leaderReceipt?.genvm_result?.error_description ||
                'Transaction execution reverted on-chain';
              this.update('execution_error', `Execution failed: ${errDetails}`, onProgress);
              return { ...this.currentRecord };
            } else {
              // Missing or unknown execution result fails closed
              this.update(
                'execution_error',
                'Transaction finalized without explicit SUCCESS execution result.',
                onProgress
              );
              return { ...this.currentRecord };
            }
          }

          if (statusStr === 'FAILED' || statusStr === 'REVERTED') {
            const errDetails = receipt.error || receipt.error_message || 'Transaction failed on-chain';
            this.update('execution_error', `Execution failed: ${errDetails}`, onProgress);
            return { ...this.currentRecord };
          }

          if (statusStr === 'CANCELED' || statusStr === 'CANCELLED') {
            this.update('canceled', 'Transaction was canceled on-chain.', onProgress);
            return { ...this.currentRecord };
          }

          if (statusStr === 'UNDETERMINED') {
            this.update('undetermined', 'Transaction ended in undetermined consensus state.', onProgress);
            return { ...this.currentRecord };
          }

          // ACCEPTED, PENDING, or other in-flight status: keep polling
        }
      } catch (err: any) {
        // Transient receipt fetch error: continue polling until timeout
      }

      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    this.update(
      'timeout',
      `Consensus polling timed out after ${maxAttempts} attempts. Transaction may still confirm on-chain.`,
      onProgress
    );
    return { ...this.currentRecord };
  }
}
