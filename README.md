# Research Replication Queue Allocator

Research Replication Queue Allocator turns live publication evidence and a frozen evaluation rubric into a consensus-backed, auditable allocation of scarce replication capacity.

## Verified links

- [Live application](https://research-replication-queue-allocato.vercel.app)
- [Studionet contract](https://explorer-studio.genlayer.com/address/0xc9b4302f55C98134E10B34F73CF1A34aaFca1720)
- [Deployment transaction](https://explorer-studio.genlayer.com/tx/0xc952d3b97edd87e74d1cf4cf003e85ba9fb119d956cfbafaec2fbbc60b22103d)

## Trust problem

Applicants compete for limited replication slots, but no applicant or queue operator should be able to privately choose the evidence, alter the rubric after submissions arrive, reorder tied proposals, or silently keep an expired award. The contract freezes the rubric identity and cohort, verifies canonical DOI evidence, and commits the complete allocation result on Studionet.

## Why GenLayer is essential

Scoring requires validators to fetch the frozen rubric and live Crossref records, verify exact canonical DOI matches, evaluate proposals with an LLM, and agree on the complete consequential result. GenLayer consensus turns that nondeterministic evaluation into deterministic ranking, allocation, waitlisting, expiry, reallocation, and final on-chain state.

## How it works

1. A creator opens a round with a rubric URI/hash, slot budget, deadline, claim duration, and cohort cap.
2. Applicants submit unique normalized DOIs, replication proposals, and full-slot requests before the deadline.
3. The creator locks the completed cohort. Any address may trigger validator scoring.
4. The contract ranks exact scores deterministically, awards only requests that fully fit, and records the waitlist.
5. Winners acknowledge their allocations. Any address may reallocate an unacknowledged expired award and finalize a settled round.

## Architecture

- `contracts/`: the Studionet source of truth for rounds, proposals, evidence validation, scoring, ranking, allocation, claims, reallocation, and provenance.
- `frontend/`: a Vite/React client that reads the contract directly and routes every write through the wallet provider explicitly selected by the user.
- `tests/contract/`: state-machine, evidence, consensus, authorization, conservation, and edge-case coverage.
- `frontend/src/__tests__/`: wallet isolation, UI, decoding, read/write, and transaction-reconciliation coverage.

There is no backend, database, indexer, admin result override, or hidden deployment service.

## Intelligent Contract

Actors are round creators, applicants, permissionless keepers, and GenLayer validators. The lifecycle is `OPEN → LOCKED → SCORED → ALLOCATED → CLAIM → FINAL`. Key methods are `create_round`, `submit_proposal`, `lock_round`, `score_round`, `acknowledge_allocation`, `reallocate_expired`, and `finalize_round`.

Validators independently fetch the exact rubric bytes and Crossref metadata, require canonical DOI equality, derive normalized proposal scores, and compare the complete consequential output. Evidence unavailability, malformed data, hash mismatch, DOI mismatch, or consequential disagreement leaves the round retryable without storing a successful result.

## Transaction lifecycle

The frontend shows signature request, submitted hash, consensus/finality, execution result, and authoritative readback. A timeout or delayed readback preserves the known hash for reconciliation; it never automatically replays a write. Expected contract rejections and evidence failures remain visible and do not count as success.

## Run locally

Prerequisites: Node.js 22 and npm 12.

```powershell
Copy-Item frontend\.env.example frontend\.env.local
Set-Location frontend
npm ci
npm run dev
```

Set `VITE_GENLAYER_CONTRACT_ADDRESS` in `frontend/.env.local` to the verified Studionet address above. Optional RPC and Explorer overrides are documented in the example file.

## Tests and verification

```powershell
genvm-lint contracts\research_replication_queue_allocator.py
uv run --python 3.12 --with genlayer-test==0.29.2 pytest tests\contract -q
Set-Location frontend
npm ci
npm run typecheck
npm test -- --run
npm run build
npm audit --audit-level=high
```

Verified implementation results: contract lint/validation PASS, contract tests 43/43 PASS, frontend tests 40/40 PASS, typecheck/build PASS, and npm audit reports zero vulnerabilities. See [verification evidence](docs/VERIFICATION.md).

## Deployment

- Network: GenLayer Studionet, chain ID `61999` (`0xf22f`)
- Contract: `0xc9b4302f55C98134E10B34F73CF1A34aaFca1720`
- Deployment classification: intentionally frozen; no upgrader or privileged result setter
- Deployed source: byte-identical to the reviewed local contract, 38,685 bytes

## Security and trust boundaries

- Rubric URI/hash and cohort are frozen before scoring.
- DOI normalization and per-round duplicate protection are enforced on-chain.
- Allocation is full-request-only with deterministic tie-breaking and slot conservation.
- Only the recorded applicant may acknowledge its award; expiry processing and finalization are permissionless.
- MetaMask, OKX Wallet, and Rabby are discovered through explicit provider selection. The selected provider object is used end to end, and every reload starts disconnected.
- Public environment variables contain only Studionet configuration and the public contract address; no secret or wallet material is required.

## Known limitations

- Crossref metadata confirms the canonical DOI record used for evaluation; it does not prove retraction status.
- Live scoring depends on the frozen rubric endpoint, Crossref availability, validator web access, and consensus. Failures remain retryable in `LOCKED` rather than producing a partial allocation.
- Claim expiry is at least one hour, so expired-award demonstrations require real chain time.
