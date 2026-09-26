from skincare.normalize_stores import normalized


def test_a_legacy_blob_gets_the_shape_the_front_reads():
    legacy = {
        "versions": [
            {
                "version": 1,
                "created_at": "2026-01-01T00:00:00Z",
                "days": {"monday": {"morning": "Cleanser"}},
            }
        ],
        "analyses": [
            {
                "routine_version": 1,
                "created_at": "2026-01-02T00:00:00Z",
                "score": 6,
                "headline": "Ok",
                "summary": "",
                "symptoms": "rougeurs",
                "causes": ["Le rétinol irrite"],
                "adjustments": [
                    {"priority": "Haute", "target": "Lundi soir", "change": "x", "reason": "y"}
                ],
            }
        ],
    }
    fresh = normalized(legacy)
    analysis = fresh["analyses"][0]
    assert analysis["causes"][0]["label"] == "Le rétinol irrite"
    assert analysis["adjustments"][0]["when"] == "Lundi soir"
    assert analysis["adjustments"][0]["priority"] == "haute"
    assert "level" in analysis  # computed, null here: no product was researched
    assert fresh["versions"][0]["days"]["monday"]["morning"] == [
        {"name": "Cleanser", "active": True}
    ]
    assert normalized(fresh) is None
