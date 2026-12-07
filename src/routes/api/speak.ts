import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const body = z.object({ text: z.string().trim().min(1).max(600) });

// Returns raw audio for one phrase; the app plays it for alerts, directions and answers.
export const Route = createFileRoute("/api/speak")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
        const { speak } = await import("@/lib/shepherd.server");
        return speak(parsed.data.text);
      },
    },
  },
});
