# Verification

## Exact release binding

- Contract implementation commit: `a913f9089613ed00f7805125e45bdff2a640a24c`
- Final application source commit: `ffb0cca876d4f6056eaa518f098746e26f3223a4`
- Final documentation revision: the public commit containing this file (the exact
  immutable hash is recorded in the release review package because a Git commit
  cannot contain its own hash)
- Contract source SHA-256: `a1c2dbb593c5200a8221c46a89f331c30dbcc5b3497c53995132889d5db8c1ce`
- Studionet contract: `0xc9b4302f55C98134E10B34F73CF1A34aaFca1720`
- Deployment transaction: `0xc952d3b97edd87e74d1cf4cf003e85ba9fb119d956cfbafaec2fbbc60b22103d`
- [Explorer](https://explorer-studio.genlayer.com/address/0xc9b4302f55C98134E10B34F73CF1A34aaFca1720)
- Live web: `https://research-replication-queue-allocato.vercel.app`
- Vercel project: `gam9/research-replication-queue-allocator`
- Verified application deployment: `dpl_DaoSUhuufCSbTZCstQYCeTcHHGxW`
- Deployment URL: `https://research-replication-queue-allocator-dcnkw2pju-gam9.vercel.app`

The deployed contract and reviewed local source are byte-equal at 38,685 bytes and share the SHA-256 above. Deployment reached `FINALIZED`, validator majority agreed, and consequential executions succeeded with identical state hash. Initial authoritative readback was `get_round_count = 0`.

## Reproducible checks

| Check | Command | Verified result |
|---|---|---|
| Contract lint/validation | `genvm-lint contracts/research_replication_queue_allocator.py` | PASS, 3 lint checks and 17-method validation |
| Contract tests | `uv run --python 3.12 --with genlayer-test==0.29.2 pytest tests/contract -q` | PASS, 43/43 |
| Frontend typecheck | `npm run typecheck` from `frontend/` | PASS |
| Frontend tests | `npm test -- --run` from `frontend/` | PASS, 40/40 |
| Production build | `npm run build` from `frontend/` | PASS |
| Dependency audit | `npm audit --audit-level=high` from `frontend/` | PASS, 0 vulnerabilities |

## Studionet live proof matrix

| Behavior | Evidence | Authoritative result |
|---|---|---|
| Deploy exact source | `0xc952d3b9…2103d` | `FINALIZED`, consensus/execution success; source parity confirmed |
| Score exact tie and allocate | `0xcbff1110…51845` | Round 3 `ALLOCATED`; ranking `[0,1]`; awarded 1, available 0 |
| Reject duplicate DOI | `0x56a173a5…5733b` | Expected execution error; submission count unchanged |
| Reject premature lock | `0xc4ddd3e8…2675` | Expected execution error; round remained `OPEN` |
| Reject unauthorized acknowledgement | `0x59387a3b…cd93` | Expected execution error; award unchanged |
| Winner acknowledgement | `0x8e79cf19…a2c2` | `FINALIZED`, execution success; acknowledged readback |
| Permissionless finalization | `0xf23eb963…e59` | `FINALIZED`, execution success; Round 3 `FINAL` |
| Crossref unavailable | `0xba1fd9e8…6a05` | Fail closed; Round 4 remained `LOCKED` |
| Reject pre-expiry reallocation | `0x13eb2414…37bf` | Expected execution error; award unchanged |
| Expired award reallocation | `0xf620c798…dbfd` | Original winner `REVOKED_EXPIRED`; waitlist proposal promoted; conservation preserved |
| Promoted applicant acknowledgement | `0xa8776842…5dd9` | `FINALIZED`, execution success; `ACKNOWLEDGED` |
| Reallocated round finalization | `0x0c1b7e62…8ce9` | `FINALIZED`, execution success; Round 5 `FINAL` |
| Same-round evidence failure | `0x79329b00…957a` | HTTP 503 fixture; `FINALIZED` error; Round 6 stayed `LOCKED`, scored_at 0 |
| Same-round evidence retry | `0x45891480…f25d` | Same URI/body/hash restored; bystander call `FINALIZED`/success; Round 6 `ALLOCATED` |

The successful Round 6 retry actor `0xfd79e1773A558c21e496d587Fb66AA15e785e0f2` was neither deployer/creator nor either applicant, proving the advertised uninvolved permissionless trigger.

## Final Vercel wallet E2E

The final external wallet was OKX account
`0x7885536194BbD6E1D0A6Ab991aB215CFa9542339`, independent of all Studio
accounts. The user personally approved every OKX signature and supplied a
screenshot of the six-step acknowledgement success. At the user's explicit
request, the primary AI drove the Chrome navigation and form entry, retained
every transaction hash, and independently verified finality and authoritative
readback. This division of actions is stated precisely; it is not represented
as the user manually clicking every page control.

| Case | User/AI-visible action | Transaction | Verified web/readback result |
|---|---|---|---|
| Fresh reload | Reload stable production | none | Disconnected; Connect Wallet remains top-right |
| Explicit provider routing | Open chooser and select OKX | none | Chooser showed detected OKX and MetaMask; selected OKX account only |
| Round 7 create | User signed create | `0x379d38dc…31722` | `FINALIZED`/GenVM `SUCCESS`; Round 7 appeared after authoritative refresh |
| Round 7 proposals | User signed both submissions | `0xdd07f586…5ca8d`, `0x89415bc8…547da` | Both six-step lifecycles reached Success; cohort readback `2/2` |
| Transient wallet/RPC failure | First Round 10 proposal attempt returned `Failed to fetch` before a hash | none | No write existed; exact OKX provider was reconnected before a safe retry |
| Safe retry | User signed retry after reconnect | `0x5bcb8cc9…f23b8` | `FINALIZED`/GenVM `SUCCESS`; exactly one DOI record was read back |
| Round 10 create and second proposal | User signed each write | `0x10f3c39e…71b49`, `0x690e0449…6682d` | Correct local deadline read back; cohort `2/2` |
| Lock | User signed after the on-chain deadline | `0xc80d7053…49078` | Round 10 read back `LOCKED` |
| Intelligent scoring | User signed once | `0x21000ddd…faef5` | Same hash finalized; allocation `1/1`, both scores `80/100`, deterministic tie order |
| Acknowledge winner | User signed award #0 | `0x5def8e7c…95495` | Six green steps; winner status `ACKNOWLEDGED`; screenshot supplied |
| Reload/reconnect | Reload exact production and explicitly select OKX again | none | Reload returned disconnected; Round 10 state recovered from contract |
| Finalize on application commit `ffb0cca…` | User signed finalization | `0x14938f59…852a5` | Went directly through six green steps without timeout/reconcile; Round 10 `FINAL` |

The transaction-lifecycle correction in `ffb0cca…` uses the Studionet-native
`getTransaction({ hash })` receipt shape, requires `FINALIZED` plus explicit
leader GenVM `SUCCESS`, and allows four minutes for normal intelligent
consensus before showing recovery controls. Reconciliation never resubmits a
write.

Final Round 10 authoritative state: one awarded/acknowledged proposal for
`10.1038/nphys1170` at `80/100` and one waitlisted proposal for
`10.1038/s41586-020-2649-2` at `80/100`; allocation is conserved at `1/1` and
phase is `FINAL`.

## GenLayer submission category and scorecard

Category: `PROJECT`

Validity gate: `PASS`

| Axis | Score | Verified evidence | Remaining weakness |
|---|---:|---|---|
| GenLayer fit | 4/5 | Validators fetch frozen rubric bytes and live canonical-DOI Crossref records, evaluate proposals by intelligent consensus, and commit ranking/allocation consequences on-chain. | Crossref metadata does not prove retraction status. |
| Contract quality | 4/5 | 43 contract tests plus Studionet evidence cover fail-closed evidence handling, deterministic ties, duplicate and authorization rejection, expiry/reallocation, conservation, finalization and same-round retry. | Intentionally frozen deployment requires replacement if a contract defect is found. |
| Engineering | 4/5 | Public incremental history, reproducible pinned contract test command, 40 frontend tests, typecheck/build, zero production audit findings, exact source hash and live source parity. | The production bundle reports a non-blocking size warning. |
| Frontend / UX | 4/5 | Real Studionet reads/writes, explicit EIP-6963 wallet chooser, disconnected reload, six-step lifecycle, hash preservation, no-resubmit reconciliation, and completed OKX Round 10 lifecycle through `FINAL`. | Initial multi-round reads can briefly show syncing/stale rows before converging. |

Overall evidence-based assessment: strong, complete GenLayer Project with real
consensus-critical allocation and verified end-to-end contract integration.

Submission recommendation: `READY`, subject to the mandatory independent final
review of the exact public documentation revision.

## Known limitations

- Crossref evidence proves exact canonical DOI matching, not retraction status.
- External evidence or validator disagreement deliberately leaves scoring retryable without a partial successful state.
- The contract is intentionally frozen. A source defect requiring contract changes would require a new deployment and refreshed evidence.
- Initial reads across many historical rounds may briefly display syncing state
  before authoritative data converges.
