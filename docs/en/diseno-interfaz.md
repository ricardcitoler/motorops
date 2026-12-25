# Interface guidelines

[Castellano](../diseno-interfaz.md) · **English**

MotorOps is used by people aged 30 to 60, for many hours a day and not always at ease with a computer. The original flaw was that every screen looked the same: the same greys, the same header, and statuses told apart only by a 6 px dot.

## What the sources say

- **Eyesight and ease of use decline long before retirement.** Between the ages of 25 and 60, the ability to use a website drops by 0.8% a year, and at 40 people already need larger type ([Nielsen Norman Group](https://www.nngroup.com/articles/usability-seniors-improvements/)). It also recommends letting each person enlarge the text.
- **Removing colour disorients.** When HubSpot moved its CRM to greys in 2026, its users complained that they could not tell links from text, did not know which point of a process they were at, and that the main button weighed the same as the others ([thread in its community](https://community.hubspot.com/t/bring-the-colours-back/157704)). These are individual opinions, not a study, but they describe the same thing seen here.
- **WCAG AA minimum contrast**: 4.5:1 for text and 3:1 for field borders and icons.

No specific study of workshop software with people of that age was found: what would help most next is watching two or three real people use it.

## Rules

1. **Each area has a colour and an icon**, the same in the menu and in the header of its pages (`lib/nav.ts`, `PageTitle`). The area colour is not used for anything else.
2. **Every other colour has a single job**: blue, what you press or what is under way; orange, what is waiting for someone; green, what is settled; red, a problem.
3. **Never colour alone**: each status also carries an icon and text (`DotBadge`).
4. **What can be pressed looks like it**: underlined links in tables, buttons with text (not just an icon) and 40 px high.
5. **15 px text, and 13 px at the very least**, in the interface font, and under “Display” it can be enlarged to 112% or 125%. Sizes are in rem so that everything grows together.
6. **Each screen says what it is for** in one line under the title (`pageHints` in the messages).
7. **The most common things, one click away**: the home page offers what each role can create, and takes anyone who cannot create anything to their own day.
8. **You can see how far the work has got**: the work order page shows its route (`Steps`) and which step is waiting for someone.
9. **Forms say what is required** (asterisk and notice), errors carry an icon, and “Save” and “Cancel” are always in view.
10. **A disabled button explains why**, and an empty list says what is going on (`EmptyState`) instead of leaving a gap.
11. **What is selected can be seen from afar**: the active view (`Segmented`) and the applied filter (`FilterLink`) are blue, and a filter looks like a button, not like loose text.
12. **The important part of a table is never hidden**: long columns wrap onto several lines and the status comes before the detail.
