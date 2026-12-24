import { type Fetch, type Model, ModelError } from "./ask-json.ts";

const URL = "https://api.groq.com/openai/v1/chat/completions";

export const groqModel = (
  name: string,
  apiKey: string,
  fetch: Fetch = globalThis.fetch,
): Model => ({
  name,
  async ask({ system, user, maxTokens, temperature = 0 }, signal) {
    const response = await fetch(URL, {
      method: "POST",
      signal,
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: name,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature,
        reasoning_effort: "low",
        max_completion_tokens: maxTokens,
        response_format: { type: "json_object" },
      }),
    });
    if (!response.ok) {
      throw new ModelError(response.status, Number(response.headers.get("retry-after")));
    }
    return (await response.json()).choices[0].message.content;
  },
});
