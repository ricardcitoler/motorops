# ADR 0022: Checked answers from the assistant

[Castellano](../../adr/0022-respuestas-comprobadas-del-asistente.md) · **English**

Date: 2026-12-24. Status: accepted.

## Context

The assistant, above all with the local model, sometimes writes a figure nobody has given it, adds conditions to a query or repeats a mistake from an earlier answer. Instructions reduce this but do not prevent it, and an answer you cannot trust is of no use.

## Decision

- **The program is in control, not the model** (`assistant/guard.ts`). It wraps any provider's model and holds back each answer until it has been checked.
- **Every figure and every link to a record must be** in what the tools returned for that answer or in what the person wrote (`grounding.ts`). Earlier answers do not count as a source, so a mistake does not pass from one to the next. Rounding and unit changes are accepted (mm to m, minutes to hours); a sum done by the model is not.
- If something does not add up, the model repeats it, at most twice and knowing what is wrong. If it insists, the person reads that it could not be answered.
- **What nobody wrote is removed from the catalogue search**: power source, type, environment and measurements, looking at the unit too ("6 metres" is not 6,000 kg). For "the one that … most" only the last question counts, unless it points to what came before ("of those").
- **Maximums, minimums and comparisons are made by the tool** over all the records: `rank` in `find_catalog_machines` (`catalog/ranking.ts`) and `sortBy` in `list_records`. The model used to choose the largest of the few it saw, with real figures, and the check did not notice. "The biggest" is always the one that carries the most weight.
- **The tools hand over ready-made what the model would have to calculate.** `query_data` names each bucket with its two dates: given only the Monday, the model made up the end of the week and the check rejected an answer that was otherwise good. A chart type the query does not support is swapped for the closest one (`fittingChart`).
- **The program decides on what the question leaves unsaid** (`asAsked`): what is outstanding has no period; a chart by weeks or months without dates means the last 8 weeks or the last 6 months, and its days are written under the answer; "how many" and "how much" of a debt choose the measure, and the query always gives both figures.
- **A name in the question that no tool has returned is not taken as good** (`unknownNames`): with a customer that does not exist, the model queried everyone's total and said it was theirs.
- **Made-up images and buttons next to a chart are removed** (`tidy`), and the local model is stopped when it starts an embedded image.
- **It does not state what a machine lifts at a height its sheet does not give** (`unprovenLoads`): the figures are those of the question, so the figure check does not notice. If the model insists, that sentence is removed.
- **What the check rejects is measured too**: with `AI_GUARD_LOG=<file>` the API notes each rejection, and they must be read to know whether the answer was bad.
- **Under a catalogue answer there is a notice written by the program** (`assistant/catalog-notice.ts`): how many sheets match and how many are shown, with a link to all of them; which condition was not used, and which data is not stated. It does not go into the model's history.
- The checks understand questions and answers in Spanish, Catalan and English.
- `pnpm --filter api eval:assistant` asks the connected model chained questions and counts the failures. It must be run before and after touching instructions, tools or model.

## Consequences

- The answer appears whole once it has been checked, not word by word, and takes longer if it has to be repeated.
- `unknownNames` only looks at names of two or more words.
- It does not detect a figure that exists but has been put in the wrong place, nor a mistaken explanation in words.
- The MCP server does not go through here: there, each person's own application answers.
