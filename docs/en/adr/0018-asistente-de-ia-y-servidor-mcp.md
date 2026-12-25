# ADR 0018: AI assistant and MCP server

[Castellano](../../adr/0018-asistente-de-ia-y-servidor-mcp.md) · **English**

Status: accepted (Ricard, 24/12/2026: a provider per company, with its own key and off until an administrator turns it on)

## Context

People want to ask the program in plain language: about the workshop's data, about how something is done, or to have a chart
drawn. The model may be a paid one (Claude, ChatGPT, Gemini, Mistral) or a local one, and nobody should get from the AI a
record they cannot see on their own screen.

## Decision

### Closed tools, not access to the database

- The AI neither writes SQL nor receives the database. It can only call eight tools (`assistant/assistant.tools.ts`): search,
  list and read records, view the data catalogue, calculate figures, view dashboards, save charts and read the wiki.
- Each tool calls **the same services as the screens**, with the user who is asking: workshop, permissions and
  `workOrderScope` are the usual ones. `RECORDS` declares the permission of each type and a test compares it with the user.
- They neither modify nor delete the workshop's data. They write charts to the dashboards of whoever is asking, and proposals
  of new records or edits, which only the person can save (ADR 0021).
- The public link of the quote is removed from everything they return.

### Two doors to the same tools

- **Assistant** (`POST /assistant/chat`, `@nestjs/ai`): the conversation happens inside the application, with the user's
  session. It is stored in the database (ADR 0019) and only the question comes from the browser, so it cannot slip in false
  tool results or system instructions.
- **MCP** (`/api/v1/mcp`, `@nestjs/mcp`): for outside applications, such as Claude Code. You get in with a personal key
  (`McpKey`): only its hash is stored, it expires, it is only valid on that route, and every request checks the person's
  access, their permission and that the workshop allows it. Changing the password deletes them. The session cookie is not
  valid on that route.

### Provider per workshop

- `AiSettings` stores the provider, the model and the encrypted key (`AI_SECRET_KEY`). The key never leaves the API again and,
  when changing provider, another must be typed: the stored one is never sent to a different provider.
- Without a row there is no AI and no data goes out. It is turned on by those with `settings.manage` and used by those with
  `assistant.use`. Changes are recorded in the audit log, without the key.
- The providers' addresses are fixed. The local model's (`AI_LOCAL_URL`) is set by whoever deploys: if a workshop could type
  it, it could make the server call its internal network.

### What the model writes is not to be trusted

- Records contain text from customers, which may try to give the model instructions. The worst it can achieve is a wrong
  answer or proposal: no tool changes data without the person confirming it, and answers are drawn **without external images
  or links**, so that it cannot leak data through an address.
- If every figure query of an answer fails, the web app warns that the numbers cannot be trusted. It was added after seeing a
  small local model make them up.

### Chat and connections panel

- The chat is a floating window in the application's frame, and `/asistente` is the same chat on a full page: they share the
  open conversation. Whoever can connect an AI sees the button even when it is off.
- `/conexiones` (`settings.manage`) gathers the provider, a connection test and the MCP keys of the whole workshop, which that
  permission can revoke but not see. The test (`POST /assistant/settings/test`) sends the real tools, so as to also discover
  a model that does not know how to use them.
- The model is given the usual periods already calculated and the dates in the workshop's time: small local models get it
  wrong when subtracting months or converting from UTC.

## Consequences

- Limits: 20 questions per minute, 10 steps and 400,000 tokens per question. There is no monthly spending cap: it is set in
  the provider's account.
- With MCP, the data queried goes out to whichever application each person connects. That is why it is turned on separately.
- A new record type is added to `RECORD_TYPES`, `RECORDS` and the tools' two `switch` statements. A new dataset in the
  catalogue (ADR 0017) is seen by the tools without doing anything.
- A small local model answers, but takes longer and makes more mistakes. With `qwen3:14b` on a 16 GB card, each question took
  between 6 and 80 seconds; without its prior reasoning (`reasoningEffort: 'none'`), with the data catalogue in the
  instructions and the results in sentences (`summary.ts`), between 2 and 11. Ollama needs at least 16,000 tokens of context
  (`OLLAMA_CONTEXT_LENGTH`).
