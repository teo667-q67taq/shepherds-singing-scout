<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- AI calls go through `@lovable.dev/ai-gateway` in `src/lib/shepherd.server.ts` only; the browser reaches them via `src/lib/shepherd.functions.ts` and `/api/speak`. Why: keeps the key and prompts on the server.
- Speech is fetched as raw audio from `/api/speak` and played through one Web Audio context in `src/lib/voice.ts`, unlocked on a tap. Why: phones block sound that does not follow a touch, and audio is too large for server-function JSON.
- Announcement and direction rules are pure functions in `src/lib/shepherd.ts`, tested in `src/test/shepherd.test.ts`. Why: the camera loop stays thin and the rules stay checkable.
- All visible and spoken text lives in `src/lib/shepherd-text.ts` for every supported language. Why: no language may fall behind.
- After changing models run `bunx ai-gateway generate --model <slug>...` for the non-bundled models in use. Why: request types come from the generated declarations.
