import datetime
import pytest

from .conftest import (
    RUBRIC_URI,
    RUBRIC_HASH,
    RUBRIC_TEXT,
    make_crossref_json,
    make_llm_json,
)


def _setup_allocated_round(contract, owner, vm, accounts):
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

    submissions = [
        ("10.1000/sub0", 3, 24, 24, 24, 24, True, "STRONG"),  # Score 96 -> Awarded 3
        ("10.1000/sub1", 2, 22, 22, 22, 22, True, "STRONG"),  # Score 88 -> Awarded 2
        ("10.1000/sub2", 2, 20, 20, 20, 20, True, "MODERATE"),  # Score 80 -> Waitlisted
        ("10.1000/sub3", 1, 18, 18, 18, 18, True, "MODERATE"),  # Score 72 -> Waitlisted
    ]

    for idx, (doi, req, nov, imp, unc, feas, elig, code) in enumerate(
        submissions
    ):
        vm.sender = accounts[idx]
        contract.submit_proposal(
            round_id,
            doi,
            f"Proposal description for candidate #{idx} with length "
            + "x" * 60,
            req,
        )

    vm.warp("2026-08-22T11:00:01Z")
    vm.sender = owner
    contract.lock_round(round_id)

    vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    for doi, req, nov, imp, unc, feas, elig, code in submissions:
        encoded = doi.replace("/", "%2F")
        vm.mock_web(
            f"https://api.crossref.org/works/{encoded}",
            {
                "method": "GET",
                "status": 200,
                "body": make_crossref_json(doi, f"Study {doi}"),
            },
        )
        vm.mock_llm(
            f".*{doi}.*",
            make_llm_json(
                nov, imp, unc, feas, elig, code, f"Rationale {doi}"
            ),
        )

    contract.score_round(round_id)
    return round_id


def test_cannot_reallocate_before_claim_expiry(
    direct_vm, deployed_contract, direct_owner, direct_accounts, gl_vm
):
    round_id = _setup_allocated_round(
        deployed_contract, direct_owner, direct_vm, direct_accounts
    )

    # Calling reallocate_expired while within claim window -> rejected
    direct_vm.sender = direct_accounts[3]
    with pytest.raises(
        gl_vm.UserError, match="cannot reallocate before claim expiry"
    ):
        deployed_contract.reallocate_expired(round_id, 0)


def test_cannot_reallocate_acknowledged_award(
    direct_vm, deployed_contract, direct_owner, direct_accounts, gl_vm
):
    round_id = _setup_allocated_round(
        deployed_contract, direct_owner, direct_vm, direct_accounts
    )

    # Sub 0 acknowledges
    direct_vm.sender = direct_accounts[0]
    deployed_contract.acknowledge_allocation(round_id, 0)

    # Warp past expiry
    sub_0 = deployed_contract.get_submission(round_id, 0)
    expiry_dt = datetime.datetime.fromtimestamp(
        sub_0["claim_expiry"] + 10, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_dt.isoformat())

    # Reallocate must fail
    direct_vm.sender = direct_accounts[3]
    with pytest.raises(
        gl_vm.UserError, match="cannot reallocate an acknowledged award"
    ):
        deployed_contract.reallocate_expired(round_id, 0)


def test_exact_expiry_boundaries_for_reallocation(
    direct_vm, deployed_contract, direct_owner, direct_accounts, gl_vm
):
    """
    Test exact boundary ticks for reallocation:
    - expiry - 1: FAILS (now_ts < expiry)
    - expiry: SUCCEEDS (now_ts >= expiry)
    """
    round_id = _setup_allocated_round(
        deployed_contract, direct_owner, direct_vm, direct_accounts
    )
    sub_0 = deployed_contract.get_submission(round_id, 0)
    expiry = sub_0["claim_expiry"]

    # 1. At expiry - 1 -> FAILS
    expiry_minus_1_dt = datetime.datetime.fromtimestamp(
        expiry - 1, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_minus_1_dt.isoformat())
    direct_vm.sender = direct_accounts[3]
    with pytest.raises(
        gl_vm.UserError, match="cannot reallocate before claim expiry"
    ):
        deployed_contract.reallocate_expired(round_id, 0)

    # 2. At exact expiry -> SUCCEEDS
    expiry_exact_dt = datetime.datetime.fromtimestamp(
        expiry, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_exact_dt.isoformat())
    deployed_contract.reallocate_expired(round_id, 0)

    sub_0_after = deployed_contract.get_submission(round_id, 0)
    assert sub_0_after["awarded_slots"] == 0
    assert sub_0_after["revoked"] is True
    assert sub_0_after["status"] == "REVOKED_EXPIRED"


def test_successful_reallocation_to_waitlisted_candidate(
    direct_vm, deployed_contract, direct_owner, direct_accounts
):
    round_id = _setup_allocated_round(
        deployed_contract, direct_owner, direct_vm, direct_accounts
    )

    sub_0 = deployed_contract.get_submission(round_id, 0)
    expiry = sub_0["claim_expiry"]

    # Warp past expiry (+10 seconds)
    expiry_dt = datetime.datetime.fromtimestamp(
        expiry + 10, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_dt.isoformat())

    # Sub 3 permissionlessly triggers reallocation of Sub 0
    direct_vm.sender = direct_accounts[3]
    deployed_contract.reallocate_expired(round_id, 0)

    # Sub 0 is now revoked / expired
    sub_0_after = deployed_contract.get_submission(round_id, 0)
    assert sub_0_after["awarded_slots"] == 0
    assert sub_0_after["revoked"] is True
    assert sub_0_after["status"] == "REVOKED_EXPIRED"

    # Sub 2 (first in waitlist, requested 2 slots <= 3 freed) receives 2 slots
    sub_2_after = deployed_contract.get_submission(round_id, 2)
    assert sub_2_after["awarded_slots"] == 2
    assert sub_2_after["status"] == "AWARDED_REALLOCATION"
    assert sub_2_after["acknowledged"] is False
    assert sub_2_after["claim_expiry"] > expiry

    # Round totals: Sub 1 has 2, Sub 2 has 2 -> awarded 4, available 1. Total = 5 (conserved)
    r = deployed_contract.get_round(round_id)
    assert r["awarded_slots"] == 4
    assert r["available_slots"] == 1
    assert r["awarded_slots"] + r["available_slots"] == r["slot_budget"]

    # Sub 2 can now acknowledge
    direct_vm.sender = direct_accounts[2]
    deployed_contract.acknowledge_allocation(round_id, 2)
    assert (
        deployed_contract.get_submission(round_id, 2)["acknowledged"] is True
    )


def test_reallocation_skips_waitlist_candidate_that_does_not_fit(
    direct_vm, deployed_contract, direct_owner, direct_accounts
):
    """
    Sub 1 (awarded 2) expires.
    Freed slots = 2.
    Waitlist candidate 0: req 4 (does not fit in 2) -> skipped.
    Waitlist candidate 1: req 2 (fits in 2) -> awarded.
    """
    direct_vm.warp("2026-08-22T10:00:00Z")
    direct_vm.sender = direct_owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 3600

    round_id = deployed_contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=5,
        submission_deadline=deadline,
        claim_duration=7200,
        cohort_cap=4,
    )

    submissions = [
        ("10.1000/top3", 3, 24, 24, 24, 24, True, "STRONG"),  # Sub 0 -> awarded 3
        ("10.1000/mid2", 2, 22, 22, 22, 22, True, "STRONG"),  # Sub 1 -> awarded 2
        ("10.1000/big4", 4, 20, 20, 20, 20, True, "MODERATE"),  # Sub 2 -> waitlisted (req 4)
        ("10.1000/fit2", 2, 18, 18, 18, 18, True, "MODERATE"),  # Sub 3 -> waitlisted (req 2)
    ]

    for idx, (doi, req, nov, imp, unc, feas, elig, code) in enumerate(
        submissions
    ):
        direct_vm.sender = direct_accounts[idx]
        deployed_contract.submit_proposal(
            round_id,
            doi,
            f"Proposal description for candidate #{idx} with length "
            + "x" * 60,
            req,
        )

    direct_vm.warp("2026-08-22T11:00:01Z")
    direct_vm.sender = direct_owner
    deployed_contract.lock_round(round_id)

    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    for doi, req, nov, imp, unc, feas, elig, code in submissions:
        encoded = doi.replace("/", "%2F")
        direct_vm.mock_web(
            f"https://api.crossref.org/works/{encoded}",
            {
                "method": "GET",
                "status": 200,
                "body": make_crossref_json(doi, f"Study {doi}"),
            },
        )
        direct_vm.mock_llm(
            f".*{doi}.*",
            make_llm_json(
                nov, imp, unc, feas, elig, code, f"Rationale {doi}"
            ),
        )

    deployed_contract.score_round(round_id)

    # Sub 1 expires
    sub_1 = deployed_contract.get_submission(round_id, 1)
    expiry = sub_1["claim_expiry"]
    expiry_dt = datetime.datetime.fromtimestamp(
        expiry + 10, tz=datetime.timezone.utc
    )
    direct_vm.warp(expiry_dt.isoformat())

    # Trigger reallocation of Sub 1
    direct_vm.sender = direct_accounts[0]
    deployed_contract.reallocate_expired(round_id, 1)

    # Sub 2 (req 4) could not fit in 2 -> still WAITLISTED with 0 slots
    sub_2_after = deployed_contract.get_submission(round_id, 2)
    assert sub_2_after["awarded_slots"] == 0
    assert sub_2_after["status"] == "WAITLISTED"

    # Sub 3 (req 2) fits in 2 -> receives award
    sub_3_after = deployed_contract.get_submission(round_id, 3)
    assert sub_3_after["awarded_slots"] == 2
    assert sub_3_after["status"] == "AWARDED_REALLOCATION"
