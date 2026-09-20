"""Three-step LangGraph agent: research products, diagnose symptoms, recommend changes."""

from __future__ import annotations

from typing import TypedDict

from langgraph.graph import END, StateGraph
from pydantic import BaseModel, Field

from skincare import product_cache, prompts, tracing
from skincare.llm import get_llm
from skincare.models import Adjustment, Analysis, ProductInfo, RoutineVersion
from skincare.supa import Database

# One analysis costs one model call per distinct product. Without a ceiling, five
# analyses a day is not a ceiling on the bill: a week holds as many product rows as
# someone cares to type.
MAX_PRODUCTS = 40


class Diagnosis(BaseModel):
    causes: list[str] = Field(default_factory=list)


class Recommendation(BaseModel):
    score: float = 0  # the model sometimes answers 7.5; rounded and clamped below
    headline: str = ""
    summary: str = ""
    adjustments: list[Adjustment] = Field(default_factory=list)


class _State(TypedDict, total=False):
    version: RoutineVersion
    symptoms: str
    profile: str
    baseline: Analysis | None
    products: list[ProductInfo]
    renames: dict[str, str]
    causes: list[str]
    score: int
    headline: str
    summary: str
    adjustments: list[Adjustment]


def build_graph(llm, db: Database):
    """Compile the research -> diagnose -> recommend graph around an injected chat model."""

    def research(state: _State) -> _State:
        # ponytail: web search is delegated to the model itself (Azure Foundry is expected to
        # browse). Wire a real search tool (tool-calling) if source quality proves insufficient.
        template = prompts.template("skincare/product-research")
        chain = template | llm.with_structured_output(ProductInfo)
        infos = []
        renames: dict[str, str] = {}
        for name in state["version"].products()[:MAX_PRODUCTS]:
            info = product_cache.get(db, name, llm)
            if info is None:
                info = chain.invoke(
                    {"product_name": prompts.quote(name, prompts.UNTRUSTED_MARKERS)}
                )
                product_cache.put(db, name, info)
                if info.name != name:
                    # The canonical spelling becomes a cache entry of its own, so the
                    # next routine that uses it hits without any fuzzy matching.
                    product_cache.put(db, info.name, info)
            if info.name != name:
                renames[name] = info.name
            infos.append(info)
        return {"products": infos, "renames": renames}

    def diagnose(state: _State) -> _State:
        template = prompts.template("skincare/routine-diagnosis")
        result = (template | llm.with_structured_output(Diagnosis)).invoke(
            {
                "routine": state["version"].as_text(),
                "products": _products_text(state["products"]),
                "symptoms": prompts.quote(state["symptoms"]),
                "profile": _profile_text(state.get("profile", "")),
            }
        )
        return {"causes": result.causes}

    def review(state: _State) -> _State:
        """Judge a routine that has not been followed yet, against what the previous one
        was blamed for. It cannot have caused anything, so nothing is imputed to it."""
        baseline = state["baseline"]
        template = prompts.template("skincare/routine-review")
        result = (template | llm.with_structured_output(Recommendation)).invoke(
            {
                "routine": state["version"].as_text(),
                "products": _products_text(state["products"]),
                "baseline_routine": prompts.quote(baseline.routine_text, prompts.UNTRUSTED_MARKERS),
                "symptoms": prompts.quote(baseline.symptoms),
                "profile": _profile_text(state.get("profile", "")),
                "causes": "\n".join(f"- {c}" for c in baseline.causes) or "Aucune retenue.",
            }
        )
        return _verdict(result) | {"causes": baseline.causes}

    def recommend(state: _State) -> _State:
        template = prompts.template("skincare/routine-recommendation")
        result = (template | llm.with_structured_output(Recommendation)).invoke(
            {
                "routine": state["version"].as_text(),
                "symptoms": prompts.quote(state["symptoms"]),
                "profile": _profile_text(state.get("profile", "")),
                "causes": "\n".join(f"- {c}" for c in state["causes"]),
            }
        )
        return _verdict(result)

    graph = StateGraph(_State)
    graph.add_node("research", research)
    graph.add_node("diagnose", diagnose)
    graph.add_node("recommend", recommend)
    graph.add_node("review", review)
    graph.set_entry_point("research")
    graph.add_conditional_edges(
        "research",
        lambda state: "review" if state.get("baseline") else "diagnose",
        {"review": "review", "diagnose": "diagnose"},
    )
    graph.add_edge("diagnose", "recommend")
    graph.add_edge("recommend", END)
    graph.add_edge("review", END)
    return graph.compile()


def _verdict(result: Recommendation) -> dict:
    return {
        # A model answering 12 or -1 must not break the gauge.
        "score": max(0, min(10, round(result.score))),
        "headline": result.headline,
        "summary": result.summary,
        "adjustments": result.adjustments,
    }


def _profile_text(profile: str) -> str:
    """Never hand the model an empty block: it would invent the missing context."""
    if not profile.strip():
        return "Aucune information sur la personne n'a été renseignée."
    return prompts.quote(profile.strip())


def _products_text(products: list[ProductInfo]) -> str:
    """The product sheets, quoted: they are shared between accounts, so one account's
    research ends up in another's prompt. Not personal data, but not trusted either."""
    return prompts.quote(
        "\n".join(
            f"- {p.name} : actifs {', '.join(p.key_ingredients) or 'inconnus'}. {p.notes}"
            for p in products
        ),
        prompts.UNTRUSTED_MARKERS,
    )


def run_analysis(
    db: Database,
    version: RoutineVersion,
    symptoms: str,
    profile: str = "",
    *,
    baseline: Analysis | None = None,
    llm=None,
) -> Analysis:
    """Run the agent on one routine version and return the resulting analysis.

    With a `baseline`, this is a review: `version` has not been followed yet, so it is
    judged on whether it answers the causes found on `baseline`, and the symptoms are
    read from that baseline rather than from what is typed today. Without one, the
    routine is the one the person has been living with and the symptoms are its own.

    Side effect: `version` adopts the product names found online, in place. Renaming a
    product is not a routine change, so it stays on the same version — the caller only
    has to persist the store afterwards.

    `llm` is keyword-only: a positional argument landing there would only fail deep inside
    the graph, with an unreadable AttributeError instead of at the call site.
    """
    if not version.products():
        return Analysis(
            routine_version=version.version,
            symptoms=symptoms,
            profile=profile,
            headline="Aucun produit renseigné.",
            summary="Aucun produit n'est renseigné dans la routine : ajoute tes produits "
            "pour obtenir une analyse.",
        )
    state = build_graph(llm or get_llm(), db).invoke(
        {
            "version": version,
            "symptoms": symptoms,
            "profile": profile,
            "baseline": baseline,
        },
        # Callbacks propagate to every node and to the nested model calls, so the trace
        # carries each prompt, its Langfuse version and each structured answer.
        config={
            "callbacks": tracing.callbacks(),
            "run_name": f"analyse-routine-v{version.version}",
            "metadata": {"routine_version": version.version},
        },
    )
    tracing.flush()
    for written, canonical in state.get("renames", {}).items():
        version.rename(written, canonical)
    return Analysis(
        kind="review" if baseline else "symptoms",
        baseline_version=baseline.routine_version if baseline else None,
        routine_version=version.version,
        routine_text=version.as_text(),
        symptoms=baseline.symptoms if baseline else symptoms,
        profile=profile,
        score=state["score"],
        headline=state["headline"],
        summary=state["summary"],
        products=state["products"],
        causes=state["causes"],
        adjustments=state["adjustments"],
    )
