import type { Model } from "./ask-json.ts";
import { geminiModel } from "./gemini.ts";
import { groqModel } from "./groq.ts";

interface Keys {
  GEMINI_API_KEY?: string | undefined;
  GROQ_API_KEY?: string | undefined;
}

/** The named models, without those whose provider has no key. */
export function modelsFor(names: string[], keys: Keys): Model[] {
  return names.flatMap((name) => {
    const isGoogle = /^gem(?:ini|ma)-/.test(name);
    const key = isGoogle ? keys.GEMINI_API_KEY : keys.GROQ_API_KEY;
    if (!key) return [];
    return [isGoogle ? geminiModel(name, key) : groqModel(name, key)];
  });
}
