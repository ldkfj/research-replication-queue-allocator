import React, { useState, useEffect, useCallback, useRef } from 'react';
import { EIP6963ProviderDetail } from './types/wallet';
import { Round, Submission, Provenance } from './types/contract';
import { TransactionRecord } from './types/transaction';
import { getContractAddress } from './config/env';
import { EIP6963Manager } from './wallet/eip6963';
import { connectWallet } from './wallet/connector';
import { getReadClient, getWriteClient } from './client/genlayerClient';
import {
  getRoundCount,
  getRound,
  getSubmissionCount,
  getSubmission,
  getProvenance,
} from './client/contractReads';
import {
  createRound,
  submitProposal,
  lockRound,
  scoreRound,
  acknowledgeAllocation,
  reallocateExpired,
  finalizeRound,
  CreateRoundParams,
  SubmitProposalParams,
} from './client/contractWrites';
import {
  createRoundReadback,
  submitProposalReadback,
  lockRoundReadback,
  scoreRoundReadback,
  acknowledgeAllocationReadback,
  reallocateExpiredReadback,
  finalizeRoundReadback,
} from './runner/readbackPredicates';
import { TransactionRunner } from './runner/transactionRunner';

import { Header } from './components/Header';
import { WalletModal } from './components/WalletModal';
import { RoundDashboard } from './components/RoundDashboard';
import { CreateRoundModal } from './components/CreateRoundModal';
import { SubmitProposalModal } from './components/SubmitProposalModal';
import { ProvenanceModal } from './components/ProvenanceModal';
import { TransactionModal } from './components/TransactionModal';

export const App: React.FC = () => {
  const contractAddress = getContractAddress();

  // Wallet State
  const [providers, setProviders] = useState<EIP6963ProviderDetail[]>([]);
  const [selectedProviderDetail, setSelectedProviderDetail] = useState<EIP6963ProviderDetail | null>(null);
  const [userAddress, setUserAddress] = useState<string | null>(null);
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  // Contract State
  const [roundCount, setRoundCount] = useState<number>(0);
  const [selectedRoundId, setSelectedRoundId] = useState<number>(0);
  const [currentRound, setCurrentRound] = useState<Round | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [provenanceMap, setProvenanceMap] = useState<Record<number, Provenance>>({});
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [contractError, setContractError] = useState<string | null>(null);

  // Modals State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isProvenanceModalOpen, setIsProvenanceModalOpen] = useState(false);
  const [selectedProvenance, setSelectedProvenance] = useState<Provenance | null>(null);

  // Transaction State
  const [txRecord, setTxRecord] = useState<TransactionRecord>({
    step: 'idle',
    actionName: '',
    hash: null,
    error: null,
  });
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);

  const walletButtonRef = useRef<HTMLButtonElement>(null);
  const txRunnerRef = useRef<TransactionRunner | null>(null);
  const activeListenersRef = useRef<{ provider: any; accountsHandler: any; chainHandler: any } | null>(null);

  // Initialize EIP-6963 manager
  useEffect(() => {
    const manager = new EIP6963Manager();
    const unsubscribe = manager.subscribe((detected) => {
      setProviders(detected);
    });
    const cleanupManager = manager.init();
    return () => {
      unsubscribe();
      cleanupManager();
    };
  }, []);

  // Fetch contract data for selected round
  const fetchRoundData = useCallback(async () => {
    if (!contractAddress) return;
    setIsLoadingData(true);
    setContractError(null);

    try {
      const readClient = getReadClient();
      const count = await getRoundCount(readClient, contractAddress);
      setRoundCount(count);

      if (count > 0) {
        const roundId = selectedRoundId >= count ? count - 1 : selectedRoundId;
        const r = await getRound(readClient, contractAddress, roundId);
        setCurrentRound(r);

        const subCount = await getSubmissionCount(readClient, contractAddress, roundId);
        const subList: Submission[] = [];
        for (let i = 0; i < subCount; i++) {
          try {
            const sub = await getSubmission(readClient, contractAddress, roundId, i);
            subList.push(sub);
          } catch (subErr: any) {
            console.error(`Failed to decode submission #${i}:`, subErr);
          }
        }
        setSubmissions(subList);

        // Fetch provenance for evaluated submissions
        const pMap: Record<number, Provenance> = {};
        for (const s of subList) {
          try {
            const p = await getProvenance(readClient, contractAddress, roundId, s.submission_id);
            if (p) {
              pMap[s.submission_id] = p;
            }
          } catch {
            // Ignore missing provenance for un-scored submissions
          }
        }
        setProvenanceMap(pMap);
      } else {
        setCurrentRound(null);
        setSubmissions([]);
        setProvenanceMap({});
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to fetch contract data';
      setContractError(msg);
    } finally {
      setIsLoadingData(false);
    }
  }, [contractAddress, selectedRoundId]);

  useEffect(() => {
    fetchRoundData();
  }, [fetchRoundData]);

  // Clean up wallet listeners
  const cleanupProviderListeners = useCallback(() => {
    if (activeListenersRef.current) {
      const { provider, accountsHandler, chainHandler } = activeListenersRef.current;
      if (provider?.removeListener) {
        provider.removeListener('accountsChanged', accountsHandler);
        provider.removeListener('chainChanged', chainHandler);
      }
      activeListenersRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupProviderListeners();
    };
  }, [cleanupProviderListeners]);

  // Wallet Connect Handler
  const handleSelectProvider = async (detail: EIP6963ProviderDetail) => {
    setWalletError(null);
    cleanupProviderListeners();

    try {
      const { address } = await connectWallet(detail.provider);
      setSelectedProviderDetail(detail);
      setUserAddress(address);
      setIsWalletModalOpen(false);

      // Register clean listeners
      const accountsHandler = (...args: unknown[]) => {
        const accounts = Array.isArray(args[0]) ? args[0] : [];
        if (!accounts || accounts.length === 0) {
          setUserAddress(null);
          setSelectedProviderDetail(null);
          cleanupProviderListeners();
        } else {
          const account = accounts[0];
          if (typeof account !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(account)) {
            setUserAddress(null);
            setSelectedProviderDetail(null);
            cleanupProviderListeners();
            setWalletError('Wallet returned an invalid account. Please reconnect.');
            return;
          }
          setUserAddress(account.toLowerCase());
        }
      };

      const chainHandler = (...args: unknown[]) => {
        const normalized = typeof args[0] === 'string' ? args[0].toLowerCase() : '';
        if (normalized !== '0xf22f' && normalized !== '61999') {
          // Unsupported chain: safely disconnect and notify
          setUserAddress(null);
          setSelectedProviderDetail(null);
          cleanupProviderListeners();
          setWalletError('Switched to unsupported chain. Please reconnect to Studionet (61999).');
        }
      };

      if (detail.provider.on) {
        detail.provider.on('accountsChanged', accountsHandler);
        detail.provider.on('chainChanged', chainHandler);
        activeListenersRef.current = {
          provider: detail.provider,
          accountsHandler,
          chainHandler,
        };
      }
    } catch (err: any) {
      setWalletError(err?.message || 'Failed to connect to wallet provider.');
    }
  };

  const handleDisconnect = () => {
    cleanupProviderListeners();
    setSelectedProviderDetail(null);
    setUserAddress(null);
  };

  // Helper to execute write with TransactionRunner
  const executeTransaction = async (
    actionName: string,
    writeFn: (client: any) => Promise<string>,
    readbackPredicate: (client: any) => Promise<boolean>
  ) => {
    if (!contractAddress || !selectedProviderDetail || !userAddress) return;

    const readClient = getReadClient();
    const writeClient = getWriteClient(selectedProviderDetail.provider, userAddress);
    const runner = new TransactionRunner(readClient, writeClient);
    txRunnerRef.current = runner;

    setIsTxModalOpen(true);
    const initialRecord: TransactionRecord = {
      step: 'awaiting_signature',
      actionName,
      hash: null,
      error: null,
    };
    setTxRecord(initialRecord);

    const finalRecord = await runner.run(
      actionName,
      writeFn,
      readbackPredicate,
      (updated) => {
        setTxRecord({ ...updated });
      }
    );

    if (finalRecord.step === 'success') {
      await fetchRoundData();
    }
  };

  // Reconcile Handler
  const handleReconcile = async () => {
    if (!txRunnerRef.current) return;
    setIsReconciling(true);
    const reconciled = await txRunnerRef.current.reconcile((updated) => {
      setTxRecord({ ...updated });
    });
    setIsReconciling(false);
    if (reconciled.step === 'success') {
      await fetchRoundData();
    }
  };

  // Action Handlers
  const handleCreateRound = async (params: CreateRoundParams) => {
    if (!contractAddress) return;
    setIsCreateModalOpen(false);
    await executeTransaction(
      'Create Replication Round',
      (client) => createRound(client, contractAddress, params),
      createRoundReadback(contractAddress, roundCount)
    );
  };

  const handleSubmitProposal = async (params: SubmitProposalParams) => {
    if (!contractAddress) return;
    setIsSubmitModalOpen(false);
    const prevSubCount = submissions.length;
    await executeTransaction(
      `Submit Proposal (Round #${params.roundId})`,
      (client) => submitProposal(client, contractAddress, params),
      submitProposalReadback(contractAddress, params.roundId, prevSubCount)
    );
  };

  const handleLockRound = async (roundId: number) => {
    if (!contractAddress) return;
    await executeTransaction(
      `Lock Round #${roundId}`,
      (client) => lockRound(client, contractAddress, roundId),
      lockRoundReadback(contractAddress, roundId)
    );
  };

  const handleScoreRound = async (roundId: number) => {
    if (!contractAddress) return;
    await executeTransaction(
      `Score Round #${roundId}`,
      (client) => scoreRound(client, contractAddress, roundId),
      scoreRoundReadback(contractAddress, roundId)
    );
  };

  const handleAcknowledgeAllocation = async (roundId: number, submissionId: number) => {
    if (!contractAddress) return;
    await executeTransaction(
      `Acknowledge Allocation #${submissionId}`,
      (client) => acknowledgeAllocation(client, contractAddress, roundId, submissionId),
      acknowledgeAllocationReadback(contractAddress, roundId, submissionId)
    );
  };

  const handleReallocateExpired = async (roundId: number, submissionId: number) => {
    if (!contractAddress) return;
    await executeTransaction(
      `Reallocate Expired Submission #${submissionId}`,
      (client) => reallocateExpired(client, contractAddress, roundId, submissionId),
      reallocateExpiredReadback(contractAddress, roundId, submissionId)
    );
  };

  const handleFinalizeRound = async (roundId: number) => {
    if (!contractAddress) return;
    await executeTransaction(
      `Finalize Round #${roundId}`,
      (client) => finalizeRound(client, contractAddress, roundId),
      finalizeRoundReadback(contractAddress, roundId)
    );
  };

  return (
    <div>
      <Header
        contractAddress={contractAddress}
        connectedProvider={selectedProviderDetail}
        userAddress={userAddress}
        onOpenConnectModal={() => {
          setWalletError(null);
          setIsWalletModalOpen(true);
        }}
        onDisconnect={handleDisconnect}
        triggerRef={walletButtonRef}
      />

      <main className="container" style={{ paddingBottom: '60px' }}>
        {!contractAddress && (
          <div className="alert alert-warning" style={{ marginBottom: '24px' }}>
            ⚠️ <strong>No Contract Address Configured:</strong> Set <code>VITE_GENLAYER_CONTRACT_ADDRESS</code> in your environment to interact with live contract state. Contract interactions are disabled.
          </div>
        )}

        <RoundDashboard
          round={currentRound}
          roundCount={roundCount}
          selectedRoundId={selectedRoundId}
          onSelectRoundId={(id) => setSelectedRoundId(id)}
          onOpenCreateRoundModal={() => setIsCreateModalOpen(true)}
          onOpenSubmitModal={() => setIsSubmitModalOpen(true)}
          submissions={submissions}
          provenanceMap={provenanceMap}
          userAddress={userAddress}
          onViewProvenance={(p) => {
            setSelectedProvenance(p);
            setIsProvenanceModalOpen(true);
          }}
          onLockRound={handleLockRound}
          onScoreRound={handleScoreRound}
          onAcknowledgeAllocation={handleAcknowledgeAllocation}
          onReallocateExpired={handleReallocateExpired}
          onFinalizeRound={handleFinalizeRound}
          onRefresh={fetchRoundData}
          isLoading={isLoadingData}
          contractError={contractError}
        />
      </main>

      {/* Modals */}
      <WalletModal
        isOpen={isWalletModalOpen}
        onClose={() => setIsWalletModalOpen(false)}
        providers={providers}
        onSelectProvider={handleSelectProvider}
        errorMessage={walletError}
        triggerRef={walletButtonRef}
      />

      <CreateRoundModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateRound}
        isLoading={txRecord.step === 'awaiting_signature' || txRecord.step === 'submitted'}
      />

      <SubmitProposalModal
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        onSubmit={handleSubmitProposal}
        roundId={selectedRoundId}
        maxSlots={currentRound?.slot_budget || 20}
        isLoading={txRecord.step === 'awaiting_signature' || txRecord.step === 'submitted'}
      />

      <ProvenanceModal
        isOpen={isProvenanceModalOpen}
        onClose={() => setIsProvenanceModalOpen(false)}
        provenance={selectedProvenance}
      />

      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => setIsTxModalOpen(false)}
        record={txRecord}
        onReconcile={handleReconcile}
        isReconciling={isReconciling}
      />
    </div>
  );
};
