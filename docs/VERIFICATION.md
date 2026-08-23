# Verification

## Exact release binding

- Reviewed implementation commit: `a913f9089613ed00f7805125e45bdff2a640a24c`
- Contract source SHA-256: `a1c2dbb593c5200a8221c46a89f331c30dbcc5b3497c53995132889d5db8c1ce`
- Studionet contract: `0xc9b4302f55C98134E10B34F73CF1A34aaFca1720`
- Deployment transaction: `0xc952d3b97edd87e74d1cf4cf003e85ba9fb119d956cfbafaec2fbbc60b22103d`
- [Explorer](https://explorer-studio.genlayer.com/address/0xc9b4302f55C98134E10B34F73CF1A34aaFca1720)
- Live web: `https://research-replication-queue-allocato.vercel.app`
- Vercel project: `gam9/research-replication-queue-allocator`
- Verified production deployment: `dpl_BVwzH7u6Ah7qi6wk71xN5ygNjaQn`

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

## Known limitations

- Crossref evidence proves exact canonical DOI matching, not retraction status.
- External evidence or validator disagreement deliberately leaves scoring retryable without a partial successful state.
- The contract is intentionally frozen. A source defect requiring contract changes would require a new deployment and refreshed evidence.
