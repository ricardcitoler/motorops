# ADR 0019: Saved and shared assistant conversations

[Castellano](../../adr/0019-conversaciones-del-asistente.md) · **English**

Status: accepted (requested by Ricard on 24/12/2026: several chats, individual and shareable). Changes ADR 0018, where the
conversation was not saved.

## Context

A conversation mixes questions with workshop data. If it is shared, whoever opens it may have fewer permissions than whoever
asked: they must not read in it what they cannot open on their screen. An answer is free text, so it cannot be trimmed field
by field as is done with a record or a chart.

## Decision

- `Chat` (owner, title, `shared`) and `ChatMessage` (parts that the web app draws). They are private: not even an
  administrator sees someone else's. Sharing is with **the whole workshop**, read-only; only its owner continues it, renames
  it, shares it or deletes it.
- **Each message stores the permissions with which it was obtained** (`needs`). While the assistant searches,
  `recordPermissions` notes down each `can(user, permission)` that is granted; as services only decide with `can`, there is no
  per-tool list to maintain. A message is only shown to someone who has all those permissions today; if any is missing, the
  web app says that some messages are not shown.
- **Permissions are inherited.** What was said earlier is reminded to the model and it may repeat it, so each message also
  carries those of the previous ones.
- If whoever asks lacks a `*.viewAll`, their answer comes from "their" records: `own:<permission>` is noted down and another
  person only sees it if they can see them all.
- The same rule applies to the owner: if their role changes, they stop seeing what they can no longer query.
- The browser only sends the question and the conversation's id (which it generates). The API reads the rest from the
  database, so it can no longer make up previous answers. The model is reminded of the last 30 messages.
- Of the tools, the output of charts is stored and, for the rest, only whether they worked. A saved chart is a snapshot of the
  moment it was requested.

## Consequences

- The rule is cautious: it may hide too much (`analytics.view` is also needed to read a calculated figure), never too little.
- A permission decision that did not go through `can` would not be noted. `SearchService` receives a separate user and the
  tool only notes the types that come out: otherwise, searching for a plate would require being able to see suppliers and
  employees.
- Questions are written by a person: on sharing, they are told that these will be read too.
- Conversations do not expire: they are deleted by hand.
- The answer is saved as it is shown (each chart, proposal or text), not at the end: if the person reloads, closes or stops
  it, what they had already seen is kept. If nothing had been shown yet, only the question remains.
