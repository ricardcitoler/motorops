# Tiempos y fichajes

MotorOps separa dos cosas que suelen confundirse:

- **Presencia** (`Attendance`): cuándo entra, sale y descansa cada trabajador. Es el fichaje.
- **Tiempo imputado** (`WorkSession`): el tiempo que de verdad se dedica a una OT, con tarea opcional.

Cada trabajador ficha y trabaja como su propia ficha de empleado. Solo puede tener una sesión de trabajo activa a la vez, sin solapes con otro periodo, y eso lo garantiza la propia base de datos, no solo el código.

![Pantalla de mi jornada en tablet: fichar entrada, descanso y empezar una tarea](/wiki/mi-jornada-tablet.png)

## Reglas

- Para abrir una sesión en una OT hace falta haber fichado, no estar en descanso, estar asignado a esa OT y que la tarea se pueda trabajar (aprobada o, si no exige aprobación, en el estado que corresponda).
- Pausar una tarea cierra la sesión; reanudar abre otra. Terminar la tarea cierra la sesión y la marca como hecha.
- Si se intenta fichar la salida o empezar un descanso con una sesión activa, la aplicación avisa y, si se confirma, cierra esa sesión en el mismo instante.
- Poner una OT en espera, o pedirle una nueva aprobación, cierra las sesiones abiertas de esa OT con el motivo correspondiente.
- Cada corrección de un fichaje o una sesión queda en la auditoría, con quién la hizo y por qué.

## Fichar sin conexión

Si se va la red con **Mi jornada** abierta, puedes fichar igual: la entrada, el descanso o la salida se guardan en ese aparato con su hora y se envían solos al volver la conexión. La pantalla te lo dice mientras tanto. No borres los datos del navegador hasta entonces.

Tienen que llegar en 12 horas; si no, los añade tu responsable. Los que llegan tarde salen en **Correcciones de este día**, en Tiempos, con cuánto tardaron. Iniciar o terminar una tarea sí necesita conexión.

## Si alguien se olvidó de fichar

Quien sigue fichado una hora después de acabar su turno (o diez horas después de entrar, si no tiene turno) recibe un aviso en la campana. Si dos horas más tarde sigue igual, lo recibe también quien puede corregir los tiempos. La aplicación no ficha la salida por nadie. Los dos avisos se apagan por separado en **Comunicaciones**, en **Al equipo**.

En **Tiempos**, el administrador o el jefe de taller elige al trabajador y el día:

- **Añadir fichaje** crea la entrada, la salida y, si la hubo, la pausa.
- **Añadir tiempo** apunta el tiempo trabajado en una orden. También está en la propia orden, junto a las tareas.

Los dos piden un motivo, que queda en el registro de correcciones. No se pueden solapar con otro periodo de la misma persona ni acabar en el futuro.

**Exportar el mes** descarga los fichajes de todo el equipo en ese mes, con las horas de cada día ya calculadas.

## Planificación

La vista de planificación (día y semana, por columnas de trabajador) muestra fichajes y sesiones sin tener una pantalla propia de datos: lee los mismos endpoints de tiempos y se refresca sola cada minuto cuando se mira el periodo actual. En la vista de día, las horas con muchos trabajos cortos ocupan más alto para que todos se lean, y lo que quedó sin cerrar en un día pasado sale en naranja. Esas horas no suman en el total hasta que se cierra, ni en la vista de día ni en la de semana.

## Quién ve qué

Cada trabajador ve siempre lo suyo. Ver los tiempos de todo el taller (`time.viewAll`) y corregirlos (`time.correct`) son permisos de Administrador, Jefe de taller y Administración (corregir, solo Admin y Jefe).

## Vacaciones, ausencias y festivos

Cada uno pide sus días libres desde **Mi jornada** y ve allí si se los han aprobado. En **Vacaciones**, quien organiza los
turnos contesta las peticiones (la pantalla dice con quién coinciden), apunta ausencias directamente y marca los días en que
el taller cierra. El botón de festivos nacionales añade los comunes a toda España: faltan los de tu comunidad y tu municipio.

La agenda y la planificación avisan de los cierres y de quién no está. La recepción ve quién falta, pero no el motivo. La
aplicación suma los días laborables gastados; cuántos le tocan a cada uno depende de su contrato.
