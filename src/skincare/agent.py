"""Three-step LangGraph agent: research products, diagnose symptoms, recommend changes."""

from __future__ import annotations

from typing import TypedDict

from langgraph.graph import END, StateGraph
from pydantic import BaseModel, Field

from skincare import product_cache, tracing
from skincare.llm import get_llm
from skincare.models import Adjustment, Analysis, ProductInfo, RoutineVersion


class Diagnosis(BaseModel):
    causes: list[str] = Field(default_factory=list)


class Recommendation(BaseModel):
    summary: str = ""
    adjustments: list[Adjustment] = Field(default_factory=list)


class _State(TypedDict, total=False):
    version: RoutineVersion
    symptoms: str
    products: list[ProductInfo]
    causes: list[str]
    summary: str
    adjustments: list[Adjustment]


def build_graph(llm):
    """Compile the research -> diagnose -> recommend graph around an injected chat model."""

    def research(state: _State) -> _State:
        # ponytail: web search is delegated to the model itself (Azure Foundry is expected to
        # browse). Wire a real search tool (tool-calling) if source quality proves insufficient.
        model = llm.with_structured_output(ProductInfo)
        infos = []
        for name in state["version"].products():
            cached = product_cache.get(name, llm)
            if cached is not None:
                # Keep the user's own spelling on screen, not the first one ever cached.
                infos.append(cached.model_copy(update={"name": name}))
                continue
            info = model.invoke(
                "Tu es un expert en cosmétique et en dermatologie.\n"
                f"Produit de soin : « {name} ».\n"
                "Appuie-toi sur des sources en ligne (site de la marque, INCI, "
                "analyses de composition) pour donner :\n"
                "- key_ingredients : les actifs principaux ;\n"
                "- notes : les points de vigilance connus (actifs irritants, "
                "incompatibilités avec d'autres actifs, photosensibilisation) ;\n"
                "- sources : les URLs consultées. Si tu n'as trouvé aucune source, "
                "laisse la liste vide, n'invente jamais d'URL.\n"
                f"Renseigne name avec « {name} ». Réponds en français."
            )
            product_cache.put(name, info)
            infos.append(info)
        return {"products": infos}

    def diagnose(state: _State) -> _State:
        result = llm.with_structured_output(Diagnosis).invoke(
            "Tu es dermatologue. Voici la routine de soin de la semaine :\n"
            f"{state['version'].as_text()}\n\n"
            f"Informations sur les produits utilisés :\n{_products_text(state['products'])}\n\n"
            f"Symptômes décrits par la personne :\n{state['symptoms']}\n\n"
            "Croise ces éléments et liste les causes probables des symptômes "
            "(surdosage d'actifs, associations incompatibles, fréquence excessive, "
            "manque de protection solaire...). Sois concret et cite les produits "
            "concernés. Réponds en français."
        )
        return {"causes": result.causes}

    def recommend(state: _State) -> _State:
        result = llm.with_structured_output(Recommendation).invoke(
            "Tu es dermatologue. Routine actuelle :\n"
            f"{state['version'].as_text()}\n\n"
            f"Symptômes : {state['symptoms']}\n"
            f"Causes probables identifiées :\n- " + "\n- ".join(state["causes"]) + "\n\n"
            "Propose des ajustements concrets de la routine. Pour chaque ajustement :\n"
            "- target : le moment visé, par exemple « Lundi soir » ou « Toute la semaine » ;\n"
            "- change : l'action précise (espacer, supprimer, déplacer, ajouter) ;\n"
            "- reason : pourquoi, en une phrase.\n"
            "Ajoute un summary de 2 ou 3 phrases résumant le diagnostic et le plan. "
            "Réponds en français."
        )
        return {"summary": result.summary, "adjustments": result.adjustments}

    graph = StateGraph(_State)
    graph.add_node("research", research)
    graph.add_node("diagnose", diagnose)
    graph.add_node("recommend", recommend)
    graph.set_entry_point("research")
    graph.add_edge("research", "diagnose")
    graph.add_edge("diagnose", "recommend")
    graph.add_edge("recommend", END)
    return graph.compile()


def _products_text(products: list[ProductInfo]) -> str:
    return "\n".join(
        f"- {p.name} : actifs {', '.join(p.key_ingredients) or 'inconnus'}. {p.notes}"
        for p in products
    )


def run_analysis(version: RoutineVersion, symptoms: str, llm=None) -> Analysis:
    """Run the agent on one routine version and return the resulting analysis."""
    if not version.products():
        return Analysis(
            routine_version=version.version,
            symptoms=symptoms,
            summary="Aucun produit n'est renseigné dans la routine : ajoute tes produits "
            "pour obtenir une analyse.",
        )
    state = build_graph(llm or get_llm()).invoke(
        {"version": version, "symptoms": symptoms},
        # Callbacks propagate to every node and to the nested model calls, so the trace
        # carries each prompt and each structured answer.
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
        summary=state["summary"],
        products=state["products"],
        causes=state["causes"],
        adjustments=state["adjustments"],
    )
