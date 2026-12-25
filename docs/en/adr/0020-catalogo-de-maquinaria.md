# ADR 0020: Machinery catalogue and recommendation criteria

[Castellano](../../adr/0020-catalogo-de-maquinaria.md) · **English**

Date: 2026-12-24. Status: accepted.

## Context

A workshop that sells and rents machines from several makes has new salespeople who know nothing about forklifts. They need to find the right one, and the AI assistant needs to answer with catalogue data and with the workshop's own criteria ("in these cases, this machine").

## Decision

- **A section with structured sheets and, on top of it, the AI.** Not a knowledge base of PDFs: the filters by load, height and aisle need numbers, and a small model (local Qwen) reads the tables in a PDF badly and makes up what is missing.
- `CatalogModel` is a model that can be offered; `Machine` is a machine the workshop has. They are not joined by a foreign key: the sheet shows the fleet machines with the same make and model.
- **Every sheet carries its source** (`sourceName` required, link and day it was checked).
- **Capacity by height is a separate piece of data** (`residualLoads`, one "mm: kg" line each). With load and height, the API removes those that cannot lift it that high (`capacityAt` in shared); if the manufacturer does not publish it, the machine comes out marked "not published" instead of being taken as good.
- **The notes** (`CatalogNote`) recommend or advise against, for one model or its whole range. They are free text: whether they apply is decided by the person or the AI.
- The assistant has one tool, `find_catalog_machines`, which returns a few sheets in sentences with units, their link, their source and the workshop's notes, which take precedence. If none comes out, it only gives up power source and type, and says which; load, height, aisle and environment are physical limits and are not removed. With rough terrain, aisle and environment are ignored, because the local model drags them along from the previous question.
- **The starting sheets** (`catalog/base-catalog.ts`) are loaded with a button when the catalogue is empty, and overwrite nothing. The seed does not delete the catalogue: it is written by hand.

## Use of the manufacturers' material

Jungheinrich's terms do not allow its content to be reproduced, and for Heli España and Mora no terms allowing it were found. Only measurements and performance figures are stored, with a link to the original sheet. No photos, texts or PDFs until there is written permission from each supplier. This is not a legal assessment.

## Consequences

- Sheets age: `checkedOn` says when each one was checked.
- There are no prices, photos or full load charts.
- Capacity by height is text and is compared in the API; with thousands of models it would have to move to a table.
- The assistant receives the 40 most recent notes.
