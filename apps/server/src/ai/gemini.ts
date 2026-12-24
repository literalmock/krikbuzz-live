import { type Fetch, type Model, ModelError } from "./ask-json.ts";

const URL = "https://generativelanguage.googleapis.com/v1beta/models";

/** Gemini and Gemma models. */
export const geminiModel = (
  name: string,
  apiKey: string,
  fetch: Fetch = globalThis.fetch,
): Model => ({
  name,
  async ask({ system, user, maxTokens, temperature = 0 }, signal) {
    const response = await fetch(`${URL}/${name}:generateContent`, {
      method: "POST",
      signal,
      // In a header, because addresses end up in logs.
      headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: "minimal" },
        },
      }),
    });
    if (!response.ok) {
      const wait = /"retryDelay":\s*"([\d.]+)s"/.exec(await response.text())?.[1];
      throw new ModelError(response.status, Math.ceil(Number(wait ?? 0)));
    }
    const parts: { text?: string; thought?: boolean }[] = (await response.json()).candidates[0]
      .content.parts;
    return parts.map(({ text, thought }) => (thought ? "" : (text ?? ""))).join("");
  },
});
