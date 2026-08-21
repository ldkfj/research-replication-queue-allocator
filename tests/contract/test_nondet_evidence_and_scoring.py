import datetime
import json
import pytest

from .conftest import (
    RUBRIC_URI,
    RUBRIC_HASH,
    RUBRIC_TEXT,
    make_crossref_json,
    make_llm_json,
)


def _setup_locked_round(contract, owner, vm, alice, bob, charlie):
    vm.warp("2026-08-22T10:00:00Z")
    vm.sender = owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 3600

    round_id = contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=6,
        submission_deadline=deadline,
        claim_duration=7200,
        cohort_cap=4,
    )

    vm.sender = alice
    contract.submit_proposal(
        round_id,
        "10.1000/alpha",
        "Alice replication proposal details " + "x" * 60,
        3,
    )

    vm.sender = bob
    contract.submit_proposal(
        round_id,
        "10.1000/beta",
        "Bob replication proposal details " + "x" * 60,
        3,
    )

    vm.sender = charlie
    contract.submit_proposal(
        round_id,
        "10.1000/gamma",
        "Charlie replication proposal details " + "x" * 60,
        2,
    )

    vm.warp("2026-08-22T11:00:01Z")
    vm.sender = owner
    contract.lock_round(round_id)

    return round_id


def test_rubric_hash_mismatch_fails_safely(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
    gl_vm,
):
    round_id = _setup_locked_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    tampered_rubric = "Tampered rubric text without valid criteria."
    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": tampered_rubric}
    )

    with pytest.raises(gl_vm.UserError, match="rubric hash mismatch"):
        deployed_contract.score_round(round_id)

    round_info = deployed_contract.get_round(round_id)
    assert round_info["phase"] == "LOCKED"
    assert round_info["awarded_slots"] == 0
    assert round_info["scored_at"] == 0


def test_crossref_malformed_json_fails_safely(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
    gl_vm,
):
    round_id = _setup_locked_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    direct_vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Falpha",
        {
            "method": "GET",
            "status": 200,
            "body": "<html><body>502 Bad Gateway</body></html>",
        },
    )

    with pytest.raises(gl_vm.UserError, match="malformed Crossref JSON"):
        deployed_contract.score_round(round_id)

    round_info = deployed_contract.get_round(round_id)
    assert round_info["phase"] == "LOCKED"


def test_crossref_doi_mismatch_fails_safely(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
    gl_vm,
):
    round_id = _setup_locked_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )

    mismatched_json = make_crossref_json(
        "10.1000/wrong-target", title="Wrong Paper"
    )
    direct_vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Falpha",
        {"method": "GET", "status": 200, "body": mismatched_json},
    )

    with pytest.raises(gl_vm.UserError, match="Crossref DOI mismatch"):
        deployed_contract.score_round(round_id)

    round_info = deployed_contract.get_round(round_id)
    assert round_info["phase"] == "LOCKED"


@pytest.mark.parametrize(
    "bad_payload, expected_err",
    [
        (
            json.dumps({
                "novelty": 20,
                "impact": 20,
                "uncertainty": 20,
                "eligible": True,
                "rationale_code": "STRONG",
                "rationale_text": "Good",
            }),
            "LLM JSON missing required fields",
        ),
        (
            json.dumps({
                "novelty": True,
                "impact": 20,
                "uncertainty": 20,
                "feasibility": 20,
                "eligible": True,
                "rationale_code": "STRONG",
                "rationale_text": "Good",
            }),
            "dimension score novelty must be an integer",
        ),
        (
            make_llm_json(novelty=-1),
            "dimension score novelty must be between 0 and 25",
        ),
        (
            make_llm_json(feasibility=26),
            "dimension score feasibility must be between 0 and 25",
        ),
        (
            json.dumps({
                "novelty": 20,
                "impact": 20,
                "uncertainty": 20,
                "feasibility": 20,
                "eligible": "true",
                "rationale_code": "STRONG",
                "rationale_text": "Good",
            }),
            "eligible must be a boolean",
        ),
        (
            make_llm_json(rationale_code="EXCELLENT"),
            "invalid rationale_code",
        ),
        (
            make_llm_json(rationale_text="   "),
            "rationale_text must be between 1 and 300",
        ),
        (
            make_llm_json(rationale_text="x" * 301),
            "rationale_text must be between 1 and 300",
        ),
        (
            "This is not json at all",
            "LLM response contains no JSON object",
        ),
    ],
)
def test_fail_closed_llm_malformed_outputs(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
    gl_vm,
    bad_payload,
    expected_err,
):
    round_id = _setup_locked_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    for doi in ("10.1000/alpha", "10.1000/beta", "10.1000/gamma"):
        encoded = doi.replace("/", "%2F")
        direct_vm.mock_web(
            f"https://api.crossref.org/works/{encoded}",
            {
                "method": "GET",
                "status": 200,
                "body": make_crossref_json(doi, f"Study {doi}"),
            },
        )

    direct_vm.mock_llm(".*10.1000/alpha.*", bad_payload)
    with pytest.raises(gl_vm.UserError, match=expected_err):
        deployed_contract.score_round(round_id)


def test_happy_cohort_scoring_and_provenance_persistence(
    direct_vm,
    deployed_contract,
    direct_owner,
    direct_alice,
    direct_bob,
    direct_charlie,
):
    round_id = _setup_locked_round(
        deployed_contract,
        direct_owner,
        direct_vm,
        direct_alice,
        direct_bob,
        direct_charlie,
    )

    # 1. Mock Rubric
    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )

    # 2. Mock Crossref endpoints
    direct_vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Falpha",
        {
            "method": "GET",
            "status": 200,
            "body": make_crossref_json("10.1000/alpha", title="Alpha Study"),
        },
    )
    direct_vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Fbeta",
        {
            "method": "GET",
            "status": 200,
            "body": make_crossref_json("10.1000/beta", title="Beta Study"),
        },
    )
    direct_vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Fgamma",
        {
            "method": "GET",
            "status": 200,
            "body": make_crossref_json("10.1000/gamma", title="Gamma Study"),
        },
    )

    # 3. Mock LLM evaluations
    direct_vm.mock_llm(
        ".*10.1000/alpha.*",
        make_llm_json(
            22,
            22,
            22,
            22,
            True,
            "STRONG",
            "High impact alpha replication",
        ),
    )
    direct_vm.mock_llm(
        ".*10.1000/beta.*",
        make_llm_json(
            20, 20, 20, 20, True, "MODERATE", "Solid beta replication"
        ),
    )
    direct_vm.mock_llm(
        ".*10.1000/gamma.*",
        make_llm_json(18, 18, 18, 18, True, "MODERATE", "Gamma replication"),
    )

    # Permissionless trigger
    direct_vm.sender = direct_charlie
    deployed_contract.score_round(round_id)

    # Verify Round state
    round_info = deployed_contract.get_round(round_id)
    assert round_info["phase"] == "ALLOCATED"
    assert round_info["awarded_slots"] == 6
    assert round_info["available_slots"] == 0
    assert round_info["scored_at"] > 0

    # Verify Ranking
    ranking = deployed_contract.get_ranking(round_id)
    assert ranking == [0, 1, 2]

    # Verify Waitlist
    waitlist = deployed_contract.get_waitlist(round_id)
    assert waitlist == [2]

    # Verify Submissions
    sub_0 = deployed_contract.get_submission(round_id, 0)
    assert sub_0["awarded_slots"] == 3
    assert sub_0["status"] == "AWARDED"
    assert sub_0["claim_expiry"] == round_info["scored_at"] + 7200

    sub_1 = deployed_contract.get_submission(round_id, 1)
    assert sub_1["awarded_slots"] == 3
    assert sub_1["status"] == "AWARDED"

    sub_2 = deployed_contract.get_submission(round_id, 2)
    assert sub_2["awarded_slots"] == 0
    assert sub_2["status"] == "WAITLISTED"

    # Verify Provenance with evidence_status: "VERIFIED"
    prov_0 = deployed_contract.get_provenance(round_id, 0)
    assert prov_0["rubric_uri"] == RUBRIC_URI
    assert prov_0["rubric_hash"] == RUBRIC_HASH
    assert prov_0["canonical_doi"] == "10.1000/alpha"
    assert (
        prov_0["crossref_url"]
        == "https://api.crossref.org/works/10.1000%2Falpha"
    )
    assert prov_0["evidence_status"] == "VERIFIED"
    assert prov_0["total_score"] == 88
    assert prov_0["novelty"] == 22
    assert prov_0["impact"] == 22
    assert prov_0["uncertainty"] == 22
    assert prov_0["feasibility"] == 22
    assert prov_0["eligible"] is True
    assert prov_0["rationale_code"] == "STRONG"
    assert prov_0["rationale_text"] == "High impact alpha replication"
