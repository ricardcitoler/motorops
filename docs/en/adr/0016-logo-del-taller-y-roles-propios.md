# ADR 0016: Workshop logo and custom roles

[Castellano](../../adr/0016-logo-del-taller-y-roles-propios.md) · **English**

Status: proposed (pending review by Ricard)

## Decision

- **Permissions are checked, not roles**: `can(who, permission)` takes the session's user (API) or `me` (web), which already
  carry their `permissions`. The API resolves them on every request, so a change of role applies at once, without signing
  in again.
- **Custom roles** (`CustomRole`): a workshop's name and list of permissions. An access (`Membership`) has a built-in role
  or a custom one, never both (`CHECK`). Built-in ones stay in code and are not edited: they are copied.
- What used to depend on being a mechanic or front desk is now a permission: `workOrders.viewAll` (without it, only assigned
  work orders are visible; `workOrderScope` applies it) and `workOrders.deliver` (handing over the vehicle).
- **Nobody gives more than they have**: whoever manages access cannot create, edit or assign a role with a permission they
  lack, and only an administrator touches another. `PERMISSION_REQUIRES` adds the permissions another one is useless without.
- A workshop cannot change the name or password of someone who also has access to another workshop: the account belongs to
  the person.
- **Logo** (`OrganizationLogo`): one per workshop, in PostgreSQL and in its own table so as not to read it with every query
  for the workshop. The browser shrinks it to 600 px and turns it into a JPEG on white: it reads the same in light and dark,
  and it is the format the PDF generator checks when opening it. The API tries drawing it before saving it, so that a broken
  file does not later prevent an invoice from being issued.
- It appears in the sidebar, in the quote the customer opens and on invoices, contracts and receipts. An invoice's PDF is
  stored on issuing, so earlier ones do not change; contracts and receipts are generated on request, so they do.

## Consequences

- A new permission needs its text in `messages/*.json` (`permissions.items`); without it, the web app does not compile.
  Custom roles that already exist do not get it by themselves.
- Emails and WhatsApp do not carry the logo.
