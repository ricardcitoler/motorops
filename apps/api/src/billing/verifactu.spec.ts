import { describe, expect, it } from 'vitest';
import { altaHash, generatedAt, issueDate, qrUrl, QR_BASE_TEST } from './verifactu.js';

// Official AEAT examples (fingerprint specification v0.1.2 and QR specification v0.5.0).
describe('VeriFactu', () => {
  const first = {
    IDEmisorFactura: '89890001K',
    NumSerieFactura: '12345678/G33',
    FechaExpedicionFactura: '01-01-2024',
    TipoFactura: 'F1',
    CuotaTotal: '12.35',
    ImporteTotal: '123.45',
    Huella: '',
    FechaHoraHusoGenRegistro: '2024-01-01T19:20:30+01:00',
  };

  it('fingerprint of the first record and of the next one, chained', () => {
    const h1 = altaHash(first);
    expect(h1).toBe('3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60');
    expect(
      altaHash({ ...first, NumSerieFactura: '12345679/G34', Huella: h1, FechaHoraHusoGenRegistro: '2024-01-01T19:20:35+01:00' }),
    ).toBe('F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97');
  });

  it("date and offset in the workshop's zone, in winter and summer", () => {
    expect(issueDate(new Date('2024-01-01T18:20:30Z'), 'Europe/Madrid')).toBe('01-01-2024');
    expect(generatedAt(new Date('2024-01-01T18:20:30Z'), 'Europe/Madrid')).toBe('2024-01-01T19:20:30+01:00');
    expect(generatedAt(new Date('2024-07-01T22:30:00Z'), 'Europe/Madrid')).toBe('2024-07-02T00:30:00+02:00');
    expect(generatedAt(new Date('2024-07-01T22:30:00Z'), 'Atlantic/Canary')).toBe('2024-07-01T23:30:00+01:00');
  });

  it('QR URL with encoded parameters', () => {
    expect(qrUrl(QR_BASE_TEST, '89890001K', '12345678&G33', '01-01-2024', '241.4')).toBe(
      'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=89890001K&numserie=12345678%26G33&fecha=01-01-2024&importe=241.4',
    );
  });
});
