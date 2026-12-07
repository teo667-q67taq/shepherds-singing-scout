import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { answer, scanImage, transcribe } from "./shepherd.server";

const lang = z.enum(["kk", "ru"]);
const image = z.string().max(600_000);

export const scanFrame = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ image: image.min(100), lang, target: z.string().max(80) }).parse(d),
  )
  .handler(async ({ data }) => {
    const result = await scanImage(data.image, data.lang, data.target.trim());
    return typeof result === "string"
      ? ({ ok: false, error: result } as const)
      : ({ ok: true, result } as const);
  });

export const transcribeSpeech = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({ audio: z.string().min(100).max(4_000_000), mime: z.string().max(60), lang })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const result = await transcribe(data.audio, data.mime, data.lang);
    return typeof result === "string"
      ? ({ ok: false, error: result } as const)
      : ({ ok: true, text: result.text } as const);
  });

export const answerQuestion = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ question: z.string().min(1).max(500), image, lang }).parse(d))
  .handler(async ({ data }) => {
    const result = await answer(data.question, data.image, data.lang);
    return typeof result === "string"
      ? ({ ok: false, error: result } as const)
      : ({ ok: true, text: result.text } as const);
  });
