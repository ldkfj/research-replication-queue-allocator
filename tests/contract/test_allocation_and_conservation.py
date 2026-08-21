import datetime

from .conftest import (
    RUBRIC_URI,
    RUBRIC_HASH,
    RUBRIC_TEXT,
    make_crossref_json,
    make_llm_json,
)


def _setup_round(contract, owner, vm, slot_budget=5, cohort_cap=4):
    vm.warp("2026-08-22T10:00:00Z")
    vm.sender = owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 3600

    return contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=slot_budget,
        submission_deadline=deadline,
        claim_duration=7200,
        cohort_cap=cohort_cap,
    )


def test_full_award_only_and_skipping_over_requests(
    direct_vm, deployed_contract, direct_owner, direct_accounts
):
    """
    Budget = 5 slots.
    Rank 0: Sub 0 requests 3 -> Awarded 3 (Remaining = 2)
    Rank 1: Sub 1 requests 3 -> Cannot fit 3 in 2 -> Awarded 0, WAITLISTED (Remaining = 2)
    Rank 2: Sub 2 requests 2 -> Fits 2 in 2 -> Awarded 2 (Remaining = 0)
    Rank 3: Sub 3 requests 1 -> Cannot fit in 0 -> Awarded 0, WAITLISTED (Remaining = 0)
    """
    round_id = _setup_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        slot_budget=5,
        cohort_cap=4,
    )

    # In OPEN phase, verify invariant
    r_open = deployed_contract.get_round(round_id)
    assert (
        r_open["awarded_slots"] + r_open["available_slots"]
        == r_open["slot_budget"]
    )
    assert r_open["awarded_slots"] == 0
    assert r_open["available_slots"] == 5

    # Submissions
    submissions = [
        ("10.1000/sub0", 3, 24, 24, 24, 24, True, "STRONG"),
        ("10.1000/sub1", 3, 22, 22, 22, 22, True, "STRONG"),
        ("10.1000/sub2", 2, 20, 20, 20, 20, True, "MODERATE"),
        ("10.1000/sub3", 1, 18, 18, 18, 18, True, "MODERATE"),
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

    # Lock round
    direct_vm.warp("2026-08-22T11:00:01Z")
    direct_vm.sender = direct_owner
    deployed_contract.lock_round(round_id)

    # In LOCKED phase, verify invariant
    r_locked = deployed_contract.get_round(round_id)
    assert (
        r_locked["awarded_slots"] + r_locked["available_slots"]
        == r_locked["slot_budget"]
    )
    assert r_locked["awarded_slots"] == 0
    assert r_locked["available_slots"] == 5

    # Web and LLM mocks
    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    for doi, req, nov, imp, unc, feas, elig, code in submissions:
        encoded_doi = doi.replace("/", "%2F")
        direct_vm.mock_web(
            f"https://api.crossref.org/works/{encoded_doi}",
            {
                "method": "GET",
                "status": 200,
                "body": make_crossref_json(doi, title=f"Title for {doi}"),
            },
        )
        direct_vm.mock_llm(
            f".*{doi}.*",
            make_llm_json(
                nov, imp, unc, feas, elig, code, f"Rationale for {doi}"
            ),
        )

    # Score and allocate
    deployed_contract.score_round(round_id)

    # In ALLOCATED phase, verify invariant
    r_alloc = deployed_contract.get_round(round_id)
    assert (
        r_alloc["awarded_slots"] + r_alloc["available_slots"]
        == r_alloc["slot_budget"]
    )
    assert r_alloc["awarded_slots"] == 5
    assert r_alloc["available_slots"] == 0

    # Verify ranking and individual submissions
    assert deployed_contract.get_ranking(round_id) == [0, 1, 2, 3]
    assert deployed_contract.get_waitlist(round_id) == [1, 3]

    sub_0 = deployed_contract.get_submission(round_id, 0)
    assert sub_0["awarded_slots"] == 3
    assert sub_0["status"] == "AWARDED"

    sub_1 = deployed_contract.get_submission(round_id, 1)
    assert sub_1["awarded_slots"] == 0
    assert sub_1["status"] == "WAITLISTED"

    sub_2 = deployed_contract.get_submission(round_id, 2)
    assert sub_2["awarded_slots"] == 2
    assert sub_2["status"] == "AWARDED"

    sub_3 = deployed_contract.get_submission(round_id, 3)
    assert sub_3["awarded_slots"] == 0
    assert sub_3["status"] == "WAITLISTED"


def test_budget_leftover_when_no_candidate_fits(
    direct_vm, deployed_contract, direct_owner, direct_accounts
):
    """
    Budget = 7 slots.
    Rank 0: Sub 0 requests 4 -> Awarded 4 (Remaining = 3)
    Rank 1: Sub 1 requests 5 -> Cannot fit in 3 -> Awarded 0, WAITLISTED (Remaining = 3)
    Rank 2: Sub 2 requests 4 -> Cannot fit in 3 -> Awarded 0, WAITLISTED (Remaining = 3)
    Available slots = 3. Awarded slots = 4. Total = 7.
    """
    round_id = _setup_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        slot_budget=7,
        cohort_cap=3,
    )

    submissions = [
        ("10.1000/fit-alpha", 4, 25, 25, 25, 25, True, "STRONG"),
        ("10.1000/fit-beta", 5, 22, 22, 22, 22, True, "STRONG"),
        ("10.1000/fit-gamma", 4, 20, 20, 20, 20, True, "MODERATE"),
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
        encoded_doi = doi.replace("/", "%2F")
        direct_vm.mock_web(
            f"https://api.crossref.org/works/{encoded_doi}",
            {
                "method": "GET",
                "status": 200,
                "body": make_crossref_json(doi, title=f"Title for {doi}"),
            },
        )
        direct_vm.mock_llm(
            f".*{doi}.*",
            make_llm_json(
                nov, imp, unc, feas, elig, code, f"Rationale for {doi}"
            ),
        )

    deployed_contract.score_round(round_id)

    r = deployed_contract.get_round(round_id)
    assert r["awarded_slots"] == 4
    assert r["available_slots"] == 3
    assert r["slot_budget"] == 7
    assert r["awarded_slots"] + r["available_slots"] == r["slot_budget"]

    assert deployed_contract.get_waitlist(round_id) == [1, 2]
