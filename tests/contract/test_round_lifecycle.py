import datetime
import pytest

from .conftest import RUBRIC_URI, RUBRIC_HASH


def test_create_round_success(direct_vm, deployed_contract, direct_owner):
    direct_vm.warp("2026-08-22T10:00:00Z")
    direct_vm.sender = direct_owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 86400  # 1 day in future
    claim_dur = 7 * 86400  # 7 days

    round_id = deployed_contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=10,
        submission_deadline=deadline,
        claim_duration=claim_dur,
        cohort_cap=5,
    )

    assert round_id == 0
    assert deployed_contract.get_round_count() == 1

    round_info = deployed_contract.get_round(0)
    assert round_info["round_id"] == 0
    assert round_info["creator"].lower() == str(direct_owner).lower()
    assert round_info["phase"] == "OPEN"
    assert round_info["slot_budget"] == 10
    assert round_info["available_slots"] == 10
    assert round_info["awarded_slots"] == 0
    assert round_info["submission_deadline"] == deadline
    assert round_info["claim_duration"] == claim_dur
    assert round_info["cohort_cap"] == 5
    assert round_info["rubric_uri"] == RUBRIC_URI
    assert round_info["rubric_hash"] == RUBRIC_HASH
    assert round_info["submission_count"] == 0


def test_create_round_input_validations(
    direct_vm, deployed_contract, direct_owner, gl_vm
):
    direct_vm.warp("2026-08-22T10:00:00Z")
    direct_vm.sender = direct_owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 3600

    # 1. Empty rubric URI
    with pytest.raises(gl_vm.UserError, match="rubric_uri cannot be empty"):
        deployed_contract.create_round("", RUBRIC_HASH, 10, deadline, 3600, 5)

    # 2. Uppercase rubric hash
    with pytest.raises(
        gl_vm.UserError, match="rubric_hash must be strictly lowercase"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH.upper(), 10, deadline, 3600, 5
        )

    # 3. Invalid hash length
    with pytest.raises(
        gl_vm.UserError, match="64-character lowercase hex SHA-256"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, "abc123", 10, deadline, 3600, 5
        )

    # 4. Slot budget < 1 or > 20
    with pytest.raises(
        gl_vm.UserError, match="slot_budget must be between 1 and 20"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 0, deadline, 3600, 5
        )

    with pytest.raises(
        gl_vm.UserError, match="slot_budget must be between 1 and 20"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 21, deadline, 3600, 5
        )

    # 5. Past/current deadline
    with pytest.raises(
        gl_vm.UserError, match="submission_deadline must be strictly in the future"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 10, now_ts, 3600, 5
        )

    with pytest.raises(
        gl_vm.UserError, match="submission_deadline must be strictly in the future"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 10, now_ts - 100, 3600, 5
        )

    # 6. Claim duration < 3600 or > 2592000
    with pytest.raises(
        gl_vm.UserError, match="claim_duration must be between 3600 seconds"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 10, deadline, 3599, 5
        )

    with pytest.raises(
        gl_vm.UserError, match="claim_duration must be between 3600 seconds"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 10, deadline, 2592001, 5
        )

    # 7. Cohort cap < 2 or > 8
    with pytest.raises(
        gl_vm.UserError, match="cohort_cap must be between 2 and 8"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 10, deadline, 3600, 1
        )

    with pytest.raises(
        gl_vm.UserError, match="cohort_cap must be between 2 and 8"
    ):
        deployed_contract.create_round(
            RUBRIC_URI, RUBRIC_HASH, 10, deadline, 3600, 9
        )


def test_lock_round_authorization_and_timing(
    direct_vm, deployed_contract, direct_owner, direct_alice, direct_bob, gl_vm
):
    direct_vm.warp("2026-08-22T10:00:00Z")
    direct_vm.sender = direct_owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 3600

    round_id = deployed_contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=10,
        submission_deadline=deadline,
        claim_duration=3600,
        cohort_cap=4,
    )

    # Submit 2 proposals before deadline
    direct_vm.sender = direct_alice
    deployed_contract.submit_proposal(
        round_id,
        "10.1000/paper1",
        "A" * 100,
        3,
    )
    direct_vm.sender = direct_bob
    deployed_contract.submit_proposal(
        round_id,
        "10.1000/paper2",
        "B" * 100,
        3,
    )

    # 1. Attempt to lock before deadline (at 10:30)
    direct_vm.warp("2026-08-22T10:30:00Z")
    direct_vm.sender = direct_owner
    with pytest.raises(
        gl_vm.UserError, match="cannot lock round before submission deadline"
    ):
        deployed_contract.lock_round(round_id)

    # Advance time to deadline (11:00:00)
    direct_vm.warp("2026-08-22T11:00:00Z")

    # 2. Non-creator cannot lock
    direct_vm.sender = direct_alice
    with pytest.raises(
        gl_vm.UserError, match="only the round creator can lock the round"
    ):
        deployed_contract.lock_round(round_id)

    # 3. Creator locks successfully
    direct_vm.sender = direct_owner
    deployed_contract.lock_round(round_id)

    round_info = deployed_contract.get_round(round_id)
    assert round_info["phase"] == "LOCKED"


def test_lock_round_min_submissions_check(
    direct_vm, deployed_contract, direct_owner, direct_alice, gl_vm
):
    direct_vm.warp("2026-08-22T10:00:00Z")
    direct_vm.sender = direct_owner
    now_ts = int(
        datetime.datetime.fromisoformat("2026-08-22T10:00:00+00:00").timestamp()
    )
    deadline = now_ts + 3600

    round_id = deployed_contract.create_round(
        rubric_uri=RUBRIC_URI,
        rubric_hash=RUBRIC_HASH,
        slot_budget=10,
        submission_deadline=deadline,
        claim_duration=3600,
        cohort_cap=4,
    )

    # Only 1 submission
    direct_vm.sender = direct_alice
    deployed_contract.submit_proposal(
        round_id,
        "10.1000/onlyone",
        "Proposal text with valid length " + "x" * 60,
        2,
    )

    # Advance past deadline
    direct_vm.warp("2026-08-22T11:00:01Z")
    direct_vm.sender = direct_owner

    with pytest.raises(
        gl_vm.UserError, match="cannot lock round with fewer than 2 submissions"
    ):
        deployed_contract.lock_round(round_id)
