import { documentTotals, lineNet } from '@motorops/shared';
import type { Party } from './invoice-pdf.js';

/**
 * Electronic invoice in Facturae 3.2.2 format (schema from facturae.gob.es), unsigned.
 * ponytail: no XAdES signature; to be valid before third parties it must be signed with the workshop's certificate.
 */
export interface FacturaeInput {
  series: string;
  number: string;
  issueDate: string; // yyyy-mm-dd
  issuer: Party;
  recipient: Party;
  rectifies: { series: string; number: string; issueDate: string; reason: string } | null;
  lines: { description: string; quantity: string; unitPrice: string; discountPct: string; taxRate: string; net: string }[];
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cut = (s: string, max: number) => esc(s.trim().slice(0, max));

/** Tax ID of a natural person (DNI/NIE, K, L, M) versus a legal entity (entity letter at the start). */
const isPerson = (taxId: string) => /^[0-9KLMXYZ]/i.test(taxId);

/** The address is free text: the postcode (5 digits) is taken, and what follows it as the town. */
function address(raw: string | null) {
  const text = (raw ?? '').trim();
  const m = /(\d{5})\s*([^,\n]*)/.exec(text);
  const town = (m?.[2] || 'No consta').trim();
  return `<AddressInSpain><Address>${cut(text.replace(m?.[0] ?? '', '').replace(/[,\s]+$/, '') || text || 'No consta', 80)}</Address><PostCode>${m?.[1] ?? '00000'}</PostCode><Town>${cut(town, 50)}</Town><Province>${cut(town, 20)}</Province><CountryCode>ESP</CountryCode></AddressInSpain>`;
}

function party(p: Party) {
  const taxId = (p.taxId ?? '').toUpperCase().replace(/[\s-]/g, '');
  const name = (p.legalName || p.name).trim();
  const id = `<TaxIdentification><PersonTypeCode>${isPerson(taxId) ? 'F' : 'J'}</PersonTypeCode><ResidenceTypeCode>R</ResidenceTypeCode><TaxIdentificationNumber>${esc(taxId || 'SIN-NIF')}</TaxIdentificationNumber></TaxIdentification>`;
  if (isPerson(taxId)) {
    const [first, ...rest] = name.split(/\s+/);
    return `${id}<Individual><Name>${cut(first, 40)}</Name><FirstSurname>${cut(rest.join(' ') || '-', 40)}</FirstSurname>${address(p.address)}</Individual>`;
  }
  return `${id}<LegalEntity><CorporateName>${cut(name, 80)}</CorporateName>${address(p.address)}</LegalEntity>`;
}

const tax = (rate: string, base: string, amount: string) =>
  `<Tax><TaxTypeCode>01</TaxTypeCode><TaxRate>${rate}</TaxRate><TaxableBase><TotalAmount>${base}</TotalAmount></TaxableBase><TaxAmount><TotalAmount>${amount}</TotalAmount></TaxAmount></Tax>`;

export function renderFacturae(input: FacturaeInput): string {
  const totals = documentTotals(input.lines);
  const items = input.lines
    .map((l) => {
      const gross = lineNet(l.quantity, l.unitPrice);
      const discount = (Number(gross) - Number(l.net)).toFixed(2);
      const lineTax = documentTotals([l]).taxes[0];
      return (
        `<InvoiceLine><ItemDescription>${cut(l.description, 2500)}</ItemDescription><Quantity>${Number(l.quantity)}</Quantity>` +
        `<UnitOfMeasure>01</UnitOfMeasure><UnitPriceWithoutTax>${l.unitPrice}</UnitPriceWithoutTax><TotalCost>${gross}</TotalCost>` +
        (Number(l.discountPct)
          ? `<DiscountsAndRebates><Discount><DiscountReason>Descuento</DiscountReason><DiscountRate>${Number(l.discountPct)}</DiscountRate><DiscountAmount>${discount}</DiscountAmount></Discount></DiscountsAndRebates>`
          : '') +
        `<GrossAmount>${l.net}</GrossAmount><TaxesOutputs>${tax(lineTax.rate, lineTax.base, lineTax.tax)}</TaxesOutputs></InvoiceLine>`
      );
    })
    .join('');
  const corrective = input.rectifies
    ? `<Corrective><InvoiceNumber>${esc(input.rectifies.number)}</InvoiceNumber><InvoiceSeriesCode>${esc(input.rectifies.series)}</InvoiceSeriesCode>` +
      `<ReasonCode>10</ReasonCode><ReasonDescription>Detalle Operación</ReasonDescription>` +
      `<TaxPeriod><StartDate>${input.rectifies.issueDate}</StartDate><EndDate>${input.rectifies.issueDate}</EndDate></TaxPeriod>` +
      `<CorrectionMethod>01</CorrectionMethod><CorrectionMethodDescription>Rectificación íntegra</CorrectionMethodDescription>` +
      `<AdditionalReasonDescription>${cut(input.rectifies.reason, 2500)}</AdditionalReasonDescription></Corrective>`
    : '';
  const amount = (v: string) => `<TotalAmount>${v}</TotalAmount>`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<fe:Facturae xmlns:fe="http://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml">` +
    `<FileHeader><SchemaVersion>3.2.2</SchemaVersion><Modality>I</Modality><InvoiceIssuerType>EM</InvoiceIssuerType>` +
    `<Batch><BatchIdentifier>${cut(`${input.issuer.taxId ?? ''}${input.series}${input.number}`, 70)}</BatchIdentifier><InvoicesCount>1</InvoicesCount>` +
    `<TotalInvoicesAmount>${amount(totals.total)}</TotalInvoicesAmount><TotalOutstandingAmount>${amount(totals.total)}</TotalOutstandingAmount>` +
    `<TotalExecutableAmount>${amount(totals.total)}</TotalExecutableAmount><InvoiceCurrencyCode>EUR</InvoiceCurrencyCode></Batch></FileHeader>` +
    `<Parties><SellerParty>${party(input.issuer)}</SellerParty><BuyerParty>${party(input.recipient)}</BuyerParty></Parties>` +
    `<Invoices><Invoice><InvoiceHeader><InvoiceNumber>${esc(input.number)}</InvoiceNumber><InvoiceSeriesCode>${esc(input.series)}</InvoiceSeriesCode>` +
    `<InvoiceDocumentType>FC</InvoiceDocumentType><InvoiceClass>${input.rectifies ? 'OR' : 'OO'}</InvoiceClass>${corrective}</InvoiceHeader>` +
    `<InvoiceIssueData><IssueDate>${input.issueDate}</IssueDate><InvoiceCurrencyCode>EUR</InvoiceCurrencyCode><TaxCurrencyCode>EUR</TaxCurrencyCode><LanguageName>es</LanguageName></InvoiceIssueData>` +
    `<TaxesOutputs>${totals.taxes.map((t) => tax(t.rate, t.base, t.tax)).join('')}</TaxesOutputs>` +
    `<InvoiceTotals><TotalGrossAmount>${totals.subtotal}</TotalGrossAmount><TotalGrossAmountBeforeTaxes>${totals.subtotal}</TotalGrossAmountBeforeTaxes>` +
    `<TotalTaxOutputs>${totals.taxTotal}</TotalTaxOutputs><TotalTaxesWithheld>0.00</TotalTaxesWithheld><InvoiceTotal>${totals.total}</InvoiceTotal>` +
    `<TotalOutstandingAmount>${totals.total}</TotalOutstandingAmount><TotalExecutableAmount>${totals.total}</TotalExecutableAmount></InvoiceTotals>` +
    `<Items>${items}</Items></Invoice></Invoices></fe:Facturae>\n`
  );
}
