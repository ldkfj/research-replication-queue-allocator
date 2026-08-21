# {
#   "Seq": [
#     { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
#   ]
# }

import datetime
import hashlib
import json
import urllib.parse
from typing import Any

import genlayer.gl as gl
from genlayer.py.storage import TreeMap
from genlayer.py.types import u32


def _now_seconds() -> int:
    return int(datetime.datetime.now(datetime.timezone.utc).timestamp())


def _normalize_doi(raw_doi: str) -> str:
    doi = raw_doi.strip().lower()
    if doi.startswith("https://doi.org/"):
        doi = doi[len("https://doi.org/") :]
    elif doi.startswith("http://doi.org/"):
        doi = doi[len("http://doi.org/") :]
    elif doi.startswith("doi:"):
        doi = doi[len("doi:") :]
    while doi.startswith("/"):
        doi = doi[1:]
    doi = doi.strip()
    if not doi or len(doi) > 200:
        raise gl.vm.UserError("invalid DOI length")
    if any(c in doi for c in (" ", "\t", "\n", "\r", "?", "#")):
        raise gl.vm.UserError(
            "DOI contains forbidden whitespace, query, or fragment characters"
        )
    return doi


def _generate_crossref_url(canonical_doi: str) -> str:
    encoded = urllib.parse.quote(canonical_doi, safe="")
    return f"https://api.crossref.org/works/{encoded}"


def _validate_rubric_hash(rubric_hash: str) -> str:
    h = rubric_hash.strip().lower()
    if len(h) != 64 or not all(c in "0123456789abcdef" for c in h):
        raise gl.vm.UserError(
            "rubric_hash must be a 64-character lowercase hex SHA-256 string"
        )
    if rubric_hash != h:
        raise gl.vm.UserError("rubric_hash must be strictly lowercase")
    return h


def _parse_llm_json(raw_input: Any) -> dict[str, Any]:
    if isinstance(raw_input, dict):
        return raw_input
    if not isinstance(raw_input, str):
        raise gl.vm.UserError("invalid LLM output type: expected string or dict")

    text = raw_input.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()

    start_idx = text.find("{")
    end_idx = text.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx < start_idx:
        raise gl.vm.UserError("LLM response contains no JSON object")

    json_str = text[start_idx : end_idx + 1]
    try:
        data = json.loads(json_str)
    except Exception as e:
        raise gl.vm.UserError(f"malformed LLM JSON: {e}")

    if not isinstance(data, dict):
        raise gl.vm.UserError("LLM JSON root is not an object")

    return data


def _evaluate_cohort(
    rubric_uri: str,
    rubric_hash: str,
    cohort_submissions: list[dict[str, Any]],
    slot_budget: int,
    current_time: int,
) -> dict[str, Any]:
    # 1. Fetch and verify rubric
    try:
        rubric_text = gl.nondet.web.render(rubric_uri, mode="text")
    except Exception as e:
        raise gl.vm.UserError(f"failed to fetch rubric: {e}")

    actual_rubric_hash = (
        hashlib.sha256(rubric_text.encode("utf-8")).hexdigest().lower()
    )
    if actual_rubric_hash != rubric_hash:
        raise gl.vm.UserError(
            f"rubric hash mismatch: expected {rubric_hash}, got {actual_rubric_hash}"
        )

    eval_by_id: dict[int, dict[str, Any]] = {}

    for sub in cohort_submissions:
        sub_id = int(sub["submission_id"])
        canonical_doi = str(sub["canonical_doi"])
        crossref_url = str(sub["crossref_url"])
        proposal_text = str(sub["proposal_text"])
        requested_slots = int(sub["requested_slots"])

        # 2. Fetch and verify Crossref metadata
        try:
            crossref_resp_str = gl.nondet.web.render(crossref_url, mode="text")
        except Exception as e:
            raise gl.vm.UserError(
                f"failed to fetch Crossref for {canonical_doi}: {e}"
            )

        try:
            crossref_data = json.loads(crossref_resp_str)
        except Exception:
            raise gl.vm.UserError(f"malformed Crossref JSON for {canonical_doi}")

        if not isinstance(crossref_data, dict):
            raise gl.vm.UserError(f"Crossref JSON is not an object for {canonical_doi}")

        msg = crossref_data.get("message", {})
        if not isinstance(msg, dict):
            raise gl.vm.UserError(f"missing message object in Crossref for {canonical_doi}")

        crossref_doi_raw = msg.get("DOI", "")
        if not crossref_doi_raw or not isinstance(crossref_doi_raw, str):
            raise gl.vm.UserError(
                f"missing or invalid DOI in Crossref metadata for {canonical_doi}"
            )

        crossref_doi_norm = crossref_doi_raw.strip().lower()
        while crossref_doi_norm.startswith("/"):
            crossref_doi_norm = crossref_doi_norm[1:]

        if crossref_doi_norm != canonical_doi:
            raise gl.vm.UserError(
                f"Crossref DOI mismatch: expected {canonical_doi}, got {crossref_doi_norm}"
            )

        title_field = msg.get("title", [])
        paper_title = (
            title_field[0]
            if isinstance(title_field, list) and title_field
            else str(title_field)
        )
        publisher = str(msg.get("publisher", ""))

        # 3. LLM evaluation in JSON mode
        prompt = (
            "You are evaluating a research replication proposal against a rubric.\n"
            f"Rubric:\n{rubric_text}\n\n"
            "Paper Details from Crossref:\n"
            f"DOI: {canonical_doi}\n"
            f"Title: {paper_title}\n"
            f"Publisher: {publisher}\n\n"
            "Applicant Replication Proposal:\n"
            f"Requested Slots: {requested_slots}\n"
            f"Proposal:\n{proposal_text}\n\n"
            "Evaluate this proposal on 4 dimensions (each integer from 0 to 25):\n"
            "1. novelty: integer 0-25\n"
            "2. impact: integer 0-25\n"
            "3. uncertainty: integer 0-25\n"
            "4. feasibility: integer 0-25\n\n"
            "Determine eligibility (boolean: true/false).\n"
            "Select rationale code from: STRONG, MODERATE, WEAK, INSUFFICIENT_EVIDENCE.\n"
            "Provide concise rationale text (max 300 chars).\n\n"
            "Output pure JSON format:\n"
            "{\n"
            '  "novelty": <int 0-25>,\n'
            '  "impact": <int 0-25>,\n'
            '  "uncertainty": <int 0-25>,\n'
            '  "feasibility": <int 0-25>,\n'
            '  "eligible": <true/false>,\n'
            '  "rationale_code": "<STRONG|MODERATE|WEAK|INSUFFICIENT_EVIDENCE>",\n'
            '  "rationale_text": "<concise explanation>"\n'
            "}\n"
        )

        llm_raw = gl.nondet.exec_prompt(prompt, response_format="json")
        parsed = _parse_llm_json(llm_raw)

        # Strict validation: Fail-Closed
        required_keys = {
            "novelty",
            "impact",
            "uncertainty",
            "feasibility",
            "eligible",
            "rationale_code",
            "rationale_text",
        }
        missing_keys = required_keys - set(parsed.keys())
        if missing_keys:
            raise gl.vm.UserError(
                f"LLM JSON missing required fields for {canonical_doi}: {sorted(missing_keys)}"
            )

        # Validate integer dimension scores (not boolean)
        for dim in ("novelty", "impact", "uncertainty", "feasibility"):
            val = parsed[dim]
            if isinstance(val, bool) or not isinstance(val, int):
                raise gl.vm.UserError(
                    f"dimension score {dim} must be an integer, got {type(val).__name__}"
                )
            if val < 0 or val > 25:
                raise gl.vm.UserError(
                    f"dimension score {dim} must be between 0 and 25, got {val}"
                )

        novelty = int(parsed["novelty"])
        impact = int(parsed["impact"])
        uncertainty = int(parsed["uncertainty"])
        feasibility = int(parsed["feasibility"])
        total_score = novelty + impact + uncertainty + feasibility

        # Validate exact boolean for eligibility
        eligible_val = parsed["eligible"]
        if not isinstance(eligible_val, bool):
            raise gl.vm.UserError(
                f"eligible must be a boolean (true/false), got {type(eligible_val).__name__}"
            )
        eligible = bool(eligible_val)

        # Validate rationale_code enum
        raw_code = parsed["rationale_code"]
        if not isinstance(raw_code, str):
            raise gl.vm.UserError("rationale_code must be a string")
        code = raw_code.strip().upper()
        if code not in {"STRONG", "MODERATE", "WEAK", "INSUFFICIENT_EVIDENCE"}:
            raise gl.vm.UserError(f"invalid rationale_code: {raw_code}")

        # Validate rationale_text length
        raw_text = parsed["rationale_text"]
        if not isinstance(raw_text, str):
            raise gl.vm.UserError("rationale_text must be a string")
        rationale_text = raw_text.strip()
        if not rationale_text or len(rationale_text) > 300:
            raise gl.vm.UserError(
                f"rationale_text must be between 1 and 300 characters, length is {len(rationale_text)}"
            )

        eval_by_id[sub_id] = {
            "submission_id": sub_id,
            "novelty": novelty,
            "impact": impact,
            "uncertainty": uncertainty,
            "feasibility": feasibility,
            "total_score": total_score,
            "eligible": eligible,
            "rationale_code": code,
            "rationale_text": rationale_text,
            "evidence_status": "VERIFIED",
            "canonical_doi": canonical_doi,
            "requested_slots": requested_slots,
        }

    # Verify exact cohort membership
    if len(eval_by_id) != len(cohort_submissions):
        raise gl.vm.UserError("cohort evaluations count mismatch")

    # 4. Deterministic ranking
    eligible_subs = [item for item in eval_by_id.values() if item["eligible"]]
    ineligible_subs = [
        item for item in eval_by_id.values() if not item["eligible"]
    ]

    # Deterministic sorting:
    # Eligible: total_score desc, feasibility desc, requested_slots asc, canonical_doi asc, submission_id asc
    eligible_subs.sort(
        key=lambda s: (
            -s["total_score"],
            -s["feasibility"],
            s["requested_slots"],
            s["canonical_doi"],
            s["submission_id"],
        )
    )

    # Ineligible: submission_id asc
    ineligible_subs.sort(key=lambda s: s["submission_id"])

    ranking = [s["submission_id"] for s in eligible_subs] + [
        s["submission_id"] for s in ineligible_subs
    ]

    # 5. Deterministic allocation (walk eligible ranking once)
    remaining_budget = slot_budget
    awards: dict[int, int] = {}
    waitlist: list[int] = []

    for s in eligible_subs:
        s_id = s["submission_id"]
        req = s["requested_slots"]
        if req <= remaining_budget:
            awards[s_id] = req
            remaining_budget -= req
        else:
            awards[s_id] = 0
            waitlist.append(s_id)

    for s in ineligible_subs:
        awards[s["submission_id"]] = 0

    allocated_slots = slot_budget - remaining_budget
    unallocated_slots = remaining_budget

    evaluations_dict: dict[str, Any] = {}
    for s_id, ev in eval_by_id.items():
        evaluations_dict[str(s_id)] = {
            "submission_id": s_id,
            "novelty": ev["novelty"],
            "impact": ev["impact"],
            "uncertainty": ev["uncertainty"],
            "feasibility": ev["feasibility"],
            "total_score": ev["total_score"],
            "eligible": ev["eligible"],
            "rationale_code": ev["rationale_code"],
            "rationale_text": ev["rationale_text"],
            "evidence_status": "VERIFIED",
            "awarded_slots": awards[s_id],
        }

    return {
        "evaluations": evaluations_dict,
        "ranking": ranking,
        "waitlist": waitlist,
        "allocated_slots": allocated_slots,
        "unallocated_slots": unallocated_slots,
        "scored_at": current_time,
    }


def _compare_consequential_results(
    leader_val: dict[str, Any],
    validator_val: dict[str, Any],
    cohort_submissions: list[dict[str, Any]],
) -> bool:
    if not isinstance(leader_val, dict) or not isinstance(validator_val, dict):
        return False

    for required_k in (
        "evaluations",
        "ranking",
        "waitlist",
        "allocated_slots",
        "unallocated_slots",
        "scored_at",
    ):
        if required_k not in leader_val or required_k not in validator_val:
            return False

    # Compare ranking
    if leader_val.get("ranking") != validator_val.get("ranking"):
        return False
    leader_ranking = leader_val.get("ranking")
    if not isinstance(leader_ranking, list) or len(leader_ranking) != len(
        cohort_submissions
    ):
        return False
    cohort_ids = {int(s["submission_id"]) for s in cohort_submissions}
    if set(leader_ranking) != cohort_ids or len(set(leader_ranking)) != len(
        cohort_submissions
    ):
        return False

    # Compare waitlist
    if leader_val.get("waitlist") != validator_val.get("waitlist"):
        return False
    leader_waitlist = leader_val.get("waitlist")
    if not isinstance(leader_waitlist, list):
        return False
    if len(set(leader_waitlist)) != len(leader_waitlist):
        return False

    # Compare totals
    if leader_val.get("allocated_slots") != validator_val.get("allocated_slots"):
        return False
    if leader_val.get("unallocated_slots") != validator_val.get(
        "unallocated_slots"
    ):
        return False

    leader_evals = leader_val.get("evaluations")
    val_evals = validator_val.get("evaluations")
    if not isinstance(leader_evals, dict) or not isinstance(val_evals, dict):
        return False
    if len(leader_evals) != len(val_evals) or len(leader_evals) != len(
        cohort_submissions
    ):
        return False

    # Compare consequential fields for every submission
    for s in cohort_submissions:
        s_key = str(s["submission_id"])
        l_ev = leader_evals.get(s_key)
        v_ev = val_evals.get(s_key)
        if not isinstance(l_ev, dict) or not isinstance(v_ev, dict):
            return False

        if l_ev.get("novelty") != v_ev.get("novelty"):
            return False
        if l_ev.get("impact") != v_ev.get("impact"):
            return False
        if l_ev.get("uncertainty") != v_ev.get("uncertainty"):
            return False
        if l_ev.get("feasibility") != v_ev.get("feasibility"):
            return False
        if l_ev.get("total_score") != v_ev.get("total_score"):
            return False
        if l_ev.get("eligible") is not v_ev.get("eligible"):
            return False
        if l_ev.get("rationale_code") != v_ev.get("rationale_code"):
            return False
        if l_ev.get("awarded_slots") != v_ev.get("awarded_slots"):
            return False
        if l_ev.get("evidence_status") != v_ev.get("evidence_status"):
            return False
        if l_ev.get("evidence_status") != "VERIFIED":
            return False

    return True


def _validate_leader_result(
    leader_result: Any,
    rubric_uri: str,
    rubric_hash: str,
    cohort_submissions: list[dict[str, Any]],
    slot_budget: int,
    current_time: int,
) -> bool:
    """Re-evaluate evidence and compare the result used by consensus."""
    if not isinstance(leader_result, gl.vm.Return):
        return False
    if not isinstance(leader_result.calldata, dict):
        return False

    try:
        validator_value = _evaluate_cohort(
            rubric_uri,
            rubric_hash,
            cohort_submissions,
            slot_budget,
            current_time,
        )
    except Exception:
        return False

    return _compare_consequential_results(
        leader_result.calldata,
        validator_value,
        cohort_submissions,
    )


class ResearchReplicationQueueAllocator(gl.Contract):
    round_count: u32

    # Storage mappings
    rounds_data: TreeMap[u32, str]
    round_submission_counts: TreeMap[u32, u32]
    submissions_data: TreeMap[str, str]
    doi_registry: TreeMap[str, bool]
    round_rankings: TreeMap[u32, str]
    round_waitlists: TreeMap[u32, str]
    evaluations_data: TreeMap[str, str]

    def __init__(self) -> None:
        self.round_count = 0

    @gl.public.write
    def create_round(
        self,
        rubric_uri: str,
        rubric_hash: str,
        slot_budget: int,
        submission_deadline: int,
        claim_duration: int,
        cohort_cap: int,
    ) -> u32:
        if not rubric_uri or not rubric_uri.strip():
            raise gl.vm.UserError("rubric_uri cannot be empty")

        valid_hash = _validate_rubric_hash(rubric_hash)

        if slot_budget < 1 or slot_budget > 20:
            raise gl.vm.UserError("slot_budget must be between 1 and 20")

        now_ts = _now_seconds()
        if submission_deadline <= now_ts:
            raise gl.vm.UserError(
                "submission_deadline must be strictly in the future"
            )

        if claim_duration < 3600 or claim_duration > 2592000:
            raise gl.vm.UserError(
                "claim_duration must be between 3600 seconds (1 hour) and 2592000 seconds (30 days)"
            )

        if cohort_cap < 2 or cohort_cap > 8:
            raise gl.vm.UserError("cohort_cap must be between 2 and 8")

        round_id = self.round_count
        creator_addr = str(gl.message.sender_address)

        round_obj = {
            "round_id": int(round_id),
            "creator": creator_addr,
            "phase": "OPEN",
            "slot_budget": int(slot_budget),
            "available_slots": int(slot_budget),
            "awarded_slots": 0,
            "submission_deadline": int(submission_deadline),
            "claim_duration": int(claim_duration),
            "cohort_cap": int(cohort_cap),
            "rubric_uri": rubric_uri.strip(),
            "rubric_hash": valid_hash,
            "submission_count": 0,
            "scored_at": 0,
        }

        self.rounds_data[round_id] = json.dumps(round_obj)
        self.round_submission_counts[round_id] = 0
        self.round_count = round_id + 1

        return round_id

    @gl.public.write
    def submit_proposal(
        self,
        round_id: int,
        raw_doi: str,
        proposal_text: str,
        requested_slots: int,
    ) -> u32:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")

        round_data_raw = self.rounds_data.get(u_round_id)
        if not round_data_raw:
            raise gl.vm.UserError("round data not found")
        round_obj = json.loads(round_data_raw)

        if round_obj["phase"] != "OPEN":
            raise gl.vm.UserError(
                "proposals can only be submitted in OPEN phase"
            )

        now_ts = _now_seconds()
        if now_ts >= round_obj["submission_deadline"]:
            raise gl.vm.UserError("submission deadline has passed")

        current_sub_count = int(self.round_submission_counts[u_round_id])
        if current_sub_count >= round_obj["cohort_cap"]:
            raise gl.vm.UserError("cohort cap reached")

        canonical_doi = _normalize_doi(raw_doi)
        crossref_url = _generate_crossref_url(canonical_doi)

        doi_key = f"{round_id}:{canonical_doi}"
        if self.doi_registry.get(doi_key, False):
            raise gl.vm.UserError("duplicate DOI in round")

        text = proposal_text.strip()
        if len(text) < 80 or len(text) > 2000:
            raise gl.vm.UserError(
                "proposal_text must be between 80 and 2000 characters"
            )

        if requested_slots < 1 or requested_slots > round_obj["slot_budget"]:
            raise gl.vm.UserError(
                f"requested_slots must be between 1 and {round_obj['slot_budget']}"
            )

        sub_id = u32(current_sub_count)
        submitter_addr = str(gl.message.sender_address)

        sub_obj = {
            "round_id": int(round_id),
            "submission_id": int(sub_id),
            "submitter": submitter_addr,
            "canonical_doi": canonical_doi,
            "crossref_url": crossref_url,
            "proposal_text": text,
            "requested_slots": int(requested_slots),
            "awarded_slots": 0,
            "claim_expiry": 0,
            "acknowledged": False,
            "revoked": False,
            "status": "SUBMITTED",
            "submitted_at": now_ts,
        }

        sub_key = f"{round_id}:{sub_id}"
        self.submissions_data[sub_key] = json.dumps(sub_obj)
        self.doi_registry[doi_key] = True
        self.round_submission_counts[u_round_id] = sub_id + 1

        round_obj["submission_count"] = int(sub_id + 1)
        self.rounds_data[u_round_id] = json.dumps(round_obj)

        return sub_id

    @gl.public.write
    def lock_round(self, round_id: int) -> None:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")

        round_data_raw = self.rounds_data.get(u_round_id)
        if not round_data_raw:
            raise gl.vm.UserError("round data not found")
        round_obj = json.loads(round_data_raw)

        if round_obj["phase"] != "OPEN":
            raise gl.vm.UserError("round is not in OPEN phase")

        caller_addr = str(gl.message.sender_address)
        if caller_addr.lower() != str(round_obj["creator"]).lower():
            raise gl.vm.UserError("only the round creator can lock the round")

        now_ts = _now_seconds()
        if now_ts < round_obj["submission_deadline"]:
            raise gl.vm.UserError(
                "cannot lock round before submission deadline"
            )

        sub_count = int(self.round_submission_counts[u_round_id])
        if sub_count < 2:
            raise gl.vm.UserError(
                "cannot lock round with fewer than 2 submissions"
            )
        if sub_count > round_obj["cohort_cap"]:
            raise gl.vm.UserError("submissions exceed cohort cap")

        round_obj["phase"] = "LOCKED"
        self.rounds_data[u_round_id] = json.dumps(round_obj)

    @gl.public.write
    def score_round(self, round_id: int) -> None:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")

        round_data_raw = self.rounds_data.get(u_round_id)
        if not round_data_raw:
            raise gl.vm.UserError("round data not found")
        round_obj = json.loads(round_data_raw)

        if round_obj["phase"] != "LOCKED":
            raise gl.vm.UserError("round must be in LOCKED phase to score")

        sub_count = int(self.round_submission_counts[u_round_id])
        if sub_count < 2:
            raise gl.vm.UserError("cohort has fewer than 2 submissions")

        # Extract primitive values before nondeterministic closure
        rubric_uri = str(round_obj["rubric_uri"])
        rubric_hash = str(round_obj["rubric_hash"])
        slot_budget = int(round_obj["slot_budget"])
        claim_duration = int(round_obj["claim_duration"])
        now_ts = _now_seconds()

        cohort_submissions: list[dict[str, Any]] = []
        for i in range(sub_count):
            sub_raw = self.submissions_data[f"{round_id}:{i}"]
            sub_dict = json.loads(sub_raw)
            cohort_submissions.append(
                {
                    "submission_id": int(sub_dict["submission_id"]),
                    "canonical_doi": str(sub_dict["canonical_doi"]),
                    "crossref_url": str(sub_dict["crossref_url"]),
                    "proposal_text": str(sub_dict["proposal_text"]),
                    "requested_slots": int(sub_dict["requested_slots"]),
                    "submitter": str(sub_dict["submitter"]),
                }
            )

        def leader_fn() -> dict[str, Any]:
            return _evaluate_cohort(
                rubric_uri, rubric_hash, cohort_submissions, slot_budget, now_ts
            )

        def validator_fn(leader_res_wrapped: Any) -> bool:
            return _validate_leader_result(
                leader_res_wrapped,
                rubric_uri,
                rubric_hash,
                cohort_submissions,
                slot_budget,
                now_ts,
            )

        result = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        evaluations = result["evaluations"]
        ranking = result["ranking"]
        waitlist = result["waitlist"]
        allocated_slots = int(result["allocated_slots"])
        unallocated_slots = int(result["unallocated_slots"])
        scored_at = int(result["scored_at"])

        # Persist evaluations and update submission records
        for i in range(sub_count):
            sub_key = f"{round_id}:{i}"
            sub_dict = json.loads(self.submissions_data[sub_key])
            ev_data = evaluations[str(i)]

            self.evaluations_data[sub_key] = json.dumps(ev_data)

            awarded = int(ev_data["awarded_slots"])
            sub_dict["awarded_slots"] = awarded

            if awarded > 0:
                sub_dict["claim_expiry"] = scored_at + claim_duration
                sub_dict["acknowledged"] = False
                sub_dict["revoked"] = False
                sub_dict["status"] = "AWARDED"
            else:
                sub_dict["claim_expiry"] = 0
                sub_dict["acknowledged"] = False
                sub_dict["revoked"] = False
                sub_dict["status"] = (
                    "WAITLISTED" if ev_data["eligible"] else "INELIGIBLE"
                )

            self.submissions_data[sub_key] = json.dumps(sub_dict)

        self.round_rankings[u_round_id] = json.dumps(ranking)
        self.round_waitlists[u_round_id] = json.dumps(waitlist)

        # Update round state and assert slot conservation invariant
        round_obj["awarded_slots"] = allocated_slots
        round_obj["available_slots"] = unallocated_slots
        if round_obj["awarded_slots"] + round_obj["available_slots"] != slot_budget:
            raise gl.vm.UserError("slot conservation invariant violated")

        round_obj["scored_at"] = scored_at
        round_obj["phase"] = "ALLOCATED"
        self.rounds_data[u_round_id] = json.dumps(round_obj)

    @gl.public.write
    def acknowledge_allocation(self, round_id: int, submission_id: int) -> None:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")

        round_data_raw = self.rounds_data.get(u_round_id)
        if not round_data_raw:
            raise gl.vm.UserError("round data not found")
        round_obj = json.loads(round_data_raw)

        if round_obj["phase"] not in ("ALLOCATED", "CLAIM"):
            raise gl.vm.UserError(
                "acknowledgement allowed only in ALLOCATED or CLAIM phase"
            )

        sub_count = int(self.round_submission_counts[u_round_id])
        if submission_id < 0 or submission_id >= sub_count:
            raise gl.vm.UserError("submission does not exist")

        sub_key = f"{round_id}:{submission_id}"
        sub_dict = json.loads(self.submissions_data[sub_key])

        caller_addr = str(gl.message.sender_address)
        if caller_addr.lower() != str(sub_dict["submitter"]).lower():
            raise gl.vm.UserError("only the applicant can acknowledge allocation")

        if sub_dict["awarded_slots"] <= 0 or sub_dict["revoked"]:
            raise gl.vm.UserError("submission has no active award to acknowledge")

        now_ts = _now_seconds()
        if now_ts >= sub_dict["claim_expiry"]:
            raise gl.vm.UserError("claim window has expired")

        # Idempotency protection: if already acknowledged, succeed safely
        if sub_dict["acknowledged"]:
            return

        sub_dict["acknowledged"] = True
        sub_dict["status"] = "ACKNOWLEDGED"
        self.submissions_data[sub_key] = json.dumps(sub_dict)

        if round_obj["phase"] == "ALLOCATED":
            round_obj["phase"] = "CLAIM"
            self.rounds_data[u_round_id] = json.dumps(round_obj)

    @gl.public.write
    def reallocate_expired(self, round_id: int, submission_id: int) -> None:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")

        round_data_raw = self.rounds_data.get(u_round_id)
        if not round_data_raw:
            raise gl.vm.UserError("round data not found")
        round_obj = json.loads(round_data_raw)

        if round_obj["phase"] not in ("ALLOCATED", "CLAIM"):
            raise gl.vm.UserError(
                "reallocation allowed only in ALLOCATED or CLAIM phase"
            )

        sub_count = int(self.round_submission_counts[u_round_id])
        if submission_id < 0 or submission_id >= sub_count:
            raise gl.vm.UserError("submission does not exist")

        sub_key = f"{round_id}:{submission_id}"
        sub_dict = json.loads(self.submissions_data[sub_key])

        if sub_dict["awarded_slots"] <= 0:
            raise gl.vm.UserError("submission has no awarded slots to reallocate")
        if sub_dict["acknowledged"]:
            raise gl.vm.UserError("cannot reallocate an acknowledged award")
        if sub_dict["revoked"]:
            raise gl.vm.UserError("award is already revoked")

        now_ts = _now_seconds()
        if now_ts < sub_dict["claim_expiry"]:
            raise gl.vm.UserError("cannot reallocate before claim expiry")

        # Revoke the expired award
        released_slots = int(sub_dict["awarded_slots"])
        sub_dict["awarded_slots"] = 0
        sub_dict["revoked"] = True
        sub_dict["status"] = "REVOKED_EXPIRED"
        self.submissions_data[sub_key] = json.dumps(sub_dict)

        round_obj["awarded_slots"] = int(round_obj["awarded_slots"]) - released_slots
        round_obj["available_slots"] = (
            int(round_obj["available_slots"]) + released_slots
        )

        if round_obj["phase"] == "ALLOCATED":
            round_obj["phase"] = "CLAIM"

        # Scan waitlist in order for the first still-unawarded candidate that fits
        waitlist_raw = self.round_waitlists.get(u_round_id)
        waitlist: list[int] = json.loads(waitlist_raw) if waitlist_raw else []

        claim_duration = int(round_obj["claim_duration"])

        for cand_id in waitlist:
            cand_key = f"{round_id}:{cand_id}"
            cand_dict = json.loads(self.submissions_data[cand_key])

            if (
                cand_dict["awarded_slots"] == 0
                and not cand_dict["revoked"]
                and cand_dict["status"] == "WAITLISTED"
            ):
                req = int(cand_dict["requested_slots"])
                if req <= round_obj["available_slots"]:
                    cand_dict["awarded_slots"] = req
                    cand_dict["claim_expiry"] = now_ts + claim_duration
                    cand_dict["acknowledged"] = False
                    cand_dict["status"] = "AWARDED_REALLOCATION"
                    self.submissions_data[cand_key] = json.dumps(cand_dict)

                    round_obj["awarded_slots"] = (
                        int(round_obj["awarded_slots"]) + req
                    )
                    round_obj["available_slots"] = (
                        int(round_obj["available_slots"]) - req
                    )
                    break

        if (
            round_obj["awarded_slots"] + round_obj["available_slots"]
            != round_obj["slot_budget"]
        ):
            raise gl.vm.UserError(
                "slot conservation invariant violated during reallocation"
            )

        self.rounds_data[u_round_id] = json.dumps(round_obj)

    @gl.public.write
    def finalize_round(self, round_id: int) -> None:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")

        round_data_raw = self.rounds_data.get(u_round_id)
        if not round_data_raw:
            raise gl.vm.UserError("round data not found")
        round_obj = json.loads(round_data_raw)

        if round_obj["phase"] == "FINAL":
            raise gl.vm.UserError("round is already in immutable FINAL state")

        if round_obj["phase"] not in ("ALLOCATED", "CLAIM"):
            raise gl.vm.UserError("round cannot be finalized before allocation")

        now_ts = _now_seconds()
        sub_count = int(self.round_submission_counts[u_round_id])

        for i in range(sub_count):
            sub_key = f"{round_id}:{i}"
            sub_dict = json.loads(self.submissions_data[sub_key])
            if sub_dict["awarded_slots"] > 0 and not sub_dict["acknowledged"]:
                if now_ts < sub_dict["claim_expiry"]:
                    raise gl.vm.UserError(
                        f"cannot finalize: active award claim window still open for submission {i}"
                    )
                else:
                    raise gl.vm.UserError(
                        f"cannot finalize: expired award for submission {i} must be reallocated first"
                    )

        round_obj["phase"] = "FINAL"
        self.rounds_data[u_round_id] = json.dumps(round_obj)

    # -------------------------------------------------------------------------
    # Public Views
    # -------------------------------------------------------------------------

    @gl.public.view
    def get_round_count(self) -> u32:
        return self.round_count

    @gl.public.view
    def get_round(self, round_id: int) -> dict[str, Any]:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")
        data = self.rounds_data.get(u_round_id)
        if not data:
            raise gl.vm.UserError("round data not found")
        return json.loads(data)

    @gl.public.view
    def get_submission_count(self, round_id: int) -> u32:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")
        return self.round_submission_counts.get(u_round_id, u32(0))

    @gl.public.view
    def get_submission(self, round_id: int, submission_id: int) -> dict[str, Any]:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")
        sub_count = int(self.round_submission_counts.get(u_round_id, u32(0)))
        if submission_id < 0 or submission_id >= sub_count:
            raise gl.vm.UserError("submission does not exist")
        sub_key = f"{round_id}:{submission_id}"
        sub_raw = self.submissions_data.get(sub_key)
        if not sub_raw:
            raise gl.vm.UserError("submission data not found")
        return json.loads(sub_raw)

    @gl.public.view
    def get_ranking(self, round_id: int) -> list[int]:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")
        raw = self.round_rankings.get(u_round_id)
        if not raw:
            return []
        return json.loads(raw)

    @gl.public.view
    def get_ranking_item(self, round_id: int, rank_index: int) -> dict[str, Any]:
        ranking = self.get_ranking(round_id)
        if rank_index < 0 or rank_index >= len(ranking):
            raise gl.vm.UserError("rank index out of bounds")
        sub_id = ranking[rank_index]
        return self.get_submission(round_id, sub_id)

    @gl.public.view
    def get_waitlist(self, round_id: int) -> list[int]:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")
        raw = self.round_waitlists.get(u_round_id)
        if not raw:
            return []
        return json.loads(raw)

    @gl.public.view
    def get_waitlist_item(self, round_id: int, waitlist_index: int) -> dict[str, Any]:
        waitlist = self.get_waitlist(round_id)
        if waitlist_index < 0 or waitlist_index >= len(waitlist):
            raise gl.vm.UserError("waitlist index out of bounds")
        sub_id = waitlist[waitlist_index]
        return self.get_submission(round_id, sub_id)

    @gl.public.view
    def get_allocation_status(
        self, round_id: int, submission_id: int
    ) -> dict[str, Any]:
        sub = self.get_submission(round_id, submission_id)
        return {
            "round_id": sub["round_id"],
            "submission_id": sub["submission_id"],
            "submitter": sub["submitter"],
            "requested_slots": sub["requested_slots"],
            "awarded_slots": sub["awarded_slots"],
            "claim_expiry": sub["claim_expiry"],
            "acknowledged": sub["acknowledged"],
            "revoked": sub["revoked"],
            "status": sub["status"],
        }

    @gl.public.view
    def get_provenance(self, round_id: int, submission_id: int) -> dict[str, Any]:
        u_round_id = u32(round_id)
        if u_round_id >= self.round_count:
            raise gl.vm.UserError("round does not exist")
        round_data_raw = self.rounds_data.get(u_round_id)
        if not round_data_raw:
            raise gl.vm.UserError("round data not found")
        round_obj = json.loads(round_data_raw)

        sub = self.get_submission(round_id, submission_id)
        sub_key = f"{round_id}:{submission_id}"
        ev_raw = self.evaluations_data.get(sub_key)
        if not ev_raw:
            raise gl.vm.UserError("evaluation data not found")
        ev_dict = json.loads(ev_raw)

        return {
            "round_id": round_obj["round_id"],
            "submission_id": sub["submission_id"],
            "rubric_uri": round_obj["rubric_uri"],
            "rubric_hash": round_obj["rubric_hash"],
            "canonical_doi": sub["canonical_doi"],
            "crossref_url": sub["crossref_url"],
            "evidence_status": "VERIFIED",
            "scoring_timestamp": round_obj["scored_at"],
            "novelty": ev_dict["novelty"],
            "impact": ev_dict["impact"],
            "uncertainty": ev_dict["uncertainty"],
            "feasibility": ev_dict["feasibility"],
            "total_score": ev_dict["total_score"],
            "eligible": ev_dict["eligible"],
            "rationale_code": ev_dict["rationale_code"],
            "rationale_text": ev_dict["rationale_text"],
        }
