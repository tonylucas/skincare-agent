"""The codes the API sends, against the front's French file and the texts of the server."""

import ast
import json
import re
from pathlib import Path

from skincare import jobs
from skincare.error_texts import FRENCH

ROOT = Path(__file__).parents[1]
# Where each call takes its code: a refusal of the domain or of the API, a validator's.
CODE_POSITION = {"Refused": 1, "CodedError": 1, "validation_error": 0}


def written_codes() -> set[str]:
    """Every code a refusal is raised with in the source, plus the failed jobs' and the
    chat's failures. A code must be written as is (or as `a if … else b`), so it is seen."""
    codes = {jobs.FAILED, jobs.INTERRUPTED, jobs.SATURATED, jobs.UNAVAILABLE, jobs.FILTERED}
    codes |= {jobs.OFF_TOPIC, "failed", "refused"}
    for path in (ROOT / "src/skincare").glob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Call) and getattr(node.func, "id", None) in CODE_POSITION:
                code = node.args[CODE_POSITION[node.func.id]]
                choices = [code.body, code.orelse] if isinstance(code, ast.IfExp) else [code]
                for choice in choices:
                    assert isinstance(choice, ast.Constant), f"{path.name}:{node.lineno}"
                    codes.add(choice.value)
    return codes


def test_every_code_written_has_its_french_text():
    assert written_codes() - FRENCH.keys() == set()


def test_the_front_file_holds_the_server_texts_in_i18next_form():
    front = json.loads((ROOT / "front/src/i18n/fr-FR.json").read_text())["errors"]["server"]
    assert front == {code: re.sub(r"\{(\w+)\}", r"{{\1}}", text) for code, text in FRENCH.items()}
