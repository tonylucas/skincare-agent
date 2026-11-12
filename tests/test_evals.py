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


def test_a_sheet_needs_its_category_name_actives_and_a_source():
    from evals.products import sheet

    expected = {"category": ["soin"], "name": ["cicaplast"], "ingredients": [["panthenol"]]}
    good = {
        "category": "soin",
        "name": "La Roche-Posay Cicaplast Baume B5+",
        "key_ingredients": ["Panthénol 5 %"],
        "sources": ["https://www.laroche-posay.fr/cicaplast"],
    }
    assert sheet(output=good, expected_output=expected).value
    wrong = good | {"name": "Effaclar Duo+", "key_ingredients": ["niacinamide"], "sources": []}
    assert sheet(output=wrong, expected_output=expected).comment.count(";") == 2
    unclear = {"category": "ambigu", "name": "la roche posay"}
    assert sheet(output=unclear, expected_output={"category": ["ambigu", "introuvable"]}).value
    assert not sheet(output=unclear, expected_output=expected).value
