-- English joins the languages of the notices and of each customer.
ALTER TABLE "MessageTemplate" DROP CONSTRAINT "MessageTemplate_locale_check", ADD CONSTRAINT "MessageTemplate_locale_check" CHECK ("locale" IN ('es', 'ca', 'en'));
ALTER TABLE "Customer" DROP CONSTRAINT "Customer_locale_check", ADD CONSTRAINT "Customer_locale_check" CHECK ("locale" IN ('es', 'ca', 'en'));
