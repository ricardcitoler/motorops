# AI assistant

The assistant answers questions about your workshop’s data and how to use the program, draws charts, and prepares new records and changes for you to confirm. Open it with **Ask the AI**, the button in the sidebar (on a phone, the stars icon at the top). It appears when your workshop has an AI connected and your role allows it.

The chat stays open while you change screen. The expand button turns it into a **full page** (also under **Assistant**, in the menu) and the shrink button takes it back to the corner, with the same conversation.

![The assistant as a full page, with a chart made from a question](/wiki/asistente.png)

## What you can ask

- **Data:** “Which work orders are still open?”, “How much have we been paid this month?”, “Find the car 1234 BCD”.
- **Which machine to offer:** “Which forklift can lift 1,200 kg to 5 metres?”. It answers with the [Catalogue](./catalogo) and with your workshop’s notes.
- **How to do something:** “How do I add a vehicle?”. It looks it up in this guide.
- **Charts:** “Make me a chart of payments by method”. With **Save to a dashboard** you take it to your [Analytics](./analitica) dashboards.

You can carry on the conversation (“now by week”). To change the subject, start a **New chat**: it answers better if they are not mixed.

## Asking it to create or change something

Say what you want in your own words: “Add Marta Pérez, phone 600 123 123”, “Set 1234 BCD to 56,000 km” or “Give them an appointment on Monday at half past nine”.

1. The assistant shows you a card with the details. If it is a change, you will see the old value crossed out and the new one next to it.
2. **Review it.** Make sure it is the right record and the right date.
3. Press **Save**, or **Discard** if something is wrong. Nothing is saved until then.

It can prepare customers, vehicles, appointments, work orders and their tasks, parts, suppliers and fleet machines, as long as your role lets you do it on their screen. It goes one at a time: for a new customer with their car, save the customer first and then ask for the car.

Whatever you leave unanswered waits in **My account**, under **Changes to confirm**, for 7 days. If someone changes that same detail in the meantime it is not saved and you will have to ask again. What you save is recorded in the audit under your name.

## Your chats

Each chat is saved by itself. **Chats** has the list: press one to carry on where you left off. In each one’s “⋯” menu you can:

- **Rename** it. At first it has your first question.
- **Share with the workshop.** Anyone who uses the assistant can read it, including your questions, but only you can continue it. Each person sees only the answers with data their role allows; if any is missing, a notice says so. **Stop sharing** makes it yours alone again.
- **Delete chat.** This cannot be undone.

Until you share it, only you see a chat: not even whoever manages the workshop can. The ones others share appear in **Shared with you**. A chart saved in a chat shows the data from the day you asked for it.

## What it does not do

- **It sees no more than you.** It uses your permissions: if you cannot open a record, the assistant will not show it to you either.
- **It saves nothing without you.** It prepares records and changes, and you decide. It does save charts to your dashboards if you ask.
- **It does not delete, change a work order’s status, move stock, invoice or take payments.** That is done on its own screen.
- **It shows no figure without a source.** Before you see it, the program checks that every number and link in the answer comes from your data or from what you wrote. If not, the AI tries again, and if it still does not add up it tells you it could not answer.
- **It can still be wrong**, for example when choosing the data or explaining it in words. Check anything important in the record or in analytics.

## Connecting an AI

It starts turned off. In **AI connections**, under Administration, whoever manages the workshop:

1. Presses **Connect** next to the AI they want: Claude, ChatGPT, Gemini, Mistral or a local model. Those the server does not have ready show as “Not available”, with what they are missing.
2. Enters the API key of the workshop’s account with that provider. **Get a key** opens the page where it is created. It is stored encrypted and never shown again. The local model does not need one.
3. Presses **View the available models**, chooses one and saves.
4. With **Test connection**, checks that it answers. The test is a tiny question, which the provider also charges for.

Only one AI is connected at a time: connecting another replaces the previous one. **Disconnect** turns the assistant off and deletes the key.

The provider charges the usage to that account. Set a spending limit there if you want a cap.

With an external provider, the questions and the data needed to answer them go out to its service, and may include names, phone numbers or plates. Each provider decides how long it keeps them, and it may vary by model: check before turning it on. With a local model, the one installed by whoever manages the server processes them.

To stop a person from using it, remove “Use the AI assistant” from their role.

## Connecting another AI application (MCP)

You can also query the workshop from applications compatible with MCP, such as Claude Code, VS Code or Cursor.

1. In **AI connections**, whoever manages the workshop presses **Allow connections**.
2. In **My account**, each person presses **New key**, gives it a name and chooses when it expires.
3. Choose the application and copy what it shows you to where it says. The key is only shown once.

The application can also prepare new records and changes for you: review and save them in **My account**, under **Changes to confirm**. It cannot save them itself.

The application sees the same as you, and the data it looks up goes out to it. If you lose a key, revoke it in **My account**. Changing your password deletes them all. Whoever manages the workshop sees everyone’s keys in **AI connections**, with their last use, and can revoke any of them.
