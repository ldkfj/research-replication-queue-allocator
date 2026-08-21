export type TransactionStep =
  | 'idle'
  | 'awaiting_signature'
  | 'submitted'
  | 'pending_consensus'
  | 'finalized'
  | 'verifying_readback'
  | 'success'
  | 'rejected'
  | 'execution_error'
  | 'timeout'
  | 'readback_mismatch'
  | 'undetermined'
  | 'canceled';

export interface TransactionRecord {
  step: TransactionStep;
  actionName: string;
  hash: string | null;
  error: string | null;
}

export type ReadbackPredicate = (readClient: any) => Promise<boolean>;
