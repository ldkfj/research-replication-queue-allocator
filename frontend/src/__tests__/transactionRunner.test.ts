import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TransactionRunner } from '../runner/transactionRunner';
import { TransactionStep } from '../types/transaction';

describe('TransactionRunner Fail-Closed Lifecycle', () => {
  let mockReadClient: any;
  let mockWriteClient: any;

  beforeEach(() => {
    mockReadClient = {
      getTransaction: vi.fn(),
      readContract: vi.fn(),
    };
    mockWriteClient = {
      writeContract: vi.fn(),
    };
  });

  it('keeps ACCEPTED status pending and does not finalize until FINALIZED + explicit SUCCESS', async () => {
    const stepsRecorded: TransactionStep[] = [];
    const hash = '0xabc123';
    const writeFn = vi.fn().mockResolvedValue(hash);
    const readbackPredicate = vi.fn().mockResolvedValue(true);

    // Sequence: 1. PENDING, 2. ACCEPTED (must keep polling, not finalize!), 3. FINALIZED with execution_result SUCCESS
    mockReadClient.getTransaction
      .mockResolvedValueOnce({ statusName: 'PENDING' })
      .mockResolvedValueOnce({ statusName: 'ACCEPTED' })
      .mockResolvedValueOnce({
        status: 7,
        statusName: 'FINALIZED',
        consensus_data: { leader_receipt: [{ execution_result: 'SUCCESS' }] },
      });

    const runner = new TransactionRunner(mockReadClient, mockWriteClient);
    const result = await runner.run(
      'Create Round',
      writeFn,
      readbackPredicate,
      (record) => {
        stepsRecorded.push(record.step);
      },
      10,
      5
    );

    expect(result.step).toBe('success');
    expect(result.hash).toBe(hash);
    expect(mockReadClient.getTransaction).toHaveBeenCalledTimes(3);
    expect(mockReadClient.getTransaction).toHaveBeenLastCalledWith({ hash });
    expect(stepsRecorded).toContain('pending_consensus');
    expect(stepsRecorded).toContain('finalized');
    expect(stepsRecorded).toContain('verifying_readback');
    expect(stepsRecorded).toContain('success');
  });

  it('fails closed when status is FINALIZED but execution_result is missing or not SUCCESS', async () => {
    const hash = '0xnosuccess123';
    const writeFn = vi.fn().mockResolvedValue(hash);
    const readbackPredicate = vi.fn().mockResolvedValue(true);

    // Finalized with missing execution result
    mockReadClient.getTransaction.mockResolvedValueOnce({
      statusName: 'FINALIZED',
    });

    const runner = new TransactionRunner(mockReadClient, mockWriteClient);
    const result = await runner.run(
      'Submit Proposal',
      writeFn,
      readbackPredicate,
      undefined,
      10,
      3
    );

    expect(result.step).toBe('execution_error');
    expect(result.error).toContain('without explicit SUCCESS');
    expect(readbackPredicate).not.toHaveBeenCalled();
  });

  it('fails closed when execution_result is FAILED or status is FAILED', async () => {
    const hash = '0xfailed123';
    const writeFn = vi.fn().mockResolvedValue(hash);
    const readbackPredicate = vi.fn();

    mockReadClient.getTransaction.mockResolvedValueOnce({
      statusName: 'FINALIZED',
      consensus_data: {
        leader_receipt: [{ execution_result: 'FAILED', error: 'Round is not open' }],
      },
    });

    const runner = new TransactionRunner(mockReadClient, mockWriteClient);
    const result = await runner.run(
      'Lock Round',
      writeFn,
      readbackPredicate,
      undefined,
      10,
      3
    );

    expect(result.step).toBe('execution_error');
    expect(result.error).toContain('Round is not open');
  });

  it('handles UNDETERMINED consensus state as terminal', async () => {
    const hash = '0xundet123';
    const writeFn = vi.fn().mockResolvedValue(hash);
    const readbackPredicate = vi.fn();

    mockReadClient.getTransaction.mockResolvedValueOnce({
      statusName: 'UNDETERMINED',
    });

    const runner = new TransactionRunner(mockReadClient, mockWriteClient);
    const result = await runner.run(
      'Score Round',
      writeFn,
      readbackPredicate,
      undefined,
      10,
      3
    );

    expect(result.step).toBe('undetermined');
    expect(result.error).toContain('undetermined consensus state');
  });

  it('handles CANCELED state as terminal', async () => {
    const hash = '0xcancel123';
    const writeFn = vi.fn().mockResolvedValue(hash);
    const readbackPredicate = vi.fn();

    mockReadClient.getTransaction.mockResolvedValueOnce({
      statusName: 'CANCELED',
    });

    const runner = new TransactionRunner(mockReadClient, mockWriteClient);
    const result = await runner.run(
      'Acknowledge Allocation',
      writeFn,
      readbackPredicate,
      undefined,
      10,
      3
    );

    expect(result.step).toBe('canceled');
  });

  it('handles readback mismatch after finalized execution', async () => {
    const hash = '0xmismatch123';
    const writeFn = vi.fn().mockResolvedValue(hash);
    mockReadClient.getTransaction.mockResolvedValueOnce({
      statusName: 'FINALIZED',
      execution_result: 'SUCCESS',
    });
    const readbackPredicate = vi.fn().mockResolvedValue(false);

    const runner = new TransactionRunner(mockReadClient, mockWriteClient);
    const result = await runner.run(
      'Finalize Round',
      writeFn,
      readbackPredicate,
      undefined,
      10,
      3
    );

    expect(result.step).toBe('readback_mismatch');
    expect(result.error).toContain('Readback verification failed');
  });

  it('reconcile verifies finality + explicit execution without resubmitting transaction', async () => {
    const hash = '0xreconcile123';
    const writeFn = vi.fn().mockResolvedValue(hash);
    const readbackPredicate = vi.fn().mockResolvedValue(true);

    // Initial timeout
    mockReadClient.getTransaction.mockResolvedValueOnce({ statusName: 'PENDING' });

    const runner = new TransactionRunner(mockReadClient, mockWriteClient);
    const initialResult = await runner.run(
      'Reallocate Expired',
      writeFn,
      readbackPredicate,
      undefined,
      10,
      1
    );
    expect(initialResult.step).toBe('timeout');

    // On-chain confirms later with FINALIZED + SUCCESS
    mockReadClient.getTransaction.mockResolvedValueOnce({
      statusName: 'FINALIZED',
      consensus_data: { leader_receipt: [{ execution_result: 'SUCCESS' }] },
    });

    const reconciled = await runner.reconcile(undefined, 10, 2);
    expect(reconciled.step).toBe('success');
    expect(writeFn).toHaveBeenCalledTimes(1); // Never resubmits!
  });
});
