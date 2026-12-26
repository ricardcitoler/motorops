# Settings and your account

## Workshop settings

In **Settings**, under Administration, the administrator can change these without anyone’s help:

- **Logo:** press **Upload logo** and choose an image (PNG, JPG or WebP). It appears in the menu, in the quote the customer opens and in new invoices, contracts and receipts. Invoices already issued do not change.
- **Workshop details:** name, legal name, tax ID, address, email and time zone. They appear on new quotes and invoices. Invoices already issued keep the details they had. Without a tax ID no invoice can be issued.
- **Rates and terms:** hourly labour rate, default VAT, days to pay an invoice and days a quote is valid. They apply to what is prepared from then on; what was already done does not change.
- **Backups:** when the last checked backup was made and how big it is. If two days go by without a good one you will see a notice on the home screen: tell whoever runs the server.

Every change is recorded in the Audit, with the value before and after.

![Workshop settings: details, rates, online booking and backups](/wiki/ajustes.png)

## Deciding who can do what

In **Employees › Roles** are the built-in roles (Administrator, Reception, Workshop manager, Mechanic, Administration and Sales) and the ones you create.

**Sales** handles customers, their vehicles and machines, the calendar, fleet contracts, the catalogue and machine offers, and can look at work orders, stock, quotes and invoices. It does not see what parts, machines or hours cost, nor enter employees, attendance, purchasing or analytics; the assistant, the search and the exports do not reveal it either. If in your workshop they also prepare quotes or invoices, copy the role and add that. What it can do when selling is in [Catalogue](./catalogo).

To give someone a built-in role, go to **Employees › Access**, press **New access** (or edit the person, if they already have it) and choose it under **Role**. To create your own:

1. Press **New role**, or open a role’s menu and choose **Copy** to start from its permissions.
2. Give it a name and tick what it can see and do. If a permission needs another, that one is ticked too.
3. In **Access**, edit the person and choose the role.

The change applies at once, without them having to log in again. You can only grant permissions you also have, and a role cannot be deleted while someone uses it.

## Changing your password

Press your name, at the bottom of the menu, to open **My account** and choose **Change the password**. It asks for the current one and a new one of at least 12 characters. Changing it closes your session on your other devices and your connection keys (MCP) stop working, so you will have to create them again. You will receive an email confirming it: if you get one without having changed it yourself, set another at once and tell your administrator.

## Logging in with a code as well (second factor)

It is optional. If you turn it on, logging in will take your password and a code that changes every 30 seconds on your phone, so nobody gets in with the password alone.

1. Install a code app on your phone, such as Google Authenticator, Microsoft Authenticator or the iPhone’s Passwords app.
2. In **My account › Second factor**, press **Turn on** and enter your password.
3. Scan the code with the app and enter the six digits it shows.
4. **Keep the ten recovery codes** on paper or somewhere other than that phone. They are only shown that once.

Turning it on closes your session on your other devices. To remove it, press **Turn off**: it asks for the password and a code.

**If you lose your phone**, log in with a recovery code; each works once. If you do not have those either, an administrator can remove it in **Employees › Access**, from the menu in your row. If you use the account in several workshops, only whoever manages the server can.

After five wrong codes you have to wait 15 minutes, although the recovery ones still work. If a correct one does not work, check that the phone’s time is set automatically.

If you do not see this section, the server does not have it set up: ask whoever manages it.

## If you have forgotten it

1. On the login screen, press **I forgot my password** and enter your email.
2. You will receive a link. It expires in one hour and only works once.
3. Open it and enter the new password.

For security, the screen says the same whether or not that email has an account. If nothing arrives, an administrator can set you a new password from **Employees › Access**.

## Changing the language

The menu with your name, at the bottom, has the language: Spanish, Catalan or English. It is stored in that browser and only changes the screens for you. The PDFs, the documents the customer signs and what the workshop has typed stay in their own language.

## Help on each screen

The **?** button, at the top next to the workshop’s name, opens in another tab what this guide says about the screen you are viewing, so you do not lose what you have half done. If you no longer need it, hide it in **Display › Help button**, at the bottom of the menu. It is stored in that browser and you can bring it back whenever you like.

## On your phone

The menu opens with the button at the top right and closes by itself when you enter a page.
