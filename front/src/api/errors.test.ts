import { ApiError, detailMessage, unwrap } from "./errors";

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
