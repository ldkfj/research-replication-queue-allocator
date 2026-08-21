import datetime
import pytest

from .conftest import RUBRIC_URI, RUBRIC_HASH


def _create_open_round(contract, owner, vm, cohort_cap=5, slot_budget=10):
    vm.warp("2026-08-22T10:00:00Z")
    vm.sender = owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    return contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=slot_budget,
        submission_deadline=now_ts + 7200,
        claim_duration=3600,
        cohort_cap=cohort_cap,
    )


def test_doi_normalization_variants(
    direct_vm, deployed_contract, direct_owner, direct_accounts
):
    round_id = _create_open_round(
        deployed_contract, direct_owner, direct_vm, cohort_cap=6
    )

    test_cases = [
        ("https://doi.org/10.1000/one", "10.1000/one"),
        ("http://doi.org/10.1000/two", "10.1000/two"),
        ("doi:10.1000/three", "10.1000/three"),
        ("/10.1000/four", "10.1000/four"),
        ("  10.1000/five  ", "10.1000/five"),
        ("10.1000/SIX.UPPER", "10.1000/six.upper"),
    ]

    for idx, (raw_doi, expected_canonical) in enumerate(test_cases):
        direct_vm.sender = direct_accounts[idx]
        sub_id = deployed_contract.submit_proposal(
            round_id,
            raw_doi,
            "Valid replication proposal description " + "x" * 60,
            2,
        )
        assert sub_id == idx
        sub = deployed_contract.get_submission(round_id, sub_id)
        assert sub["canonical_doi"] == expected_canonical
        assert (
            sub["crossref_url"]
            == f"https://api.crossref.org/works/{expected_canonical.replace('/', '%2F')}"
        )


def test_doi_malformed_rejection(
    direct_vm, deployed_contract, direct_owner, direct_alice, gl_vm
):
    round_id = _create_open_round(deployed_contract, direct_owner, direct_vm)
    direct_vm.sender = direct_alice

    malformed_cases = [
        ("", "invalid DOI length"),
        ("   ", "invalid DOI length"),
        ("https://doi.org/", "invalid DOI length"),
        ("doi:", "invalid DOI length"),
        ("10.1000/test?param=1", "forbidden whitespace, query, or fragment"),
        ("10.1000/test#fragment", "forbidden whitespace, query, or fragment"),
        ("10.1000/has space", "forbidden whitespace, query, or fragment"),
        ("10.1000/has\ttab", "forbidden whitespace, query, or fragment"),
        ("10.1000/has\nnewline", "forbidden whitespace, query, or fragment"),
        ("10.1000/" + ("x" * 200), "invalid DOI length"),
    ]

    for bad_doi, err_msg in malformed_cases:
        with pytest.raises(gl_vm.UserError, match=err_msg):
            deployed_contract.submit_proposal(
                round_id,
                bad_doi,
                "Valid replication proposal description " + "x" * 60,
                2,
            )


def test_duplicate_doi_same_round_rejected(
    direct_vm, deployed_contract, direct_owner, direct_alice, direct_bob, gl_vm
):
    round_id = _create_open_round(deployed_contract, direct_owner, direct_vm)

    direct_vm.sender = direct_alice
    deployed_contract.submit_proposal(
        round_id,
        "https://doi.org/10.1000/duplicate.target",
        "First proposal on this target " + "x" * 60,
        2,
    )

    # Bob tries to submit the same DOI (with different formatting/casing)
    direct_vm.sender = direct_bob
    with pytest.raises(gl_vm.UserError, match="duplicate DOI in round"):
        deployed_contract.submit_proposal(
            round_id,
            "doi:10.1000/DUPLICATE.TARGET",
            "Second proposal on same target " + "x" * 60,
            2,
        )


def test_same_doi_later_round_allowed(
    direct_vm, deployed_contract, direct_owner, direct_alice, direct_bob
):
    round_id_1 = _create_open_round(deployed_contract, direct_owner, direct_vm)
    round_id_2 = _create_open_round(deployed_contract, direct_owner, direct_vm)

    # Submit in round 0
    direct_vm.sender = direct_alice
    deployed_contract.submit_proposal(
        round_id_1,
        "10.1000/reused.target",
        "Proposal in round 0 " + "x" * 70,
        2,
    )

    # Submit same DOI in round 1 by Bob -> should succeed
    direct_vm.sender = direct_bob
    sub_id = deployed_contract.submit_proposal(
        round_id_2,
        "10.1000/reused.target",
        "Proposal in round 1 " + "x" * 70,
        2,
    )
    assert sub_id == 0


def test_proposal_text_bounds(
    direct_vm, deployed_contract, direct_owner, direct_alice, gl_vm
):
    round_id = _create_open_round(deployed_contract, direct_owner, direct_vm)
    direct_vm.sender = direct_alice

    # Text too short (<80 chars)
    with pytest.raises(
        gl_vm.UserError, match="between 80 and 2000 characters"
    ):
        deployed_contract.submit_proposal(
            round_id,
            "10.1000/short",
            "Too short" * 5,  # 45 chars
            2,
        )

    # Text too long (>2000 chars)
    with pytest.raises(
        gl_vm.UserError, match="between 80 and 2000 characters"
    ):
        deployed_contract.submit_proposal(
            round_id,
            "10.1000/long",
            "x" * 2001,
            2,
        )

    # Exactly 80 chars -> succeeds
    sub_1 = deployed_contract.submit_proposal(
        round_id,
        "10.1000/exact80",
        "x" * 80,
        2,
    )
    assert sub_1 == 0

    # Exactly 2000 chars -> succeeds
    sub_2 = deployed_contract.submit_proposal(
        round_id,
        "10.1000/exact2000",
        "y" * 2000,
        2,
    )
    assert sub_2 == 1


def test_requested_slots_bounds(
    direct_vm, deployed_contract, direct_owner, direct_alice, gl_vm
):
    round_id = _create_open_round(
        deployed_contract, direct_owner, direct_vm, slot_budget=5
    )
    direct_vm.sender = direct_alice

    # 0 slots -> rejected
    with pytest.raises(
        gl_vm.UserError, match="requested_slots must be between 1 and 5"
    ):
        deployed_contract.submit_proposal(
            round_id,
            "10.1000/slots0",
            "Valid proposal text length " + "x" * 60,
            0,
        )

    # 6 slots (>5) -> rejected
    with pytest.raises(
        gl_vm.UserError, match="requested_slots must be between 1 and 5"
    ):
        deployed_contract.submit_proposal(
            round_id,
            "10.1000/slots6",
            "Valid proposal text length " + "x" * 60,
            6,
        )

    # 5 slots (exact max) -> succeeds
    sub_id = deployed_contract.submit_proposal(
        round_id,
        "10.1000/slots5",
        "Valid proposal text length " + "x" * 60,
        5,
    )
    assert sub_id == 0


def test_cohort_cap_enforcement(
    direct_vm, deployed_contract, direct_owner, direct_accounts, gl_vm
):
    cap = 3
    round_id = _create_open_round(
        deployed_contract, direct_owner, direct_vm, cohort_cap=cap
    )

    for i in range(cap):
        direct_vm.sender = direct_accounts[i]
        deployed_contract.submit_proposal(
            round_id,
            f"10.1000/cohort.{i}",
            f"Valid proposal text length for #{i} " + "x" * 60,
            2,
        )

    # 4th submission exceeds cap
    direct_vm.sender = direct_accounts[cap]
    with pytest.raises(gl_vm.UserError, match="cohort cap reached"):
        deployed_contract.submit_proposal(
            round_id,
            "10.1000/cohort.overflow",
            "Valid proposal text length for overflow " + "x" * 60,
            2,
        )
