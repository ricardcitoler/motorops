# ADR 0036: Barcodes with the camera

[Castellano](../../adr/0036-codigos-de-barras-con-la-camara.md) · **English**

Status: accepted (proposal 8 of the review, approved by Ricard on 24/12/2026).

## Context

Receiving orders and taking out parts meant typing. The browser has `BarcodeDetector`, but not in Safari (iPhone), in Firefox or on
Windows.

## Decision

- **A single reader for every browser**, `zxing-wasm`, served by the web app itself (about 1 MB, only on opening the camera). The
  images never leave the device.
- **`ScanButton`** is the only piece that touches the camera. `EntityPicker` shows it for parts (`scan`) and `CreateForm`, in the
  field that has `scan`.
- **Receiving means counting:** each reading adds one unit. A code is valid after two readings in a row and does not count again
  until it has been out of view for 1.2 seconds.
- **`barcodeVariants`** matches a 12-digit UPC-A with its EAN-13.
- **Without a camera, a photo.** The browser only gives access to the camera on `https` or `localhost`.
- **`EXTRA_WEB_ORIGINS`** adds exact addresses to the CSRF protection, to get in from the phone through an `https` address while still
  using `localhost` on the computer. Links in emails still go out with `WEB_ORIGIN`.

## Consequences

A part is only recognized if its code has been saved. Reading many identical units is slow: the quantity is typed by hand.
