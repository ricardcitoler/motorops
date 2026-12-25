# Audit and security

## Audit log

Critical operations (access and passwords set by an administrator, time corrections, issued invoices, stock adjustments, views of sensitive data…) are kept in an audit log: who did it, when, on what and, where it applies, the reason and the values before and after. Only the Administrator can see it.

![Audit list, with the reason and detail of each operation](/wiki/auditoria.png)

## Isolation between workshops

A user can belong to several workshops, but the active one always comes from their session, never from what the browser asks for. Every business table has the workshop in its key, so asking for the id of another workshop’s resource gives the same result as one that does not exist: a 404 error, never a leak of someone else’s data.

If the email you give access to already has an account in another workshop, it stays as **Awaiting confirmation**: that person receives an email and gets in once they choose a new password, which will be the same for all their workshops. The link lasts seven days and can be sent again from **Employees › Access**. Until then only their email is shown.

## Permissions by role

Each action has its own permission (see `PERMISSIONS` in `packages/shared`), and an API route without a declared permission is **denied by default**. The web app only hides what the role cannot do; the API is always the one that decides.

Besides the built-in roles, each workshop creates its own with the permissions it chooses. Nobody can grant a permission they do not have, and anyone without “View all the workshop’s work orders” only sees those assigned to them.

## Passwords, session and CSRF

The session is kept on the server (PostgreSQL), the cookie is secure and out of reach of the page’s scripts, passwords use a function that resists brute force (neither plain text nor a reversible hash) and every write is protected against CSRF. Logging in is limited to 5 attempts every 15 minutes per account from the same place, and 50 an hour across all places. The link to recover the password expires in one hour and works only once, and changing the password closes the other sessions and cancels the connection keys (MCP) and any pending recovery links. The same happens if an administrator sets it.

If the session expires while you are filling in a form, saving asks for your password right there and stores what you had typed.

## Browser and email

The screens only load programs from the server itself and cannot send data to another address or open inside another website. Email, once a real server is set up, always travels encrypted.

The link a customer uses to see their quote stops opening 90 days after it expires or is answered.

## What is not claimed

MotorOps is a portfolio project with fictitious data. It does not claim regulatory compliance (tax, data protection or working time records): the design follows reasonable good practice, but a legal audit or certification is outside this project. The full security review is in `docs/en/auditoria-seguridad.md` and `docs/en/seguridad.md`, inside the repository.
