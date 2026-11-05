# Esqueleto de sesiones desde el calendario del equipo

Fechas, horarios y duraciones extraídos del Google Calendar **«Liaoning»**
(separado del personal «GodsPlan») para la ventana que falta en el registro
de carga: **2-ago-2026 → 3-nov-2026**.

| Fichero | Contenido |
|---|---|
| `sesiones_2026-08.csv` … `sesiones_2026-11.csv` | Una fila por entrada de calendario: fecha, hora, duración y título literal |
| `../construir_hoja_carga.py` | Une los CSV, clasifica cada entrada y genera la hoja de captura |
| `../salidas/hoja_carga_2026-08-02_2026-11-03.csv` | **La hoja a rellenar**: 136 sesiones con todo menos la intensidad |

## Qué aporta y qué no

El calendario da el **denominador** (cuándo y cuánto) con precisión. No da la
**intensidad**, que según la nota del proyecto (17-ago) es carga externa
estimada por el staff a partir de los ejercicios que presentan los
entrenadores. Esa columna sólo puede rellenarla el staff.

## Clasificación

Por palabras clave del título. Dos trampas que costaron un fallo cada una:

- `tren` sin límites de palabra casa dentro de «en**tren**amiento» y
  descartaba sesiones reales. Por eso todos los patrones de descarte usan `\b`.
- Los partidos de liga se titulan `J1 @ Shandong`, sin la palabra «partido»,
  así que necesitan el ancla `^J<n>` o se cuelan como sesión de pista.

`plantilla_completa = NO` marca las sesiones de grupo reducido (nombres
propios en el título: Jiwei, Cooper, Kyler, Chriss, «algunos», «americanos»).

## Limitación

El calendario registra lo **planificado**, no lo realizado. Los días sin
entrada pueden ser descanso real o sesión no anotada; los tramos entre
partidos de liga (26-27 oct, 29 oct, 31 oct, 2 nov) son sospechosos de lo
segundo, porque hubo viaje y casi con seguridad shootaround.
