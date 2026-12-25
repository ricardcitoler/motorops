# ADR 0074: Working with a bad connection

[Castellano](../../adr/0074-trabajar-con-mala-conexion.md) · **English**

Status: proposed (pending review by Ricard)

## Context

Workshops have corners without wifi. Without a network, clocking in was lost, and changing page showed the browser's error.

## Decision

- **Your own attendance** (clocking in, breaks and clocking out): if the API does not answer within 10 seconds, it is stored on the device
  (`lib/clock-queue.ts`, `localStorage`, one list per workshop and user) and sent in order when the network returns, from any page
  (`components/offline.tsx`). "My day" shows the status counting what is stored.
- What is sent is how long ago the button was pressed (`agoMs`), not the time: that way a badly set clock does not matter. At most 12 hours.
- Each sending carries a key (`ClockRequest`): if the response was lost and it is repeated, it does not clock in twice.
- One that arrives more than a minute late is left in the Time corrections and in the audit log. The device says that time and the server
  cannot verify it, so the manager must be able to see it.
- If the API rejects it (for example, because the manager had already added it), it says so and does not retry.
- **Without a network, a screen of our own**: `public/sw.js` shows `public/sin-conexion.html`, which says whether there is attendance stored
  and comes back by itself when the server answers. The service worker stores no other page: no customer data stays on the device.
- **Installable** (`app/manifest.ts`): it opens in its own window, without the browser's bar.

- **Less to download**: Zod is imported with `import * as z from 'zod'` and its languages one by one (`lib/zod.ts`). With `{ z }`, each
  device downloaded the messages of some fifty languages. On a 400 kbps network, the first visit shows the content after 3.3 s and finishes
  loading at 10.5 (11.7 before); later ones, in 2.2.

## Limits

- The service worker and installation need https (or localhost). Over http on the local network, attendance is stored all the same, but
  changing page still shows the browser's error.
- Without a network you can only clock in if "My day" was already open. Starting or stopping a task still needs a connection: it depends on
  the approval and the status of the work order, which may have changed.
- Other forms are not stored: they warn, stay open with what was typed, and are sent again by hand.
- If the browser's data is cleared before the network returns, the stored attendance is lost.
