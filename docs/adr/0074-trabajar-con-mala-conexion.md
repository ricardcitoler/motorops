# ADR 0074: Trabajar con mala conexión

**Castellano** · [English](../en/adr/0074-trabajar-con-mala-conexion.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

En un taller hay rincones sin wifi. Sin red, un fichaje se perdía, y al cambiar de página salía el error del navegador.

## Decisión

- **Fichajes propios** (entrada, descanso y salida): si la API no contesta en 10 segundos, se guardan en el aparato
  (`lib/clock-queue.ts`, `localStorage`, una lista por taller y usuario) y se envían en orden al volver la red, desde cualquier
  página (`components/offline.tsx`). «Mi jornada» enseña el estado contando lo guardado.
- Se manda cuánto hace que se pulsó el botón (`agoMs`), no la hora: así no cuenta un reloj mal puesto. Como mucho 12 horas.
- Cada envío lleva una clave (`ClockRequest`): si la respuesta se perdió y se repite, no ficha dos veces.
- El que llega con más de un minuto de retraso queda en las correcciones de Tiempos y en la auditoría. Esa hora la dice el
  aparato y el servidor no puede comprobarla, así que el responsable tiene que poder verla.
- Si la API lo rechaza (por ejemplo, porque el responsable ya lo había añadido), se dice y no se reintenta.
- **Sin red, una pantalla propia**: `public/sw.js` enseña `public/sin-conexion.html`, que dice si hay fichajes guardados y vuelve
  sola cuando el servidor contesta. El service worker no guarda ninguna otra página: en el aparato no quedan datos de clientes.
- **Instalable** (`app/manifest.ts`): se abre en su propia ventana, sin barra del navegador.

- **Menos que bajar**: Zod se importa con `import * as z from 'zod'` y sus idiomas uno a uno (`lib/zod.ts`). Con `{ z }`, cada
  aparato bajaba los mensajes de unos cincuenta idiomas. Con una red de 400 kbps, la primera visita enseña el contenido a los
  3,3 s y termina de cargar a los 10,5 (antes, 11,7); las siguientes, en 2,2.

## Límites

- El service worker y la instalación necesitan https (o localhost). Por http en la red local, el fichaje se guarda igual, pero al
  cambiar de página sigue saliendo el error del navegador.
- Sin red solo se ficha si «Mi jornada» ya estaba abierta. Iniciar o parar una tarea sigue necesitando conexión: depende de la
  aprobación y del estado de la orden, que pueden haber cambiado.
- Los demás formularios no se guardan: avisan, siguen abiertos con lo escrito y se envían otra vez a mano.
- Si se borran los datos del navegador antes de que vuelva la red, el fichaje guardado se pierde.
