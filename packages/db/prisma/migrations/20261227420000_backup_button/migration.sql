-- Where the program is on the server's computer, and whether the web button that opens its folder dialog is connected there (docs/adr/0023).
ALTER TABLE "BackupStatus" ADD COLUMN "program" TEXT, ADD COLUMN "button" BOOLEAN NOT NULL DEFAULT false;
