# Vehículos de sustitución

Una flota propia de cortesía que se presta al cliente mientras el suyo está en el taller.

![Vehículos de sustitución, con quién lleva cada uno y cuándo vuelve](/wiki/sustitucion.png)

## Préstamos

Cada vehículo de sustitución tiene un estado (disponible, en mantenimiento o retirado) y, si está prestado ahora mismo, eso se calcula a partir de si tiene un préstamo abierto, no es un estado aparte. Un préstamo guarda la salida y la vuelta con kilómetros y nivel de combustible, y opcionalmente de qué OT se toma el coche.

No se puede prestar el mismo coche dos veces a la vez: la base de datos lo impide directamente, no solo la pantalla. Al recogerlo, se cierra el préstamo y los kilómetros del coche se actualizan en el mismo paso.

## Quién puede hacer qué

Ver la flota de sustitución y sus préstamos es para la mayoría de roles; gestionar los vehículos (alta, mantenimiento, retirada) es cosa de quien gestiona la flota, y prestar o recoger un coche en el mostrador, de recepción.
