# ADR 0036: Códigos de barras con la cámara

**Castellano** · [English](../en/adr/0036-codigos-de-barras-con-la-camara.md)

Estado: aceptada (propuesta 8 de la revisión, aprobada por Ricard el 24/12/2026).

## Contexto

Recibir pedidos y sacar recambios obligaba a teclear. El navegador tiene `BarcodeDetector`, pero no en Safari (iPhone) ni en
Firefox ni en Windows.

## Decisión

- **Un solo lector para todos los navegadores**, `zxing-wasm`, servido por la propia web (cerca de 1 MB, solo al abrir la cámara). Las
  imágenes no salen del dispositivo.
- **`ScanButton`** es la única pieza que toca la cámara. `EntityPicker` lo enseña en los recambios (`scan`) y `CreateForm`, en el
  campo que lleve `scan`.
- **Al recibir se cuenta:** cada lectura suma una unidad. Un código vale tras dos lecturas seguidas y no vuelve a contar hasta
  que desaparece 1,2 segundos.
- **`barcodeVariants`** iguala un UPC-A de 12 cifras con su EAN-13.
- **Sin cámara, una foto.** El navegador solo da la cámara en `https` o en `localhost`.
- **`EXTRA_WEB_ORIGINS`** añade direcciones exactas a la protección CSRF, para entrar desde el móvil por una dirección `https` y
  seguir usando `localhost` en el ordenador. Los enlaces de los emails siguen saliendo con `WEB_ORIGIN`.

## Consecuencias

Solo se reconoce un recambio con su código guardado. Leer muchas unidades iguales es lento: se escribe la cantidad a mano.
