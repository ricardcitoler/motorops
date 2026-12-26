# Deployment, database and backups

MotorOps keeps all its data in **a single PostgreSQL database per deployment**. There is no “local” database living alongside a “cloud” one: the workshop always works against one database server. This page explains the two ways of running that server, how to protect it with backups and what to do if it goes down.

## Two ways to deploy it

Both use the same container image (`pnpm app:up`, with `infra/docker-compose.app.yml` and the root `Dockerfile`); the only difference is where that machine lives.

### 1. Your own server (on-premises)

A PC or NAS in the workshop, switched on and on the local network, runs `pnpm app:up`.

- **For:** the data never leaves the workshop; it works without an internet connection (except for email notices, if you use an external SMTP server); no server rental.
- **Against:** if that machine breaks down, loses power or its disk fails, the workshop is without its ERP until it is fixed; backups must also be kept somewhere else (an external disk, another PC, an email, cloud storage).

### 2. A cloud you control

A server you rent (a virtual machine from a cloud provider) runs the same thing.

- **For:** it does not depend on a physical machine in the workshop staying on; some providers include automatic disk backups; it can be reached from outside the workshop.
- **Against:** a monthly cost; the data lives outside the workshop (you need a provider you trust); it is still a single server, so if it goes down the workshop is also without its ERP until it is back.

**Neither protects you by itself from the server going down.** What really protects the data is the backups, and what reduces downtime, if you want to go further, is a replica (explained below). Choosing one or the other decides where the machine lives, not how the data is protected.

## Automatic backups

`pnpm app:up` also starts the backup service. There is nothing to schedule:

- It makes **one backup a day** of the whole database, photos and files included, from 3 a.m. If the computer is off at that time, it makes it when switched on. The first one is made right after installing.
- It **checks every backup** by restoring it into a separate database and counting the rows of each table. Only if everything matches does it count as good.
- It keeps the **last 30 good ones** in the folder you choose.
- **Settings** shows when the last one was made, and if two days go by without a good one, the administrator sees a notice on the home screen.

The installation with `infra/docker-compose.demo.yml` is for trying things out and makes no backups.

### Choose where they are kept

Until you choose a place, the home screen and **Settings** warn that there is none. Backups are still made, but on the same disk as the data: one breakdown would take both. Choose an external disk or a folder that is copied to the cloud by itself:

![Notice in Settings when no place has been chosen for the backups](/wiki/backup-sin-carpeta-ajustes.png)

The first time, on the computer where MotorOps runs:

1. Open the program’s folder in File Explorer. **Settings › Backups** says which one it is and lets you copy the path.
2. Double-click the file **Elegir carpeta de copias** (“Choose backup folder”).
3. Choose the folder in the window that opens.

From then on, on that same computer, **Settings** has a button, **Change folder**, that opens that window. It does not appear on a phone or another computer: the folder belongs to the computer where the program runs, and a web page cannot see its disks. To have only the button, without choosing yet, run `pnpm backup:folder --connect`.

Existing backups are copied to the new folder and one is made to check that it works. If it fails, the previous folder is kept. In a few seconds, **Settings** shows the chosen one. A network folder does not work; on Linux or Mac, choose it with `pnpm backup:folder /path/to/the/folder`.

The backups contain all your customers’ data and are not encrypted: keep them where not just anyone can open them. Also keep the `.env` file somewhere separate, as it is not in the backup.

### Make one now or recover one

- `pnpm backup:now` makes a backup at that moment, for example before updating.
- `pnpm backup:restore` lists the ones there are. `pnpm backup:restore latest`, or with the name of one, recovers it into **a new database**: the one in use is not touched. When it finishes it says what to change in `.env` to work with it, and going back means undoing that change.

Recovering a backup loses whatever was done after it, one day at most.

## Offering the second factor

You need a key in the `.env` file, a long random text, and to run `pnpm app:up` again:

```
TOTP_SECRET_KEY=
```

Do not change it or lose it: anyone with the second factor turned on could only get in with a recovery code.

If someone is locked out and no administrator can remove it (they are the only one, or use the account in several workshops), do it in the database, after checking that they are who they say they are:

```
docker exec motorops-postgres-1 psql -U motorops -d motorops -c "DELETE FROM \"TwoFactor\" WHERE \"userId\" = (SELECT id FROM \"User\" WHERE email = 'person@workshop.example')"
```

## Sending real email

To begin with no email goes out: they stay in a test inbox on the computer itself, `http://localhost:8025`. For them to reach your customers, put the details your email provider gives you in the `.env` file and run `pnpm app:up` again:

```
APP_SMTP_HOST=smtp.yourprovider.example
APP_SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=Your workshop <notices@yourworkshop.example>
```

The connection is always encrypted: if the server does not support it, the email is not sent. **Before changing this, review the customers you have added**, because from that moment the notices really reach them.

## If the server goes down

With a single server, nobody can use the ERP while it is down: there is no local copy to switch to and “merge” later. This is on purpose, not a limitation waiting to be solved, because **merging two databases that have evolved separately is, in this ERP, more dangerous than being stopped for a while**:

- **VeriFactu invoices form a chain**, each linked to the previous one by a fingerprint. If the local copy and the cloud one issue different invoices while apart, you end up with two chains that cannot be interleaved without breaking the serial numbers or the chain of fingerprints itself.
- **A customer’s or supplier’s tax ID, an employee’s code and a number plate are unique per workshop.** If the same tax ID is added to both copies with different details, there is no automatic way to decide which is right.
- **Stock is worked out by adding up movements.** If the same part is reserved or used in both copies, merging would duplicate movements or leave the wrong balance, and the stock balance is exactly what must never be touched by hand.

So the recommendation, and what this project does by default, is:

1. **A single server with automatic backups** (as above), which covers the normal case: a disk failure, an accidental deletion, a breakdown.
2. **To reduce downtime if the server fails**, the way is a **standby replica**, not an independent copy: a second PostgreSQL that receives the first one’s changes in real time (PostgreSQL streaming replication) and can be promoted to main server in minutes. While it is only a replica it accepts no writes of its own, so it never diverges from the original: when it is promoted there is still one chain of data, not two to merge later.
3. **While neither server nor replica is available**, the safest thing is to write the work down on paper or in a separate sheet and enter it in the ERP as soon as it is back, rather than working against a loose copy of the database.

Setting up that standby replica in the future is an infrastructure change (configuring PostgreSQL as a replica) that does not touch the application’s code.

## Using MotorOps from your phone

The application only listens on the computer itself, and a phone’s browser only allows the camera at an `https` address. With [Tailscale](https://tailscale.com/docs/features/tailscale-serve), a private network between your devices, you get both without opening anything to the internet:

1. Install Tailscale on the computer and the phone, with the same account.
2. On the computer, run `tailscale serve --bg 3000`. It shows an address like `https://my-pc.my-network.ts.net`.
3. Add that address to `.env`: `EXTRA_WEB_ORIGINS=https://my-pc.my-network.ts.net`. Without this, the web app opens but does not let you in.
4. Run `pnpm app:up` and open the address on the phone.

The computer has to be on. Do not use `tailscale funnel`, which publishes the address on the internet. To turn it off, `tailscale serve off`.

From that address, all phones count as one device for the login attempt limit.
