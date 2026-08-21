import json

from .conftest import (
    RUBRIC_URI,
    RUBRIC_HASH,
    RUBRIC_TEXT,
    make_crossref_json,
    make_llm_json,
)


def _setup_locked_round(contract, owner, vm, alice, bob):
    vm.warp("2026-08-22T10:00:00Z")
    vm.sender = owner
    deadline = 1787392800 + 3600  # 2026-08-22T11:00:00Z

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

    return round_id


def test_validator_consequential_disagreement_detection(deployed_contract):
    """
    Test consequential comparison function logic across all consequential fields.
    """
    inst = object.__getattribute__(deployed_contract, "_instance")
    contract_module = inst.__class__.__module__
    import sys

    c_mod = sys.modules[contract_module]
    _compare_consequential_results = getattr(
        c_mod, "_compare_consequential_results"
    )

    cohort_subs = [{"submission_id": 0}, {"submission_id": 1}]

    base_leader = {
        "evaluations": {
            "0": {
                "submission_id": 0,
                "canonical_doi": "10.1000/alice",
                "total_score": 80,
                "novelty": 20,
                "impact": 20,
                "uncertainty": 20,
                "feasibility": 20,
                "eligible": True,
                "rationale_code": "STRONG",
                "rationale_text": "Leader rationale text for Alice",
                "evidence_status": "VERIFIED",
                "awarded_slots": 3,
            },
            "1": {
                "submission_id": 1,
                "canonical_doi": "10.1000/bob",
                "total_score": 76,
                "novelty": 19,
                "impact": 19,
                "uncertainty": 19,
                "feasibility": 19,
                "eligible": True,
                "rationale_code": "MODERATE",
                "rationale_text": "Leader rationale text for Bob",
                "evidence_status": "VERIFIED",
                "awarded_slots": 2,
            },
        },
        "ranking": [0, 1],
        "waitlist": [],
        "allocated_slots": 5,
        "unallocated_slots": 0,
        "scored_at": 1787392800,
    }

    def clone(d):
        return json.loads(json.dumps(d))

    # 1. Identical validator result -> True
    val_identical = clone(base_leader)
    assert (
        _compare_consequential_results(base_leader, val_identical, cohort_subs)
        is True
    )

    # 2. Free-form text differs -> Still True (non-consequential)
    val_diff_text = clone(base_leader)
    val_diff_text["evaluations"]["0"]["rationale_text"] = (
        "Completely different text from validator LLM"
    )
    assert (
        _compare_consequential_results(base_leader, val_diff_text, cohort_subs)
        is True
    )

    # 3. Individual dimension score (novelty) differs -> False
    val_diff_nov = clone(base_leader)
    val_diff_nov["evaluations"]["0"]["novelty"] = 21
    assert (
        _compare_consequential_results(base_leader, val_diff_nov, cohort_subs)
        is False
    )

    # 4. Individual dimension score (impact) differs -> False
    val_diff_imp = clone(base_leader)
    val_diff_imp["evaluations"]["0"]["impact"] = 21
    assert (
        _compare_consequential_results(base_leader, val_diff_imp, cohort_subs)
        is False
    )

    # 5. Individual dimension score (uncertainty) differs -> False
    val_diff_unc = clone(base_leader)
    val_diff_unc["evaluations"]["0"]["uncertainty"] = 21
    assert (
        _compare_consequential_results(base_leader, val_diff_unc, cohort_subs)
        is False
    )

    # 6. Individual dimension score (feasibility) differs -> False
    val_diff_feas = clone(base_leader)
    val_diff_feas["evaluations"]["0"]["feasibility"] = 21
    assert (
        _compare_consequential_results(base_leader, val_diff_feas, cohort_subs)
        is False
    )

    # 7. Total score differs -> False
    val_diff_total = clone(base_leader)
    val_diff_total["evaluations"]["0"]["total_score"] = 81
    assert (
        _compare_consequential_results(base_leader, val_diff_total, cohort_subs)
        is False
    )

    # 8. Eligibility differs -> False
    val_diff_elig = clone(base_leader)
    val_diff_elig["evaluations"]["0"]["eligible"] = False
    assert (
        _compare_consequential_results(base_leader, val_diff_elig, cohort_subs)
        is False
    )

    # 9. Rationale code differs -> False
    val_diff_code = clone(base_leader)
    val_diff_code["evaluations"]["0"]["rationale_code"] = "MODERATE"
    assert (
        _compare_consequential_results(base_leader, val_diff_code, cohort_subs)
        is False
    )

    # 10. Ranking differs -> False
    val_diff_rank = clone(base_leader)
    val_diff_rank["ranking"] = [1, 0]
    assert (
        _compare_consequential_results(base_leader, val_diff_rank, cohort_subs)
        is False
    )

    # 11. Awarded slots differs -> False
    val_diff_slots = clone(base_leader)
    val_diff_slots["evaluations"]["0"]["awarded_slots"] = 2
    assert (
        _compare_consequential_results(base_leader, val_diff_slots, cohort_subs)
        is False
    )

    # 12. Waitlist differs -> False
    val_diff_waitlist = clone(base_leader)
    val_diff_waitlist["waitlist"] = [1]
    assert (
        _compare_consequential_results(
            base_leader, val_diff_waitlist, cohort_subs
        )
        is False
    )

    # 13. Allocated slots differs -> False
    val_diff_alloc = clone(base_leader)
    val_diff_alloc["allocated_slots"] = 3
    assert (
        _compare_consequential_results(base_leader, val_diff_alloc, cohort_subs)
        is False
    )

    # 14. Unallocated slots differs -> False
    val_diff_unalloc = clone(base_leader)
    val_diff_unalloc["unallocated_slots"] = 2
    assert (
        _compare_consequential_results(
            base_leader, val_diff_unalloc, cohort_subs
        )
        is False
    )

    # 15. Evidence status differs / not VERIFIED -> False
    val_diff_ev = clone(base_leader)
    val_diff_ev["evaluations"]["0"]["evidence_status"] = "UNVERIFIED"
    assert (
        _compare_consequential_results(base_leader, val_diff_ev, cohort_subs)
        is False
    )


def test_validator_wrapper_type_verification(
    gl_vm, deployed_contract, monkeypatch
):
    """
    Test validator_fn requires isinstance(leader_res_wrapped, gl.vm.Return)
    and extracts .calldata.
    """
    inst = object.__getattribute__(deployed_contract, "_instance")
    import sys

    contract_module = sys.modules[inst.__class__.__module__]
    validate = contract_module._validate_leader_result
    cohort = [{"submission_id": 0}]
    base = {
        "evaluations": {
            "0": {
                "novelty": 20,
                "impact": 20,
                "uncertainty": 20,
                "feasibility": 20,
                "total_score": 80,
                "eligible": True,
                "rationale_code": "STRONG",
                "rationale_text": "non-consequential",
                "awarded_slots": 1,
                "evidence_status": "VERIFIED",
            }
        },
        "ranking": [0],
        "waitlist": [],
        "allocated_slots": 1,
        "unallocated_slots": 0,
        "scored_at": 123,
    }
    calls = []

    def rederive(*args):
        calls.append(args)
        return json.loads(json.dumps(base))

    monkeypatch.setattr(contract_module, "_evaluate_cohort", rederive)

    for invalid in ({"raw": "dict"}, None, 42, "raw string"):
        assert validate(invalid, "uri", "hash", cohort, 1, 123) is False
    assert calls == []

    wrapped = gl_vm.Return(calldata=json.loads(json.dumps(base)))
    assert validate(wrapped, "uri", "hash", cohort, 1, 123) is True
    assert len(calls) == 1

    disagreeing = json.loads(json.dumps(base))
    disagreeing["evaluations"]["0"]["novelty"] = 19
    wrapped_disagreement = gl_vm.Return(calldata=disagreeing)
    assert validate(wrapped_disagreement, "uri", "hash", cohort, 1, 123) is False
    assert len(calls) == 2


def test_validator_execution_in_score_round(
    direct_vm, deployed_contract, direct_owner, direct_alice, direct_bob
):
    """
    Test full execution flow of score_round with validator running.
    """
    round_id = _setup_locked_round(
        deployed_contract, direct_owner, direct_vm, direct_alice, direct_bob
    )

    direct_vm.mock_web(
        RUBRIC_URI, {"method": "GET", "status": 200, "body": RUBRIC_TEXT}
    )
    direct_vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Falice",
        {
            "method": "GET",
            "status": 200,
            "body": make_crossref_json("10.1000/alice", "Alice Study"),
        },
    )
    direct_vm.mock_web(
        "https://api.crossref.org/works/10.1000%2Fbob",
        {
            "method": "GET",
            "status": 200,
            "body": make_crossref_json("10.1000/bob", "Bob Study"),
        },
    )

    direct_vm.mock_llm(
        ".*10.1000/alice.*",
        make_llm_json(20, 20, 20, 20, True, "STRONG", "Alice Rationale"),
    )
    direct_vm.mock_llm(
        ".*10.1000/bob.*",
        make_llm_json(19, 19, 19, 19, True, "MODERATE", "Bob Rationale"),
    )

    deployed_contract.score_round(round_id)

    round_info = deployed_contract.get_round(round_id)
    assert round_info["phase"] == "ALLOCATED"
    assert round_info["awarded_slots"] == 5
    assert deployed_contract.get_ranking(round_id) == [0, 1]
