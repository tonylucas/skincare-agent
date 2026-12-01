"""The account's data, in domain models: the one interface the API, the jobs and the agent
use to read and write it.

Two adapters implement the storage methods: `supa.Database` on Supabase, and the tests'
`FakeDatabase` in memory. Rows, columns and PostgREST shapes stay inside the Supabase
adapter; nothing here or above it sees a dict of a table. The rules that combine several
of those methods (what a save does to a trial, which products cannot leave Mes produits,
what recording an analysis writes) are written once, below the storage methods, and so
run the same on both adapters.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date, datetime
from zoneinfo import ZoneInfo

from skincare import product_cache
from skincare.error_texts import french
from skincare.models import (
    DEFAULT_LANGUAGE,
    MOMENTS,
    Analysis,
    AnalysisJob,
    DayRoutine,
    Language,
    PendingProduct,
    RoutineVersion,
    Store,
)

# Mes produits per account: what fills the database without spending the model.
MAX_PRODUCTS = 50
# Analysis and chat are for adults (docs/GUARDRAILS.md): the declared birth date decides,
# counted in the service's own country.
ADULT = 18


def age(born: date, today: date) -> int:
    """Whole years: one born on 29 February turns a year older on 1 March of a common
    year, never on the 28th."""
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def today() -> date:
    return datetime.now(ZoneInfo("Europe/Paris")).date()


def names_in(days: dict[str, DayRoutine]) -> set[str]:
    """Every product name of a week, disabled ones included."""
    return {item.name for day in days.values() for moment in MOMENTS for item in day.items(moment)}


class Refused(Exception):
    """An action the app turns down: its HTTP status, and the code the front translates.

    The status rides along so each refusal is written once, where its rule is; the API
    only renders it. `message` is the code's French text (`error_texts`), the fallback
    an old client shows; `params` fill its blanks, and travel with the code.
    """

    def __init__(self, status: int, code: str, **params):
        message = french(code, **params)
        super().__init__(message)
        self.status, self.code, self.message, self.params = status, code, message, params


class Account(ABC):
    """Every read and write of one account."""

    user_id: str
    # A Supabase anonymous sign-in: it keeps its products and profile, but never spends
    # the model until it becomes a real account.
    anonymous: bool = False
    # The health-data consent (GDPR art. 9), given before any symptom or profile is kept.
    health_consent: bool = False
    # The language the app and the model speak to the person.
    language: Language = DEFAULT_LANGUAGE

    @abstractmethod
    def write_language(self, language: Language) -> None:
        """Keep the chosen language in the account's auth metadata, read back by the e-mails."""

    @abstractmethod
    def detached(self) -> Account:
        """The same account, for work that outlives the request (a background analysis)."""

    # -- profile: the observed concerns and the two free texts --------------------
    @abstractmethod
    def context(self) -> tuple[str, str, list[str]]:
        """(symptoms, profile, concerns), empty until the first PUT /context."""

    @abstractmethod
    def write_context(self, symptoms: str, profile: str, concerns: list[str] = ()) -> None: ...

    @abstractmethod
    def birth_date(self) -> date | None:
        """None until declared (`set_birth_date`)."""

    @abstractmethod
    def write_birth_date(self, born: date) -> None:
        """Once: the database refuses to change a date already set."""

    # -- routine versions ----------------------------------------------------------
    @abstractmethod
    def current_version(self) -> RoutineVersion | None:
        """The latest adopted version (a deleted one never was adopted)."""

    @abstractmethod
    def version(self, number: int) -> RoutineVersion | None:
        """A version that was not deleted."""

    @abstractmethod
    def versions(self) -> list[RoutineVersion]:
        """All of them, deleted trials included, oldest first."""

    @abstractmethod
    def insert_version(self, days: dict[str, DayRoutine], trial: bool) -> int:
        """The next version, adopted unless a trial; its products enter Mes produits."""

    @abstractmethod
    def adopt_version(self, number: int) -> bool:
        """Make a version the routine; False when it does not exist or was deleted."""

    @abstractmethod
    def delete_trial(self, number: int) -> bool:
        """Abandon a trial (soft delete); False unless it is a live, never adopted version."""

    @abstractmethod
    def rename_product(self, version: int, old: str, new: str) -> None:
        """On the version and in Mes produits, at once. Same rule as `RoutineVersion.rename`:
        where `new` is already, `old` is dropped. Mes produits shows the name found; a
        trial still holding the typed one shows it through `products_in_use`."""

    @abstractmethod
    def remove_product(self, version: int, name: str) -> None:
        """Off the version and Mes produits, at once, keeping the version: a name typed by
        mistake, not a routine change. A trial still holding it shows it through
        `products_in_use`."""

    # -- "Mes produits": the account's product list, beyond any version -----------
    @abstractmethod
    def own_product(self, name: str, key: str | None = None) -> None:
        """Add the product to the list; with `key`, also link it to its sheet."""

    @abstractmethod
    def disown_product(self, name: str) -> None: ...

    @abstractmethod
    def owned_products(self) -> dict[str, str | None]:
        """Mes produits: each name, with the sheet it links to when there is one."""

    @abstractmethod
    def owned_sheets(self) -> list[tuple[str, dict | None]]:
        """Mes produits, newest first: each name with its sheet's `info`, in one read."""

    @abstractmethod
    def delete(self) -> None:
        """The whole account: its auth user, and all its rows with it."""

    # -- analyses ------------------------------------------------------------------
    @abstractmethod
    def insert_analysis(self, analysis: Analysis) -> str:
        """Store it and return its id."""

    @abstractmethod
    def analyses(
        self, *, version: int | None = None, kind: str | None = None, limit: int | None = None
    ) -> list[Analysis]:
        """Newest first."""

    @abstractmethod
    def latest_analysis_id(self) -> str | None:
        """The id of the newest analysis, any kind and version; None before the first."""

    # -- analysis jobs -----------------------------------------------------------------
    @abstractmethod
    def start_job(self, kind: str, routine_version: int) -> AnalysisJob | None:
        """A running job, or None when this account already has one running or paused."""

    @abstractmethod
    def job(self, job_id: str) -> AnalysisJob | None: ...

    @abstractmethod
    def progress_job(self, job_id: str, progress: dict) -> None:
        """Write `stage`, `products_done` or `products_total` on a running job."""

    @abstractmethod
    def finish_job(self, job_id: str, analysis_id: str) -> None:
        """Only a running job: a late end never overwrites one already closed."""

    @abstractmethod
    def fail_job(self, job_id: str, error: str, refusal: str | None = None) -> None:
        """Only a running job, as `finish_job`; `refusal` when it was refused, not broken."""

    @abstractmethod
    def fail_stale_jobs(self, before: datetime, error: str) -> list[str]:
        """Fail this account's running jobs started before `before`; the ids of those."""

    @abstractmethod
    def pause_job(self, job_id: str, products: list[PendingProduct]) -> None:
        """Only a running job: it waits for these products to be named precisely."""

    @abstractmethod
    def resume_job(self, job_id: str, renames_left: int) -> AnalysisJob | None:
        """A paused job back to running, its progress reset and `renames_left` set; None
        unless it was paused. The database refuses a negative `renames_left`."""

    @abstractmethod
    def abandon_jobs(self, job_id: str | None = None) -> None:
        """This paused job, or every paused one of the account, left for good."""

    # -- product research cache, shared by every account --------------------------------
    @abstractmethod
    def product(self, key: str) -> dict | None: ...

    @abstractmethod
    def product_names(self) -> list[tuple[str, str]]:
        """(key, name) of every sheet."""

    @abstractmethod
    def add_product(self, key: str, name: str, info: dict) -> None:
        """First write wins: a second one of the same product is a no-op."""

    @abstractmethod
    def alias(self, key: str) -> str | None: ...

    @abstractmethod
    def add_alias(self, key: str, canonical: str) -> None: ...

    # -- quotas ------------------------------------------------------------------------
    @abstractmethod
    def consume(self, kind: str) -> str:
        """Book one analysis or one chat message: "ok", "user" or "global".

        "user" means this account's daily quota is spent, "global" the whole service's.
        """

    @abstractmethod
    def refund(self, job_id: str) -> None:
        """Give back the analysis unit a failed job booked, to the day's quota or the
        credits, where it came from. Once per job: a second call is a no-op."""

    @abstractmethod
    def refund_message(self) -> None:
        """Give back a chat message booked today: an answer that did not finish. 3 a day at
        most; nothing when none was booked."""

    @abstractmethod
    def limits(self) -> dict[str, int]:
        """Today's per-account ceiling for each kind, for display only."""

    # == rules, written once on top of the storage methods ==============================
    def book(self, kind: str) -> None:
        """Spend one unit of quota, or refuse with the reason the app shows."""
        reason = self.consume(kind)
        if reason == "global":
            # 503 like the kill switch; the code lets the front tell a busy day from a pause.
            raise Refused(503, "service_busy")
        if reason != "ok":
            raise Refused(
                429,
                "analysis_quota_exhausted" if kind == "analyses" else "quota_exhausted",
                limit=self.limits().get(kind, 0),
            )

    def set_birth_date(self, born: date) -> None:
        """Declared once, kept even under 18: a refused person cannot retry with another
        date. Support fixes a mistake by hand in SQL."""
        if self.birth_date() is not None:
            raise Refused(400, "birth_date_already_set")
        self.write_birth_date(born)
        if age(born, today()) < ADULT:
            # Health data is for adults only: what a session saved before its date goes.
            self.write_context("", "", [])

    def refuse_under_18(self) -> None:
        """Refuse, by the declared birth date, what is reserved to adults: analysis, chat
        and health data (symptoms, profile). No date yet counts as a refusal."""
        born = self.birth_date()
        if born is None:
            raise Refused(422, "birth_date_required")
        if age(born, today()) < ADULT:
            raise Refused(422, "under_18")

    def routine(self) -> RoutineVersion:
        """The routine (latest adopted version), or a throwaway V1 until the first save."""
        return self.current_version() or RoutineVersion(version=1)

    def refuse_stale_routine(self, based_on: int | None) -> None:
        """Refuse a save built on another routine than the current one (None: none yet).

        A tab left open shows an older routine: its edits, a trial among them, would
        overwrite a newer one or be compared with what it no longer starts from.
        """
        # ponytail: checked apart from the insert, so two tabs saving at the same instant
        # both pass. Move it into the SQL function if that race ever matters.
        current = self.current_version()
        if based_on != (current.version if current else None):
            raise Refused(409, "stale_routine")

    def save_routine(self, days: dict[str, DayRoutine], trial: bool = False) -> int | None:
        """A new version, or None when the week is identical to the routine.

        A routine change is adopted at once; a trial is not. A trial is never left pending:
        it is adopted or abandoned right after its evaluation, so any save abandons the
        ones still live (left by a closed app, say). The names just entered find their
        sheet now, not at the next analysis.
        """
        current = self.current_version()
        # ponytail: compared here, not in the SQL function: two identical saves racing make
        # two identical versions, which is harmless. Move the check into SQL if it matters.
        if current and current.days == days:
            return None
        for version in self.versions():
            if version.adopted_at is None and version.deleted_at is None:
                self.delete_trial(version.version)
        number = self.insert_version(days, trial)
        self.link_products(names_in(days))
        return number

    def link_products(self, names: set[str]) -> None:
        """Point each entered name of Mes produits at the sheet it resolves to, if any.

        No model involved: a name nothing resolves stays unlinked until an analysis finds it.
        """
        catalog = self.product_names()
        for name in names:
            key = product_cache.resolve(self, name, catalog)
            if key:
                self.own_product(name, key)

    def products_in_use(self) -> set[str]:
        """Names in the routine or a live trial: they cannot leave Mes produits."""
        current = self.current_version()
        return {
            name
            for version in self.versions()
            if version.deleted_at is None
            and (
                version.adopted_at is None
                or (current is not None and version.version == current.version)
            )
            for name in names_in(version.days)
        }

    def record_analysis(self, analysis: Analysis) -> str:
        """Store a finished run: its product renames onto its version, then the analysis.

        Renaming is not a routine change, so it stays on the same version. Neither write
        touches anything else, so nothing written meanwhile (a save, a message) is lost.
        """
        for product in analysis.products:
            if product.entered_name and product.entered_name != product.name:
                self.rename_product(analysis.routine_version, product.entered_name, product.name)
            # Every product researched or found in the cache now points at its sheet.
            self.own_product(product.name, product.key or None)
        return self.insert_analysis(analysis)

    def review_baseline(self) -> Analysis | None:
        """What a trial is compared with: the latest analysis of the routine, else the
        latest symptoms analysis (the routine changed since, never analysed).

        Any kind: an adopted trial's comparison scores the routine it became, and carries
        the symptoms and causes of the analysis it was compared with, so a chain of trials
        always goes back to what was observed on a lived-with routine.
        """
        current = self.current_version()
        latest = current and self.latest_analysis(current.version)
        return latest or next(iter(self.analyses(kind="symptoms", limit=1)), None)

    def latest_analysis(self, version: int) -> Analysis | None:
        return next(iter(self.analyses(version=version, limit=1)), None)

    def take_over(self, guest: Account) -> None:
        """Bring in what an anonymous session entered before signing in to this account.

        Its products always join Mes produits: a set, so nothing is overwritten. Its
        routine and profile are taken only where this account has none, since an existing
        routine is never changed behind the person's back; the profile also waits for this
        account's health consent and an adult birth date. The guest is deleted afterwards.
        """
        mine = set(self.owned_products())
        for name, key in guest.owned_products().items():
            # A product the account already has keeps its own sheet link. Past the cap
            # the rest is dropped: failing the sign-in would lose everything instead.
            if name not in mine and len(mine) < MAX_PRODUCTS:
                self.own_product(name, key)
                mine.add(name)
        guest_routine = guest.current_version()
        # Its products enter Mes produits with it: past the cap, the routine stays behind.
        if (
            guest_routine
            and self.current_version() is None
            and len(mine | names_in(guest_routine.days)) <= MAX_PRODUCTS
        ):
            self.save_routine(guest_routine.days)
        symptoms, profile, concerns = guest.context()
        has_any = symptoms or profile or concerns
        born = self.birth_date()
        if (
            has_any
            and self.health_consent
            and born
            and age(born, today()) >= ADULT
            and self.context() == ("", "", [])
        ):
            self.write_context(symptoms, profile, concerns)
        guest.delete()

    def export(self) -> Store:
        """Everything the account holds, in one document (GDPR portability), but the chat:
        its threads live in the chat's checkpointer (`chat.conversations`)."""
        symptoms, profile, concerns = self.context()
        return Store(
            versions=self.versions(),
            analyses=list(reversed(self.analyses())),
            concerns=concerns,
            symptoms=symptoms,
            profile=profile,
            birth_date=self.birth_date(),
        )
