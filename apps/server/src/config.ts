import { z } from "zod";
import { emailSchema, passwordSchema } from "./auth/routes.ts";

/** An empty line in .env means "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

/** Models to try in order, separated by commas. */
const modelList = (names: string) =>
  z
    .string()
    .default(names)
    .transform((list) => list.split(",").map((name) => name.trim()))
    .pipe(z.array(z.string().min(1)).min(1));

/** Keys are base64url text for a fixed number of bytes. */
const key = (bytes: number) =>
  z
    .string()
    .refine(
      (text) => /^[\w-]+$/.test(text) && Buffer.from(text, "base64url").length === bytes,
      `Must be ${bytes} bytes in base64url`,
    );

const schema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** Links several instances. One instance on its own does not need it. */
    REDIS_URL: optional(z.url({ protocol: /^rediss?$/ })),
    AUTH_SECRET: z.string().min(32),
    ADMIN_EMAIL: optional(emailSchema),
    ADMIN_PASSWORD: optional(passwordSchema),
    /** A public fan account for people trying the app. */
    DEMO_FAN_EMAIL: optional(emailSchema),
    DEMO_FAN_PASSWORD: optional(passwordSchema),
    /** Without it, only the word filter checks chat. */
    GROQ_API_KEY: optional(z.string().min(1)),
    /** Without it, commentary stays plain, and Ask relies on Groq. */
    GEMINI_API_KEY: optional(z.string().min(1)),
    MODERATION_MODELS: modelList("openai/gpt-oss-safeguard-20b,openai/gpt-oss-20b"),
    COMMENTARY_MODELS: modelList("gemma-4-26b-a4b-it,gemini-3.1-flash-lite"),
    ASK_MODELS: modelList(
      "gemini-3.5-flash-lite,openai/gpt-oss-120b,gemini-3.1-flash-lite,openai/gpt-oss-20b",
    ),
    /** The pair that signs wicket alerts. Without it, alerts are off. */
    VAPID_PUBLIC_KEY: optional(key(65)),
    VAPID_PRIVATE_KEY: optional(key(32)),
    /** Where a push service can reach whoever runs this server. */
    VAPID_SUBJECT: z
      .string()
      .regex(/^(mailto:|https:\/\/)\S+$/)
      .default("mailto:admin@example.com"),
    HOST: z.string().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    /** True behind one proxy that reports each fan's address. Otherwise fans could fake theirs. */
    TRUST_PROXY: optional(z.stringbool()),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
  })
  .refine((env) => !env.ADMIN_EMAIL === !env.ADMIN_PASSWORD, {
    path: ["ADMIN_PASSWORD"],
    message: "Set both ADMIN_EMAIL and ADMIN_PASSWORD, or neither",
  })
  .refine((env) => !env.DEMO_FAN_EMAIL === !env.DEMO_FAN_PASSWORD, {
    path: ["DEMO_FAN_PASSWORD"],
    message: "Set both DEMO_FAN_EMAIL and DEMO_FAN_PASSWORD, or neither",
  })
  .refine((env) => !env.VAPID_PUBLIC_KEY === !env.VAPID_PRIVATE_KEY, {
    path: ["VAPID_PRIVATE_KEY"],
    message: "Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither",
  });

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = schema.safeParse(env);
  // Report names and reasons only: values may be secrets.
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  return result.data;
}
