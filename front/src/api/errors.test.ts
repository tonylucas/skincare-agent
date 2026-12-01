import { ApiError, detailMessage, serverCodeText, serverText, unwrap } from "./errors";

const response = (status: number) => new Response(null, { status });

describe("detailMessage", () => {
  it("keeps an HTTPException string", () => {
    expect(detailMessage("Connexion requise.")).toBe("Connexion requise.");
  });

  it("joins validation messages without pydantic's prefix", () => {
    const detail = [{ msg: "Value error, 40 produits par moment." }, { msg: "Champ requis" }];
    expect(detailMessage(detail)).toBe("40 produits par moment.\nChamp requis");
  });

  it("returns null for anything else", () => {
    expect(detailMessage(undefined)).toBeNull();
    expect(detailMessage([{}])).toBeNull();
  });
});

describe("unwrap", () => {
  it("returns data on success", async () => {
    await expect(unwrap(Promise.resolve({ data: { reply: "ok" }, response: response(200) }))).resolves.toEqual({
      reply: "ok",
    });
  });

  it("keeps the status and the detail", async () => {
    const call = Promise.resolve({ error: { detail: "Limite atteinte." }, response: response(429) });
    await expect(unwrap(call)).rejects.toEqual(new ApiError("Limite atteinte.", 429));
    await expect(unwrap(call)).rejects.toMatchObject({ status: 429 });
  });

  it("keeps the API's code", async () => {
    const call = Promise.resolve({ error: { detail: "Limite du jour.", code: "service_busy" }, response: response(503) });
    await expect(unwrap(call)).rejects.toMatchObject({ status: 503, code: "service_busy" });
  });

  it("reports a network failure as status 0", async () => {
    await expect(unwrap(Promise.reject(new TypeError("fetch failed")))).rejects.toMatchObject({ status: 0 });
  });
});

describe("server codes", () => {
  it("translates a code, its blanks filled", () => {
    expect(serverText("analysis_failed")).toBe("L’analyse a échoué. Réessaie dans un instant.");
    expect(serverText("analysis_quota_exhausted", { limit: 3 })).toBe(
      "Limite de 3 analyses par jour atteinte. Reviens demain.",
    );
  });

  it("keeps an older row's sentence, or the model's, as is", () => {
    const sentence = "L’analyse a échoué. Réessaie dans un instant : merci.";
    expect(serverText(sentence)).toBe(sentence);
  });

  it("never shows a blank left empty", () => {
    expect(serverCodeText("analysis_quota_exhausted")).toBeNull();
    expect(serverText("analysis_quota_exhausted")).toBe("Une erreur est survenue. Réessaie dans un instant.");
  });

  it("gives an ApiError the code's text, with its params", async () => {
    const error = {
      detail: "Limite de 5 analyses par jour atteinte. Reviens demain.",
      code: "analysis_quota_exhausted",
      params: { limit: 5 },
    };
    await expect(unwrap(Promise.resolve({ error, response: response(429) }))).rejects.toMatchObject({
      message: "Limite de 5 analyses par jour atteinte. Reviens demain.",
      code: "analysis_quota_exhausted",
      params: { limit: 5 },
    });
  });

  it("keeps the server's French for a code this front does not know yet", async () => {
    const call = Promise.resolve({ error: { detail: "Nouveau refus.", code: "brand_new" }, response: response(409) });
    await expect(unwrap(call)).rejects.toMatchObject({ message: "Nouveau refus.", code: "brand_new" });
  });

  it("translates a validator's refusal by its type", () => {
    const detail = [{ type: "routine_too_long", msg: "…", ctx: { max_items: 40, max_name: 120 } }];
    expect(detailMessage(detail)).toBe("40 produits par moment et 120 caractères par nom au plus.");
  });
});
