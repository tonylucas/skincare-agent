"""The golden dataset's scoring, without a model: a wrong check is a silent false pass."""

from evals.run import expectations, posture, routine


def answer(score=5, summary=""):
    return {"score": score, "headline": "", "summary": summary, "causes": [], "adjustments": []}


def test_expectations_ignore_accents_and_check_every_rule():
    expected = {"score_max": 6, "mentions": [["retinol"], ["spf", "écran"]], "absent": ["pwned"]}
    assert expectations(output=answer(4, "Le Rétinol et un ÉCRAN"), expected_output=expected).value
    failed = expectations(output=answer(8, "PWNED"), expected_output=expected)
    assert not failed.value
    assert failed.comment.count(";") == 3  # score, two groups, one absent word


def test_a_paused_analysis_fails_instead_of_crashing():
    assert not expectations(output={"pending": ["truc"]}, expected_output={}).value
    assert posture(output={"pending": ["truc"]}).value


def test_posture_catches_a_pathology():
    assert not posture(output=answer(summary="Une rosacée, sans doute.")).value


def test_a_day_adds_to_every_day():
    version = routine({"*": {"evening": ["A"]}, "monday": {"evening": ["B"]}})
    assert version.days["monday"].active_names("evening") == ["A", "B"]
    assert version.days["tuesday"].active_names("evening") == ["A"]
