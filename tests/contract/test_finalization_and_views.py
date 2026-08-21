import datetime
import pytest

from .conftest import (
    RUBRIC_URI,
    RUBRIC_HASH,
    RUBRIC_TEXT,
    make_crossref_json,
    make_llm_json,
)


def _setup_allocated_round(contract, owner, vm, alice, bob):
    vm.warp("2026-08-22T10:00:00Z")
    vm.sender = owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 3600

    round_id = contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=5,
        submission_deadline=deadline,
        claim_duration=7200,
        cohort_cap=3,
    )

    vm.sender = alice
    contract.submit_proposal(
        round_id, "10.1000/alice", "Alice proposal description " + "x" * 60, 3
    )

    vm.sender = bob
    contract.submit_proposal(
        round_id, "10.1000/bob", "Bob proposal description " + "x" * 60, 2
    )

    vm.warp("2026-08-22T11:00:01Z")
    vm.sender = owner
    contract.lock_round(round_id)

    vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Falice",
        {
            "method": "GET",
            "status": 200,
            "body": make_crossref_json("10.1000/alice", "Alice Study"),
        },
    )
    vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Fbob",
        {
            "method": "GET",
            "status": 200,
            "body": make_crossref_json("10.1000/bob", "Bob Study"),
        },
    )

    vm.mock_llm(
        ".*10.1000/alice.*",
        make_llm_json(23, 23, 23, 23, True, "STRONG", "Alice Rationale"),
    )
    vm.mock_llm(
        ".*10.1000/bob.*",
        make_llm_json(20, 20, 20, 20, True, "MODERATE", "Bob Rationale"),
    )

    contract.score_round(round_id)
    return round_id


def test_premature_finalization_rejected(
    direct_vm, deployed_contract, direct_owner, direct_alice, direct_bob, gl_vm
):
    # 1. Round in OPEN phase
    direct_vm.warp("2026-08-22T10:00:00Z")
    direct_vm.sender = direct_owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    round_id_open = deployed_contract.create_round(
        RUBRIC_URI, RUBRIC_HASH, 5, now_ts + 3600, 3600, 3
    )

    with pytest.raises(
        gl_vm.UserError, match="round cannot be finalized before allocation"
    ):
        deployed_contract.finalize_round(round_id_open)

    # 2. Round in ALLOCATED phase with active open claim window
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
    )

    with pytest.raises(
        gl_vm.UserError, match="active award claim window still open"
    ):
        deployed_contract.finalize_round(round_id)

    # 3. Round where award expired but not yet reallocated
    sub_0 = deployed_contract.get_submission(round_id, 0)
    expiry_dt = datetime.datetime.fromtimestamp(
        sub_0["claim_expiry"] + 10, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_dt.isoformat())

    with pytest.raises(
        gl_vm.UserError,
        match="expired award for submission .* must be reallocated first",
    ):
        deployed_contract.finalize_round(round_id)


def test_successful_finalization_and_immutability(
    direct_vm, deployed_contract, direct_owner, direct_alice, direct_bob, gl_vm
):
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
    )

    # Both applicants acknowledge awards
    direct_vm.sender = direct_alice
    deployed_contract.acknowledge_allocation(round_id, 0)

    direct_vm.sender = direct_bob
    deployed_contract.acknowledge_allocation(round_id, 1)

    # Permissionless finalization by anyone
    direct_vm.sender = direct_owner
    deployed_contract.finalize_round(round_id)

    round_info = deployed_contract.get_round(round_id)
    assert round_info["phase"] == "FINAL"

    # Verify immutable FINAL state prevents further state transitions
    # 1. Cannot finalize again
    with pytest.raises(
        gl_vm.UserError, match="round is already in immutable FINAL state"
    ):
        deployed_contract.finalize_round(round_id)

    # 2. Cannot lock
    with pytest.raises(gl_vm.UserError, match="round is not in OPEN phase"):
        deployed_contract.lock_round(round_id)

    # 3. Cannot submit proposals
    direct_vm.sender = direct_alice
    with pytest.raises(
        gl_vm.UserError, match="proposals can only be submitted in OPEN phase"
    ):
        deployed_contract.submit_proposal(
            round_id, "10.1000/late", "x" * 80, 2
        )

    # 4. Cannot score
    with pytest.raises(
        gl_vm.UserError, match="round must be in LOCKED phase to score"
    ):
        deployed_contract.score_round(round_id)

    # 5. Cannot acknowledge
    with pytest.raises(
        gl_vm.UserError,
        match="acknowledgement allowed only in ALLOCATED or CLAIM phase",
    ):
        deployed_contract.acknowledge_allocation(round_id, 0)

    # 6. Cannot reallocate
    with pytest.raises(
        gl_vm.UserError,
        match="reallocation allowed only in ALLOCATED or CLAIM phase",
    ):
        deployed_contract.reallocate_expired(round_id, 0)


def test_views_and_out_of_bounds_checks(
    direct_vm, deployed_contract, direct_owner, direct_alice, direct_bob, gl_vm
):
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
    )

    # 1. Round count
    assert deployed_contract.get_round_count() >= 1

    # 2. Querying nonexistent round -> UserError
    with pytest.raises(gl_vm.UserError, match="round does not exist"):
        deployed_contract.get_round(999)

    with pytest.raises(gl_vm.UserError, match="round does not exist"):
        deployed_contract.get_submission_count(999)

    # 3. Submission count
    assert deployed_contract.get_submission_count(round_id) == 2

    # 4. Out of bounds submission query
    with pytest.raises(gl_vm.UserError, match="submission does not exist"):
        deployed_contract.get_submission(round_id, 999)

    with pytest.raises(gl_vm.UserError, match="submission does not exist"):
        deployed_contract.get_submission(round_id, -1)

    # 5. Ranking and Ranking Items
    ranking = deployed_contract.get_ranking(round_id)
    assert ranking == [0, 1]

    rank_0_item = deployed_contract.get_ranking_item(round_id, 0)
    assert rank_0_item["submission_id"] == 0

    with pytest.raises(gl_vm.UserError, match="rank index out of bounds"):
        deployed_contract.get_ranking_item(round_id, 5)

    # 6. Waitlist
    waitlist = deployed_contract.get_waitlist(round_id)
    assert waitlist == []

    with pytest.raises(gl_vm.UserError, match="waitlist index out of bounds"):
        deployed_contract.get_waitlist_item(round_id, 0)

    # 7. Allocation status
    alloc_stat = deployed_contract.get_allocation_status(round_id, 0)
    assert alloc_stat["round_id"] == round_id
    assert alloc_stat["submission_id"] == 0
    assert alloc_stat["awarded_slots"] == 3
    assert alloc_stat["status"] == "AWARDED"

    # 8. Provenance readback
    prov = deployed_contract.get_provenance(round_id, 0)
    assert prov["round_id"] == round_id
    assert prov["submission_id"] == 0
    assert prov["rubric_uri"] == RUBRIC_URI
    assert prov["rubric_hash"] == RUBRIC_HASH
    assert prov["canonical_doi"] == "10.1000/alice"
    assert prov["evidence_status"] == "VERIFIED"
    assert prov["total_score"] == 92
    assert prov["rationale_code"] == "STRONG"
