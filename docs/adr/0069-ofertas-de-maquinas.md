# ADR 0069: Ofertas de máquinas desde el catálogo

**Castellano** · [English](../en/adr/0069-ofertas-de-maquinas.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Contexto

El catálogo decía qué máquina ofrecer, pero la oferta se escribía fuera, y nadie sabía a quién había que volver a llamar.

## Decisión

- **`MachineOffer`** (código `OM-`, numerado por taller) con una o más propuestas (`MachineOfferLine`): un modelo del catálogo, la
  operación (los mismos tipos que un contrato de la flota), precio sin impuestos, plazo y mantenimiento. **No hay total**: las
  propuestas suelen ser alternativas entre las que el cliente elige.
- **Al enviarla queda cerrada.** El PDF se genera en la misma transacción, con la oferta bloqueada, y se guarda en
  `MachineOffer.pdf`: volver a mandarla o abrirla enseña lo que recibió el cliente aunque después cambie la ficha del catálogo.
  Para ofrecer otra cosa se hace una copia.
- **Sale como el pedido a un proveedor** (ADR 0061): un `MessageDelivery` `MACHINE_OFFER` sin regla, plantilla ni consentimiento,
  con el destino y el texto que escribe quien la envía. No es un comunicado: responde a alguien que ha pedido precio. «Marcar como
  enviada a mano» no manda nada.
- **Seguimiento**: cada contacto se apunta (`MachineOfferContact`, no se edita) con la fecha del siguiente. Las abiertas cuya fecha
  ha llegado salen en el inicio de quien puede ver ofertas. No avisa nadie más ni se escribe solo al cliente.
- **Caducada se calcula** (enviada y con la validez pasada). Se puede cerrar igual, porque aceptar tarde es cosa del taller, pero no
  volver a enviar.
- **Aceptarla no crea nada.** «Crear contrato» abre el alta de siempre con lo pactado; la máquina de la flota la elige la persona,
  porque la oferta es de un modelo y el contrato, de una unidad.
- **Permisos** `offers.view` y `offers.manage`. El precio es de venta: en ningún sitio sale lo que le cuesta al taller.

## Consecuencias

Un modelo que está en una oferta no se puede borrar del catálogo. El cliente no acepta desde un enlace, como en el presupuesto del
taller: la respuesta la apunta quien le atiende.
