"""The account's data, table by table: rows of `supa.Database` in, domain models out.

What `Store` used to do on a JSON blob (the current version, the review baseline, the
messages of a version) is a query here. Every write is an insert, except the profile's
two texts and the product renames, which each touch their own rows only.
"""

from __future__ import annotations

from skincare import product_cache
from skincare.models import DAYS, MOMENTS, Analysis, ChatMessage, DayRoutine, RoutineVersion, Store
from skincare.models.chat import Conversation
from skincare.supa import Database

# What an analysis shows in one piece and never changes afterwards: the `result` column.
# Everything else of Analysis is a column of its own.
RESULT_FIELDS = {"products", "causes", "cause_reviews", "new_causes", "adjustments"}


# -- routine ------------------------------------------------------------------------
def items_of(days: dict[str, DayRoutine]) -> list[dict]:
    """The week as `routine_items` rows; `position` keeps the order of each moment."""
    return [
        {"day": day, "moment": moment, "position": i, "name": item.name, "active": item.active}
        for day in DAYS
        for moment in MOMENTS
        for i, item in enumerate(days.get(day, DayRoutine()).items(moment))
    ]


def version_of(row: dict) -> RoutineVersion:
    # Plain dicts, validated once below: Pydantic does not revalidate model instances.
    days: dict[str, dict[str, list[dict]]] = {day: {m: [] for m in MOMENTS} for day in DAYS}
    for item in sorted(row.get("routine_items") or [], key=lambda i: i["position"]):
        days[item["day"]][item["moment"]].append({"name": item["name"], "active": item["active"]})
    return RoutineVersion.model_validate(
        {
            "version": row["number"],
            "created_at": row["created_at"],
            "adopted_at": row.get("adopted_at"),
            "deleted_at": row.get("deleted_at"),
            "days": days,
        }
    )


def current_version(db: Database) -> RoutineVersion:
    """The routine (latest adopted version), or a throwaway V1 until the first save."""
    row = db.current_version()
    return version_of(row) if row else RoutineVersion(version=1)


def get_version(db: Database, number: int) -> RoutineVersion | None:
    row = db.version(number)
    return version_of(row) if row else None


def save_version(
    db: Database, days: dict[str, DayRoutine], trial: bool = False, replaces: int | None = None
) -> int | None:
    """A new version, or None when the week is identical to the routine.

    A routine change is adopted at once; a trial is not. `replaces` is the trial being
    edited: kept as is when unchanged, else deleted once its successor is saved, unless
    it was evaluated meanwhile (then both stay).
    """
    current = db.current_version()
    # ponytail: compared here, not in the SQL function: two identical saves racing make two
    # identical versions, which is harmless. Move the check into the function if it matters.
    if current and version_of(current).days == days:
        return None
    old = get_version(db, replaces) if trial and replaces is not None else None
    if old and old.adopted_at is None and old.days == days:
        return old.version
    number = db.save_version(items_of(days), trial)
    if old and old.adopted_at is None and not db.analyses(version=old.version, limit=1):
        db.delete_trial(old.version)
    return number


def link_products(db: Database, names: set[str]) -> None:
    """Point each entered name of Mes produits at the sheet it resolves to, if any.

    No model involved: a name nothing resolves stays unlinked until an analysis finds it.
    """
    catalog = db.product_names()
    for name in names:
        key = product_cache.resolve(db, name, catalog)
        if key:
            db.own_product(name, key)


def products_in_use(db: Database) -> set[str]:
    """Names in the routine or a live trial: they cannot leave Mes produits."""
    current = db.current_version()
    return {
        item["name"]
        for row in db.versions()
        if not row.get("deleted_at")
        and (row.get("adopted_at") is None or (current and row["number"] == current["number"]))
        for item in row.get("routine_items") or []
    }


# -- profile ------------------------------------------------------------------------
def load_context(db: Database) -> tuple[str, str]:
    """(symptoms, profile), empty until the first PUT /context."""
    row = db.read_profile() or {}
    return row.get("symptoms", ""), row.get("profile", "")


# -- analyses -----------------------------------------------------------------------
def analysis_row(analysis: Analysis) -> dict:
    """Columns plus `result`. Computed labels (`level`, `when`, `status_label`) are
    serialized with the data: the front reads them, it never recomputes them."""
    data = analysis.model_dump(mode="json")
    return {
        **{key: value for key, value in data.items() if key not in RESULT_FIELDS},
        "result": {key: data[key] for key in RESULT_FIELDS},
    }


def analysis_of(row: dict) -> Analysis:
    columns = {key: value for key, value in row.items() if key not in ("id", "user_id", "result")}
    return Analysis.model_validate({**columns, **(row.get("result") or {})})


def record_analysis(db: Database, analysis: Analysis) -> str:
    """Store a finished run: its product renames onto its version, then the analysis.

    Renaming is not a routine change, so it stays on the same version. Neither write
    touches anything else, so nothing written meanwhile (a save, a message) is lost.
    """
    for product in analysis.products:
        if product.entered_name and product.entered_name != product.name:
            db.rename_product(analysis.routine_version, product.entered_name, product.name)
            # Mes produits shows the name found; a trial still holding the typed one
            # shows it through products_in_use, the list's other source.
            db.disown_product(product.entered_name)
        # Every product researched or found in the cache now points at its sheet.
        db.own_product(product.name, product.key or None)
    return db.insert_analysis(analysis_row(analysis))


def last_symptom_analysis(db: Database) -> Analysis | None:
    """The analysis a review is judged against: the latest one of a lived-with routine.

    A review of a review would judge a plan against a plan.
    """
    rows = db.analyses(kind="symptoms", limit=1)
    return analysis_of(rows[0]) if rows else None


def latest_analysis_for(db: Database, version: int) -> Analysis | None:
    rows = db.analyses(version=version, limit=1)
    return analysis_of(rows[0]) if rows else None


# -- chat ---------------------------------------------------------------------------
def messages_for(db: Database, version: int, limit: int | None = None) -> list[ChatMessage]:
    return [ChatMessage.model_validate(row) for row in db.messages(version, limit)]


def add_exchange(db: Database, version: int, question: str, reply: str) -> None:
    db.add_messages(version, [("user", question), ("assistant", reply)])


# -- export -------------------------------------------------------------------------
def export(db: Database) -> Store:
    """Everything the account holds, in one document (GDPR portability)."""
    symptoms, profile = load_context(db)
    conversations: dict[int, Conversation] = {}
    for row in db.all_messages():
        version = row["routine_version"]
        conversations.setdefault(version, Conversation(routine_version=version))
        conversations[version].messages.append(ChatMessage.model_validate(row))
    return Store(
        versions=[version_of(row) for row in db.versions()],
        analyses=[analysis_of(row) for row in reversed(db.analyses())],
        conversations=list(conversations.values()),
        symptoms=symptoms,
        profile=profile,
    )
