# Análisis de cargas

Bloque de análisis de carga de entrenamiento en parámetros de alto rendimiento,
sobre el histórico de *Carga diaria* (sRPE) del proyecto Liaoning · Rendimiento.

## Contenido

| Fichero | Qué es |
|---|---|
| `informe_cargas_2026-06-13_2026-08-01.md` | **El informe.** Análisis completo de la ventana 13-jun → 1-ago-2026, incidencias de calidad del dato y modelo de datos propuesto para epidemiología de lesiones y estudios de rendimiento |
| `analizar_cargas.py` | Script reproducible que calcula todas las métricas |
| `plantilla_referencia.csv` | Puesto, masa corporal y batería de test del 13-jul-2026 (extraído de *Jugadores* y *Mediciones*) |
| `salidas/` | Salidas generadas por el script |
| `../artefacto/` | Consola web publicada a partir de las mismas métricas |

## Uso

```bash
python analisis/analizar_cargas.py                      # usa notion_import/carga_historica.csv
python analisis/analizar_cargas.py otro.csv --salidas /tmp/x
```

Sin dependencias: sólo biblioteca estándar de Python 3.

## Métricas que calcula

sRPE-TL, carga semanal, monotonía y strain de Foster, ACWR acoplado (7 d ÷ 28 d/4)
y desacoplado por EWMA, ramp rate semanal, exposición en horas-atleta y
exposiciones atleta-sesión (denominador para tasas de lesión por 1.000 h),
disponibilidad por jugador, distribución por tipo de sesión y por zonas de
intensidad, densidad del microciclo y control de calidad del RPE
(colectivo vs individual).

## Nota sobre el conjunto de datos

El análisis se ejecuta sobre `notion_import/carga_historica.csv` (826 filas), que
es la versión **deduplicada**. La base viva de Notion tiene 832 filas: las 6
sobrantes son duplicados de Zhang Chenzhifeng entre el 29-jul y el 1-ago
(detalle en §2.1 del informe). Ambas fuentes cubren el mismo rango,
2026-06-13 → 2026-08-01.

## Partidos

| Fichero | Qué es |
|---|---|
| `analizar_partido.py` | Reconstruye el quinteto en pista a partir de un log de cambios y calcula minutos, turnos, descansos y carga |
| `partidos/*.json` | Log de cambios de cada partido, con las correcciones y supuestos anotados en el propio fichero |
| `salidas/partidos/` | Salidas generadas |
| `../artefacto_partido/` | Informe web del partido (gantt de rotaciones) |

```bash
python analisis/analizar_partido.py analisis/partidos/2026-10-23_sichuan.json \
    --salidas analisis/salidas/partidos
python analisis/analizar_partido.py <json> --cuarto-s 720   # reglamento 4x12'
python analisis/analizar_partido.py <json> --rpe 8.5
```

El script valida la reconstrucción: avisa si en algún momento no hay cinco
jugadores en pista o si un cambio es imposible. Los minutos deben sumar
`5 x duración del partido`.
