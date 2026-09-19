"""Three-step LangGraph agent: research products, diagnose symptoms, recommend changes."""

from __future__ import annotations

from typing import TypedDict

from langgraph.graph import END, StateGraph
from pydantic import BaseModel, Field

from skincare import product_cache, prompts, tracing
from skincare.llm import get_llm
from skincare.models import Adjustment, Analysis, ProductInfo, RoutineVersion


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
    products: list[ProductInfo]
    causes: list[str]
    score: int
    headline: str
    summary: str
    adjustments: list[Adjustment]


def build_graph(llm):
    """Compile the research -> diagnose -> recommend graph around an injected chat model."""

    def research(state: _State) -> _State:
        # ponytail: web search is delegated to the model itself (Azure Foundry is expected to
        # browse). Wire a real search tool (tool-calling) if source quality proves insufficient.
        template = prompts.template("skincare/product-research")
        chain = template | llm.with_structured_output(ProductInfo)
        infos = []
        for name in state["version"].products():
            cached = product_cache.get(name, llm)
            if cached is not None:
                # Keep the user's own spelling on screen, not the first one ever cached.
                infos.append(cached.model_copy(update={"name": name}))
                continue
            info = chain.invoke({"product_name": name})
            product_cache.put(name, info)
            infos.append(info)
        return {"products": infos}

    def diagnose(state: _State) -> _State:
        template = prompts.template("skincare/routine-diagnosis")
        result = (template | llm.with_structured_output(Diagnosis)).invoke(
            {
                "routine": state["version"].as_text(),
                "products": _products_text(state["products"]),
                "symptoms": state["symptoms"],
                "profile": _profile_text(state.get("profile", "")),
            }
        )
        return {"causes": result.causes}

    def recommend(state: _State) -> _State:
        template = prompts.template("skincare/routine-recommendation")
        result = (template | llm.with_structured_output(Recommendation)).invoke(
            {
                "routine": state["version"].as_text(),
                "symptoms": state["symptoms"],
                "profile": _profile_text(state.get("profile", "")),
                "causes": "\n".join(f"- {c}" for c in state["causes"]),
            }
        )
        return {
            # A model answering 12 or -1 must not break the gauge.
            "score": max(0, min(10, round(result.score))),
            "headline": result.headline,
            "summary": result.summary,
            "adjustments": result.adjustments,
        }

    graph = StateGraph(_State)
    graph.add_node("research", research)
    graph.add_node("diagnose", diagnose)
    graph.add_node("recommend", recommend)
    graph.set_entry_point("research")
    graph.add_edge("research", "diagnose")
    graph.add_edge("diagnose", "recommend")
    graph.add_edge("recommend", END)
    return graph.compile()


def _profile_text(profile: str) -> str:
    """Never hand the model an empty block: it would invent the missing context."""
    return profile.strip() or "Aucune information sur la personne n'a été renseignée."


def _products_text(products: list[ProductInfo]) -> str:
    return "\n".join(
        f"- {p.name} : actifs {', '.join(p.key_ingredients) or 'inconnus'}. {p.notes}"
        for p in products
    )


def run_analysis(
    version: RoutineVersion, symptoms: str, profile: str = "", *, llm=None
) -> Analysis:
    """Run the agent on one routine version and return the resulting analysis.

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
    state = build_graph(llm or get_llm()).invoke(
        {"version": version, "symptoms": symptoms, "profile": profile},
        # Callbacks propagate to every node and to the nested model calls, so the trace
        # carries each prompt, its Langfuse version and each structured answer.
        config={
            "callbacks": tracing.callbacks(),
            "run_name": f"analyse-routine-v{version.version}",
            "metadata": {"routine_version": version.version},
        },
    )
    tracing.flush()
    return Analysis(
        routine_version=version.version,
        symptoms=symptoms,
        profile=profile,
        score=state["score"],
        headline=state["headline"],
        summary=state["summary"],
        products=state["products"],
        causes=state["causes"],
        adjustments=state["adjustments"],
    )
