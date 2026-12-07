import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  generateSpeech,
  streamResponse,
  transcribeAudio,
} from "@lovable.dev/ai-gateway";
import { z } from "zod";

import { DIRECTIONS, ITEM_KINDS, type AiFailure, type Lang, type ScanResult } from "./shepherd";

const LANGUAGE_NAME: Record<Lang, string> = { kk: "Kazakh", ru: "Russian" };

export function failureOf(error: unknown): AiFailure {
  if (error instanceof GatewayError) {
    console.error("AI request failed", error.code, error.httpStatus, error.ids);
    if (error instanceof PaymentRequiredError) return "credits";
    if (error instanceof RateLimitError) return "busy";
    return "unavailable";
  }
  throw error;
}

const scanSchema = z.object({
  items: z.array(z.object({ name: z.string(), kind: z.enum(ITEM_KINDS), important: z.boolean() })),
  alert: z.string(),
  direction: z.enum(DIRECTIONS),
});

const scanJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items", "alert", "direction"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "kind", "important"],
        properties: {
          name: { type: "string" },
          kind: { type: "string", enum: [...ITEM_KINDS] },
          important: { type: "boolean" },
        },
      },
    },
    alert: { type: "string" },
    direction: { type: "string", enum: [...DIRECTIONS] },
  },
};

function scanInstructions(lang: Lang, target: string): string {
  const language = LANGUAGE_NAME[lang];
  const base = `You are the eyes of a shepherd in the Kazakh steppe and mountains. You get one photo from the phone camera held in front of the shepherd.
List up to 6 of the most relevant things you can actually see: animals, plants, objects, people and dangers. Write each name in ${language}, 1-3 words, lowercase.
kind: "danger" for anything that can hurt the shepherd or the flock: predators (wolf, jackal, fox near lambs, eagle), snakes, stray dogs, poisonous plants, cliffs, deep or fast water, fire, smoke, storm clouds, vehicles close by, barbed wire, a sick, injured, trapped or fallen animal.
important: true for every danger, and for things a shepherd must know about at once: a sheep or lamb alone or apart from the flock, a newborn lamb, a stranger, a water source, a hole in a fence. Ordinary grass, sky, hills, healthy sheep in a flock and everyday objects are not important.
alert: when at least one item is important, one short calm sentence in ${language} saying what was found and, for a danger, what to do. Otherwise an empty string.
Never invent things that are not visible. If the photo is dark, blurred or shows nothing clear, return an empty list.`;
  if (!target) return `${base}\ndirection: always "unknown".`;
  return `${base}
The shepherd is looking for: "${target}". Set direction to guide them to it:
"left" or "right" when it is to that side of the picture, "up" when it is high in the picture or uphill, "down" when it is low or downhill, "forward" when it is ahead near the centre but still far, "arrived" when it is right in front of them and close, "backward" when the way ahead is blocked by a danger and they should step back, "unknown" when it cannot be seen.`;
}

export async function scanImage(
  image: string,
  lang: Lang,
  target: string,
): Promise<ScanResult | AiFailure> {
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      reasoning: { effort: "low" },
      instructions: scanInstructions(lang, target),
      input: [
        {
          role: "user",
          content: [
            { type: "input_image", image_url: `data:image/jpeg;base64,${image}`, detail: "auto" },
          ],
        },
      ],
      text: { format: { type: "json_schema", name: "scan", strict: true, schema: scanJsonSchema } },
    });
    let text = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
    }
    const parsed = scanSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : "unavailable";
  } catch (error) {
    if (error instanceof SyntaxError) return "unavailable";
    return failureOf(error);
  }
}

const EXTENSION: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "mp4",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
};

export async function transcribe(
  audio: string,
  mime: string,
  lang: Lang,
): Promise<{ text: string } | AiFailure> {
  const type = mime.split(";")[0] ?? "audio/webm";
  const file = new File([Buffer.from(audio, "base64")], `speech.${EXTENSION[type] ?? "webm"}`, {
    type,
  });
  try {
    const result = await transcribeAudio({ model: "openai/gpt-transcribe", file, language: lang });
    return { text: (typeof result === "string" ? result : result.text).trim() };
  } catch (error) {
    return failureOf(error);
  }
}

export async function answer(
  question: string,
  image: string,
  lang: Lang,
): Promise<{ text: string } | AiFailure> {
  const language = LANGUAGE_NAME[lang];
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      reasoning: { effort: "low" },
      instructions: `You are a knowledgeable helper for shepherds: sheep health, lambing, grazing, plants, weather, predators and safety in the steppe and mountains. The answer is read aloud outdoors, so reply in ${language} in one to three short, plain sentences with no lists, symbols or markdown. Give practical advice. When a photo from the shepherd's camera is attached, use it if the question is about what is in front of them. For a serious illness or injury, give the first step and say to call a veterinarian.`,
      input: [
        {
          role: "user",
          content: image
            ? [
                { type: "input_text", text: question },
                {
                  type: "input_image",
                  image_url: `data:image/jpeg;base64,${image}`,
                  detail: "auto",
                },
              ]
            : [{ type: "input_text", text: question }],
        },
      ],
    });
    let text = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
    }
    return text.trim() ? { text: text.trim() } : "unavailable";
  } catch (error) {
    return failureOf(error);
  }
}

/** Speech for one phrase, as a WAV response the browser can decode. */
export async function speak(text: string): Promise<Response> {
  try {
    const audio = await generateSpeech({
      model: "google/gemini-3.1-flash-tts-preview",
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Charon" } } },
      },
    });
    return audio.toResponse({ headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: failureOf(error) }, { status: 502 });
  }
}
