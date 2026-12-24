import { z } from "zod";

/** A `since` query parameter: a whole number, 0 or more. */
export const sinceParam = z.string().regex(/^\d+$/).transform(Number).refine(Number.isSafeInteger);
