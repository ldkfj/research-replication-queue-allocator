import hashlib
import json
import sys
import pytest

from gltest.direct.pytest_plugin import (
    direct_vm,
    direct_deploy,
    direct_alice,
    direct_bob,
    direct_charlie,
    direct_owner,
    direct_accounts,
)


RUBRIC_TEXT = """Research Replication Rubric v1:
1. Novelty (0-25): Uniqueness of replication effort and clarity of distinct claim.
2. Impact (0-25): Practical and scientific value of confirming or refuting the original result.
3. Uncertainty (0-25): Unresolved methodologies or empirical ambiguities in original findings.
4. Feasibility (0-25): Realistic execution within requested replication slots."""

RUBRIC_URI = "https://example.org/rubric-v1.txt"
RUBRIC_HASH = hashlib.sha256(RUBRIC_TEXT.encode("utf-8")).hexdigest().lower()


def make_crossref_json(
    doi: str,
    title: str = "A Replication Study Target",
    publisher: str = "Academic Press",
) -> str:
    return json.dumps({
        "status": "ok",
        "message-type": "work",
        "message": {
            "DOI": doi,
            "title": [title],
            "publisher": publisher,
        },
    })


def make_llm_json(
    novelty: int = 20,
    impact: int = 20,
    uncertainty: int = 20,
    feasibility: int = 20,
    eligible: bool = True,
    rationale_code: str = "STRONG",
    rationale_text: str = "Valid replication methodology.",
) -> str:
    return json.dumps({
        "novelty": novelty,
        "impact": impact,
        "uncertainty": uncertainty,
        "feasibility": feasibility,
        "eligible": eligible,
        "rationale_code": rationale_code,
        "rationale_text": rationale_text,
    })


@pytest.fixture
def rubric_info():
    return {
        "text": RUBRIC_TEXT,
        "uri": RUBRIC_URI,
        "hash": RUBRIC_HASH,
    }


@pytest.fixture
def deployed_contract(direct_vm, direct_deploy):
    direct_vm.warp("2026-08-22T10:00:00Z")
    return direct_deploy("contracts/research_replication_queue_allocator.py")


@pytest.fixture
def gl_vm(deployed_contract):
    inst = object.__getattribute__(deployed_contract, "_instance")
    contract_module = sys.modules[inst.__class__.__module__]
    return getattr(contract_module, "gl").vm
