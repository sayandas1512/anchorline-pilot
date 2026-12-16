// Gemini calls with JSON output validated by Zod. Every call's tokens are priced and logged (daily cost).
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { env } from "./config";
import { q } from "./db";

let client: GoogleGenAI | null = null;
function ai() {
  if (!client) client = new GoogleGenAI({ apiKey: env.geminiKey, apiVersion: "v1beta" });
  return client;
}

export async function generateJson<T extends z.ZodTypeAny>(opts: {
  purpose: string;
  system: string;
  prompt: string;
  schema: T;
  temperature?: number;
  /** Low-latency mode for interactive answers (the chat): minimal model thinking. */
  fast?: boolean;
}): Promise<z.infer<T>> {
  const jsonSchema = z.toJSONSchema(opts.schema, { target: "draft-7" });
  let lastErr: unknown;
  for (let attempt = 0; attempt < (opts.fast ? 2 : 3); attempt++) {
    try {
      const r = await ai().models.generateContent({
        model: env.geminiModel,
        contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
        config: {
          systemInstruction: opts.system,
          temperature: opts.temperature ?? 0.2,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchema,
          ...(opts.fast ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } } : {}),
        },
      });
      const u = r.usageMetadata ?? {};
      const inTok = u.promptTokenCount ?? 0;
      const outTok = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
      const usd = (inTok * env.geminiInPrice + outTok * env.geminiOutPrice) / 1e6;
      await q("insert into llm_costs (purpose, model, input_tokens, output_tokens, usd) values ($1,$2,$3,$4,$5)", [
        opts.purpose,
        env.geminiModel,
        inTok,
        outTok,
        usd,
      ]).catch(() => {});
      const text = r.text ?? "";
      return opts.schema.parse(JSON.parse(text));
    } catch (e) {
      lastErr = e;
      const msg = String(e);
      // Rate limit or overload: back off and retry. Anything else: retry once quickly.
      await new Promise((res) => setTimeout(res, /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE/.test(msg) ? 4000 * (attempt + 1) : 800));
    }
  }
  throw new Error(`Gemini ${opts.purpose} failed: ${String(lastErr).slice(0, 300)}`);
}
