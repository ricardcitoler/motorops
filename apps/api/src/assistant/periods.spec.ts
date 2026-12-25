import { periods } from './assistant.controller.js';

it('computes the usual periods, also across years and on a Sunday', () => {
  expect(periods('2026-01-04')).toBe(
    'Hoy es domingo 2026-01-04. Próximos días: lunes 2026-01-05, martes 2026-01-06, miércoles 2026-01-07, jueves 2026-01-08, viernes 2026-01-09, sábado 2026-01-10, domingo 2026-01-11. Este mes: 2026-01-01 a 2026-01-04. El mes anterior: 2025-12-01 a 2025-12-31. Esta semana: 2025-12-29 a 2026-01-04. La semana anterior: 2025-12-22 a 2025-12-28. Este año: 2026-01-01 a 2026-01-04.',
  );
});
