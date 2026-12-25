# Criterios de la interfaz

**Castellano** · [English](en/diseno-interfaz.md)

MotorOps lo usa gente de 30 a 60 años, muchas horas al día y no siempre cómoda con el ordenador. El defecto de partida era que todas las pantallas se parecían: mismos grises, misma cabecera y estados que solo se distinguían por un punto de 6 px.

## Qué dicen las fuentes

- **La vista y la soltura bajan mucho antes de la jubilación.** Entre los 25 y los 60 años la capacidad de usar una web cae un 0,8 % al año, y a los 40 ya hace falta letra más grande ([Nielsen Norman Group](https://www.nngroup.com/articles/usability-seniors-improvements/)). También recomienda dejar que cada uno agrande el texto.
- **Quitar el color desorienta.** Cuando HubSpot pasó su CRM a grises en 2026, sus usuarios se quejaron de no distinguir los enlaces del texto, de no saber en qué punto de un proceso estaban y de que el botón principal pesaba igual que los demás ([hilo de su comunidad](https://community.hubspot.com/t/bring-the-colours-back/157704)). Son opiniones sueltas, no un estudio, pero describen lo mismo que se veía aquí.
- **Contraste mínimo WCAG AA**: 4,5:1 en texto y 3:1 en bordes de campos e iconos.

No se ha encontrado un estudio específico de programas de taller con personas de esa edad: lo siguiente que más aportaría es ver a dos o tres personas reales usándolo.

## Reglas

1. **Cada zona tiene color e icono**, los mismos en el menú y en la cabecera de sus páginas (`lib/nav.ts`, `PageTitle`). El color de zona no se usa para nada más.
2. **Los demás colores tienen un solo oficio**: azul, lo que se pulsa o está en marcha; naranja, lo que espera a alguien; verde, lo resuelto; rojo, un problema.
3. **Nunca solo el color**: cada estado lleva también icono y texto (`DotBadge`).
4. **Lo que se pulsa lo parece**: enlaces subrayados en las tablas, botones con texto (no solo un icono) y 40 px de alto.
5. **Texto de 15 px y 13 px como mínimo** en la letra de interfaz, y en «Pantalla» se puede agrandar al 112 % o al 125 %. Las medidas van en rem para que todo crezca a la vez.
6. **Cada pantalla dice para qué sirve** en una línea bajo el título (`pageHints` en los mensajes).
7. **Lo más habitual, a un clic**: el inicio ofrece las altas que puede hacer cada rol, y a quien no puede crear nada lo lleva a su jornada.
8. **Se ve en qué punto va el trabajo**: la ficha de la OT enseña su recorrido (`Steps`) y qué paso espera a alguien.
9. **Los formularios dicen qué es obligatorio** (asterisco y aviso), el error lleva icono y «Guardar» y «Cancelar» están siempre a la vista.
10. **Un botón apagado explica por qué** y una lista vacía dice qué pasa (`EmptyState`), en lugar de dejar un hueco.
11. **Lo elegido se ve de lejos**: la vista activa (`Segmented`) y el filtro puesto (`FilterLink`) van en azul, y un filtro parece un botón, no un texto suelto.
12. **Lo importante de una tabla no queda tapado**: las columnas largas pasan a varias líneas y el estado va antes que el detalle.
