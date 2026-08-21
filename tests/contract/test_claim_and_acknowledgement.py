import datetime
import pytest

from .conftest import (
    RUBRIC_URI,
    RUBRIC_HASH,
    RUBRIC_TEXT,
    make_crossref_json,
    make_llm_json,
)


def _setup_allocated_round(contract, owner, vm, alice, bob, charlie):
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
        cohort_cap=4,
    )

    vm.sender = alice
    contract.submit_proposal(
        round_id, "10.1000/alpha", "Alice proposal description " + "x" * 60, 3
    )

    vm.sender = bob
    contract.submit_proposal(
        round_id, "10.1000/beta", "Bob proposal description " + "x" * 60, 2
    )

    vm.sender = charlie
    contract.submit_proposal(
        round_id,
        "10.1000/gamma",
        "Charlie proposal description " + "x" * 60,
        2,
    )

    vm.warp("2026-08-22T11:00:01Z")
    vm.sender = owner
    contract.lock_round(round_id)

    vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    for doi in ("10.1000/alpha", "10.1000/beta", "10.1000/gamma"):
        encoded = doi.replace("/", "%2F")
        vm.mock_web(
            f"https://api.crossref.org/works/{encoded}",
            {
                "method": "GET",
                "status": 200,
                "body": make_crossref_json(doi, f"Study {doi}"),
            },
        )

    # Scores: Alice=90 (awarded 3), Bob=80 (awarded 2), Charlie=70 (waitlisted)
    vm.mock_llm(
        ".*10.1000/alpha.*",
        make_llm_json(23, 23, 22, 22, True, "STRONG", "Alice Rationale"),
    )
    vm.mock_llm(
        ".*10.1000/beta.*",
        make_llm_json(20, 20, 20, 20, True, "MODERATE", "Bob Rationale"),
    )
    vm.mock_llm(
        ".*10.1000/gamma.*",
        make_llm_json(18, 18, 17, 17, True, "MODERATE", "Charlie Rationale"),
    )

    contract.score_round(round_id)
    return round_id


def test_applicant_acknowledges_successfully_and_advances_phase(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
):
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    # Initial phase ALLOCATED
    r_before = deployed_contract.get_round(round_id)
    assert r_before["phase"] == "ALLOCATED"

    # Alice acknowledges award 0
    direct_vm.sender = direct_alice
    deployed_contract.acknowledge_allocation(round_id, 0)

    # Phase advances to CLAIM
    r_after = deployed_contract.get_round(round_id)
    assert r_after["phase"] == "CLAIM"

    # Alice submission status is ACKNOWLEDGED
    sub_0 = deployed_contract.get_submission(round_id, 0)
    assert sub_0["acknowledged"] is True
    assert sub_0["status"] == "ACKNOWLEDGED"


def test_idempotency_double_acknowledgement(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
):
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    direct_vm.sender = direct_alice
    deployed_contract.acknowledge_allocation(round_id, 0)
    sub_first = deployed_contract.get_submission(round_id, 0)
    assert sub_first["acknowledged"] is True

    # Call acknowledge second time -> succeeds idempotently
    deployed_contract.acknowledge_allocation(round_id, 0)
    sub_second = deployed_contract.get_submission(round_id, 0)
    assert sub_second["acknowledged"] is True
    assert sub_second["status"] == "ACKNOWLEDGED"


def test_non_applicant_acknowledgement_rejected(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
    gl_vm,
):
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    # Bob tries to acknowledge Alice's submission 0
    direct_vm.sender = direct_bob
    with pytest.raises(
        gl_vm.UserError, match="only the applicant can acknowledge allocation"
    ):
        deployed_contract.acknowledge_allocation(round_id, 0)

    # Owner tries to acknowledge Alice's submission 0
    direct_vm.sender = direct_owner
    with pytest.raises(
        gl_vm.UserError, match="only the applicant can acknowledge allocation"
    ):
        deployed_contract.acknowledge_allocation(round_id, 0)


def test_unawarded_or_waitlisted_acknowledgement_rejected(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
    gl_vm,
):
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    # Charlie (submission 2) is waitlisted (0 awarded slots)
    direct_vm.sender = direct_charlie
    with pytest.raises(
        gl_vm.UserError, match="submission has no active award to acknowledge"
    ):
        deployed_contract.acknowledge_allocation(round_id, 2)


def test_exact_claim_expiry_boundaries_for_acknowledgement(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
    gl_vm,
):
    """
    Test exact boundary ticks for acknowledgement:
    - expiry - 1: SUCCEEDS (still inside claim window)
    - expiry: FAILS (now_ts >= expiry, window closed)
    - expiry + 1: FAILS (expired)
    """
    # 1. Test at expiry - 1: SUCCEEDS
    round_id = _setup_allocated_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )
    sub_0 = deployed_contract.get_submission(round_id, 0)
    expiry = sub_0["claim_expiry"]

    # Warp to expiry - 1
    expiry_minus_1_dt = datetime.datetime.fromtimestamp(
        expiry - 1, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_minus_1_dt.isoformat())
    direct_vm.sender = direct_alice
    deployed_contract.acknowledge_allocation(round_id, 0)
    assert deployed_contract.get_submission(round_id, 0)["acknowledged"] is True

    # 2. Test at exact expiry: FAILS
    # Bob (submission 1) has not yet acknowledged
    direct_vm.sender = direct_bob
    expiry_exact_dt = datetime.datetime.fromtimestamp(
        expiry, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_exact_dt.isoformat())
    with pytest.raises(gl_vm.UserError, match="claim window has expired"):
        deployed_contract.acknowledge_allocation(round_id, 1)

    # 3. Test at expiry + 1: FAILS
    expiry_plus_1_dt = datetime.datetime.fromtimestamp(
        expiry + 1, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_plus_1_dt.isoformat())
    with pytest.raises(gl_vm.UserError, match="claim window has expired"):
        deployed_contract.acknowledge_allocation(round_id, 1)
