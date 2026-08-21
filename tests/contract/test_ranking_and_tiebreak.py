import datetime

from .conftest import (
    RUBRIC_URI,
    RUBRIC_HASH,
    RUBRIC_TEXT,
    make_crossref_json,
    make_llm_json,
)


def _setup_round(contract, owner, vm, slot_budget=20, cohort_cap=8):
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


def test_tiebreak_levels_and_ineligible_ordering(
    direct_vm, deployed_contract, direct_owner, direct_accounts
):
    round_id = _setup_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        slot_budget=20,
        cohort_cap=6,
    )

    # We submit 6 proposals to test all tie-break levels and ineligibility:
    # Sub 0 (Account 0): DOI "10.1000/top", req 3. Score: 95. Feas: 24. (Clear winner)
    # Sub 1 (Account 1): DOI "10.1000/tie.feas.low", req 3. Score: 80 (20+20+20+20). Feas: 20.
    # Sub 2 (Account 2): DOI "10.1000/tie.feas.high", req 3. Score: 80 (19+19+19+23). Feas: 23. (Beats Sub 1 on feas)
    # Sub 3 (Account 3): DOI "10.1000/tie.slots.more", req 4. Score: 80 (19+19+19+23). Feas: 23. (Loses to Sub 2 on req slots)
    # Sub 4 (Account 4): DOI "10.1000/tie.zeta", req 3. Score: 80 (19+19+19+23). Feas: 23. (Loses to Sub 2 on DOI: "tie.zeta" > "tie.feas.high")
    # Sub 5 (Account 5): DOI "10.1000/ineligible", req 1. Score: 99. Feas: 24. Eligible: False. (Must be placed LAST)

    submissions_meta = [
        ("10.1000/top", 3, 24, 24, 24, 23, True, "STRONG"),
        ("10.1000/tie.feas.low", 3, 20, 20, 20, 20, True, "MODERATE"),
        ("10.1000/tie.feas.high", 3, 19, 19, 19, 23, True, "MODERATE"),
        ("10.1000/tie.slots.more", 4, 19, 19, 19, 23, True, "MODERATE"),
        ("10.1000/tie.zeta", 3, 19, 19, 19, 23, True, "MODERATE"),
        ("10.1000/ineligible", 1, 25, 25, 25, 24, False, "WEAK"),
    ]

    for idx, (doi, req, nov, imp, unc, feas, elig, code) in enumerate(
        submissions_meta
    ):
        direct_vm.sender = direct_accounts[idx]
        sub_id = deployed_contract.submit_proposal(
            round_id,
            doi,
            f"Proposal text for candidate #{idx} with sufficient length "
            + "x" * 60,
            req,
        )
        assert sub_id == idx

    # Lock round
    direct_vm.warp("2026-08-22T11:00:01Z")
    direct_vm.sender = direct_owner
    deployed_contract.lock_round(round_id)

    # Setup web mocks
    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    for doi, req, nov, imp, unc, feas, elig, code in submissions_meta:
        encoded_doi = doi.replace("/", "%2F")
        direct_vm.mock_web(
            f"https://api.crossref.org/works/{encoded_doi}",
            {
                "method": "GET",
                "status": 200,
                "body": make_crossref_json(doi, title=f"Study for {doi}"),
            },
        )
        direct_vm.mock_llm(
            f".*{doi}.*",
            make_llm_json(
                nov, imp, unc, feas, elig, code, f"Rationale for {doi}"
            ),
        )

    # Score round
    direct_vm.sender = direct_owner
    deployed_contract.score_round(round_id)

    expected_ranking = [0, 2, 4, 3, 1, 5]
    ranking = deployed_contract.get_ranking(round_id)
    assert ranking == expected_ranking

    # Verify each item from get_ranking_item
    for rank_idx, expected_sub_id in enumerate(expected_ranking):
        item = deployed_contract.get_ranking_item(round_id, rank_idx)
        assert item["submission_id"] == expected_sub_id

    # Verify ineligible sub received 0 slots
    sub_5 = deployed_contract.get_submission(round_id, 5)
    assert sub_5["awarded_slots"] == 0
    assert sub_5["status"] == "INELIGIBLE"
