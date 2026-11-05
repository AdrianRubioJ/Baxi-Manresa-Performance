#!/usr/bin/env python3
"""
Construye la hoja de captura de carga a partir del calendario del equipo.

Une los CSV de sesiones extraidos del Google Calendar "Liaoning", clasifica
cada entrada (pista / gimnasio / partido / individual / no computa) y emite
una hoja lista para que el staff rellene SOLO la intensidad y las ausencias.
Las fechas y duraciones ya vienen del calendario, que es el dato duro.

USO:
    python construir_hoja_carga.py [--salida DIR]
"""

import argparse
import csv
import re
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

CAL = Path(__file__).parent / "calendario"
INICIO = date(2026, 8, 2)      # dia siguiente al ultimo registro de Carga diaria
FIN = date(2026, 11, 3)        # partido hasta el que hay que completar

# Entradas que no son carga de entrenamiento y no deben generar fila
# Limites de palabra obligatorios: sin \b, "tren" casa dentro de
# "enTRENamiento" y se descartan sesiones reales.
NO_COMPUTA = re.compile(
    r"\bvuelo\b|\bflig?th\b|\bviaje\b|\btren\b|\bvideo\b|"
    r"ir a partido|test cba\?", re.I)

# "J1 @ Shandong" es partido de liga: el ancla ^J<n> es la que los pilla.
PARTIDO = re.compile(r"\bgame\b|^j\d+\b|partido|summer league", re.I)
GIMNASIO = re.compile(r"gym|lift|gimnasio|workout|vitaminas", re.I)
INDIVIDUAL = re.compile(
    r"jiwei|cooper|kyler|chriss|fu hao|americanos|others|algunos|"
    r"xing, c, bruce|individual|g2", re.I)
PISTA = re.compile(
    r"practice|pratice|pista|tiro|shoot|skills|tec-tac|tec|walkthrough|"
    r"recovery|entrenamiento|moves|x0", re.I)


def clasificar(titulo):
    """Devuelve (tipo, es_plantilla_completa)."""
    if NO_COMPUTA.search(titulo):
        return None, None
    completa = not INDIVIDUAL.search(titulo)
    if PARTIDO.search(titulo):
        return "Partido", completa
    # gym + pista en el mismo titulo -> cuenta como la parte dominante
    tiene_gym = bool(GIMNASIO.search(titulo))
    tiene_pista = bool(PISTA.search(titulo))
    if tiene_gym and not tiene_pista:
        return "Gimnasio", completa
    if tiene_gym and tiene_pista:
        return "Mixta", completa
    if tiene_pista:
        return "Pista", completa
    if not completa:
        return "Individual", False
    return "Pista", completa          # por defecto, trabajo de campo


def cargar():
    filas = []
    for f in sorted(CAL.glob("sesiones_*.csv")):
        with open(f, encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                d = date.fromisoformat(r["fecha"])
                if not (INICIO <= d <= FIN):
                    continue
                tipo, completa = clasificar(r["titulo"])
                filas.append({
                    "fecha": d, "inicio": r["inicio"], "fin": r["fin"],
                    "min": int(r["min"]), "titulo": r["titulo"],
                    "tipo": tipo, "plantilla_completa": completa,
                })
    filas.sort(key=lambda x: (x["fecha"], x["inicio"]))
    return filas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", default=str(Path(__file__).parent / "salidas"))
    a = ap.parse_args()
    filas = cargar()
    computan = [f for f in filas if f["tipo"]]

    dias_con_sesion = {f["fecha"] for f in computan}
    total_dias = (FIN - INICIO).days + 1
    sin_registro = [INICIO + timedelta(d) for d in range(total_dias)
                    if (INICIO + timedelta(d)) not in dias_con_sesion]

    out = Path(a.salida); out.mkdir(parents=True, exist_ok=True)
    hoja = out / "hoja_carga_2026-08-02_2026-11-03.csv"
    with open(hoja, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["fecha", "hora", "duracion_min", "sesion_calendario", "tipo",
                    "plantilla_completa", "INTENSIDAD", "AUSENTES", "NOTAS"])
        n = 0
        for f in computan:
            n += 1
            w.writerow([f["fecha"].isoformat(), f["inicio"], f["min"], f["titulo"],
                        f["tipo"], "si" if f["plantilla_completa"] else "NO",
                        "", "", ""])

    print(f"Ventana: {INICIO} -> {FIN}  ({total_dias} dias)")
    print(f"Entradas de calendario: {len(filas)}")
    print(f"  computan como carga:  {len(computan)}")
    print(f"  descartadas (viaje/video/dudosas): {len(filas) - len(computan)}")
    print(f"Dias con sesion: {len(dias_con_sesion)} | sin ninguna entrada: {len(sin_registro)}")
    print()
    print("Reparto por tipo:")
    for k, v in Counter(f["tipo"] for f in computan).most_common():
        mins = sum(f["min"] for f in computan if f["tipo"] == k)
        print(f"  {k:12s} {v:3d} sesiones | {mins/60:6.1f} h de calendario")
    parciales = [f for f in computan if not f["plantilla_completa"]]
    print(f"\nSesiones de plantilla parcial (no todos): {len(parciales)}")
    print("\nDias sin ninguna entrada en el calendario:")
    bloques, ini, prev = [], None, None
    for d in sin_registro:
        if ini is None:
            ini = prev = d
        elif (d - prev).days == 1:
            prev = d
        else:
            bloques.append((ini, prev)); ini = prev = d
    if ini:
        bloques.append((ini, prev))
    for a_, b_ in bloques:
        n = (b_ - a_).days + 1
        print(f"  {a_} -> {b_}  ({n} dia{'s' if n > 1 else ''})")
    print(f"\nHoja de captura: {hoja}")


if __name__ == "__main__":
    main()
