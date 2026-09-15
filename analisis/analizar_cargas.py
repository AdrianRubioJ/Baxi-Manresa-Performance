#!/usr/bin/env python3
"""
Analisis de cargas de entrenamiento en parametros de alto rendimiento.

Lee el historico de carga diaria (sRPE) y calcula el bloque de metricas
estandar en monitorizacion de carga: sRPE-TL, carga semanal, monotonia y
strain de Foster, ACWR acoplado y desacoplado (EWMA), ramp rate semanal,
distribucion por tipo de sesion, zonas de intensidad, densidad del
microciclo, exposicion en horas-atleta (denominador para epidemiologia
de lesiones) y disponibilidad por jugador.

USO:
    python analizar_cargas.py [ruta_csv] [--salidas DIR]

Entradas esperadas (columnas): fecha, sesion, jugador, rpe, duracion, tipo
"""

import argparse
import csv
import json
import math
import statistics as st
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

# --- Parametros del modelo -------------------------------------------------
# Ventanas ACWR: 7 dias agudo / 28 dias cronico (Gabbett; Williams para EWMA).
AGUDO_D = 7
CRONICO_D = 28
LAMBDA_AGUDO = 2 / (AGUDO_D + 1)
LAMBDA_CRONICO = 2 / (CRONICO_D + 1)

# Zonas de intensidad sobre RPE CR-10.
ZONAS = (("Baja (RPE<=3)", 0.0, 3.0), ("Moderada (3<RPE<7)", 3.0, 7.0),
         ("Alta (RPE>=7)", 7.0, 11.0))

# Umbrales de referencia usados para semaforizar, no para diagnosticar.
ACWR_OPTIMO = (0.80, 1.30)
MONOTONIA_ALERTA = 2.0
RAMP_ALERTA = 15.0  # % de incremento semanal


def leer(ruta):
    filas = []
    with open(ruta, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if not r.get("rpe") or not r.get("duracion"):
                continue
            filas.append({
                "fecha": date.fromisoformat(r["fecha"]),
                "sesion": r["sesion"],
                "jugador": r["jugador"].strip(),
                "rpe": float(r["rpe"]),
                "dur": float(r["duracion"]),
                "tipo": r["tipo"],
                "tipo_orig": r.get("tipo_orig", ""),
                "ua": float(r["rpe"]) * float(r["duracion"]),
            })
    return filas


def lunes(d):
    return d - timedelta(days=d.weekday())


def pct(x, total):
    return 100.0 * x / total if total else 0.0


def cv(vals):
    """Coeficiente de variacion (%)."""
    if len(vals) < 2:
        return 0.0
    m = st.mean(vals)
    return 100.0 * st.stdev(vals) / m if m else 0.0


def serie_diaria(filas, jugador=None):
    """Carga UA por dia natural (0 en dias sin registro) para un jugador
    o para la media del equipo si jugador es None."""
    sub = [f for f in filas if jugador is None or f["jugador"] == jugador]
    if not sub:
        return [], []
    por_dia = defaultdict(float)
    for f in sub:
        por_dia[f["fecha"]] += f["ua"]
    d0, d1 = min(f["fecha"] for f in filas), max(f["fecha"] for f in filas)
    dias, cargas = [], []
    d = d0
    while d <= d1:
        dias.append(d)
        cargas.append(por_dia.get(d, 0.0))
        d += timedelta(days=1)
    return dias, cargas


def acwr_acoplado(cargas):
    """ACWR clasico: suma 7d / media de las 4 semanas previas (28d/4).
    None hasta tener 28 dias de historico (evita ratios inestables)."""
    out = []
    for i in range(len(cargas)):
        if i + 1 < CRONICO_D:
            out.append(None)
            continue
        agudo = sum(cargas[i - AGUDO_D + 1:i + 1])
        cronico = sum(cargas[i - CRONICO_D + 1:i + 1]) / (CRONICO_D / AGUDO_D)
        out.append(agudo / cronico if cronico else None)
    return out


def acwr_ewma(cargas):
    """ACWR desacoplado por medias moviles exponenciales (Williams 2017).
    Menos sensible al sesgo de ventanas solapadas que el acoplado."""
    out, ag, cr = [], None, None
    for i, c in enumerate(cargas):
        ag = c if ag is None else LAMBDA_AGUDO * c + (1 - LAMBDA_AGUDO) * ag
        cr = c if cr is None else LAMBDA_CRONICO * c + (1 - LAMBDA_CRONICO) * cr
        out.append(ag / cr if (i + 1 >= CRONICO_D and cr) else None)
    return out


def bloque_semanal(filas, jugador=None):
    """Carga, monotonia y strain de Foster por semana ISO (lunes-domingo)."""
    dias, cargas = serie_diaria(filas, jugador)
    if not dias:
        return []
    sem = defaultdict(list)
    for d, c in zip(dias, cargas):
        sem[lunes(d)].append(c)
    out = []
    for w in sorted(sem):
        vals = sem[w]
        total = sum(vals)
        # Monotonia de Foster: media diaria / SD diaria sobre los 7 dias
        # naturales, contando los dias de descanso como 0.
        sd = st.pstdev(vals) if len(vals) > 1 else 0.0
        mono = (st.mean(vals) / sd) if sd else None
        out.append({
            "semana": w,
            "carga": total,
            "dias_entreno": sum(1 for v in vals if v > 0),
            "monotonia": mono,
            "strain": total * mono if mono else None,
            "max_dia": max(vals),
        })
    for i in range(1, len(out)):
        prev = out[i - 1]["carga"]
        out[i]["delta_pct"] = pct(out[i]["carga"] - prev, prev) if prev else None
    if out:
        out[0]["delta_pct"] = None
    return out


def analizar(filas):
    res = {}
    d0 = min(f["fecha"] for f in filas)
    d1 = max(f["fecha"] for f in filas)
    jugadores = sorted({f["jugador"] for f in filas})
    sesiones = sorted({f["sesion"] for f in filas})
    dias_reg = sorted({f["fecha"] for f in filas})

    res["periodo"] = {
        "inicio": d0.isoformat(), "fin": d1.isoformat(),
        "dias_calendario": (d1 - d0).days + 1,
        "dias_con_registro": len(dias_reg),
        "registros": len(filas),
        "jugadores": len(jugadores),
        "sesiones": len(sesiones),
    }

    # --- Exposicion: denominador para epidemiologia de lesiones ----------
    exp = defaultdict(lambda: {"exposiciones": 0, "horas": 0.0, "ua": 0.0})
    for f in filas:
        e = exp[f["tipo"]]
        e["exposiciones"] += 1
        e["horas"] += f["dur"] / 60.0
        e["ua"] += f["ua"]
    total_h = sum(v["horas"] for v in exp.values())
    total_ua = sum(v["ua"] for v in exp.values())
    res["exposicion"] = {
        "total_exposiciones_atleta": len(filas),
        "total_horas_atleta": total_h,
        "total_ua": total_ua,
        "horas_entreno": sum(v["horas"] for k, v in exp.items() if k != "Partido"),
        "horas_partido": exp.get("Partido", {"horas": 0.0})["horas"],
        "por_tipo": {k: {**v, "pct_ua": pct(v["ua"], total_ua),
                         "pct_horas": pct(v["horas"], total_h)}
                     for k, v in sorted(exp.items())},
    }

    # --- Zonas de intensidad (por exposicion y por carga) ----------------
    z = {n: {"n": 0, "ua": 0.0} for n, _, _ in ZONAS}
    for f in filas:
        for n, lo, hi in ZONAS:
            if lo < f["rpe"] <= hi or (lo == 0.0 and f["rpe"] <= hi):
                z[n]["n"] += 1
                z[n]["ua"] += f["ua"]
                break
    res["zonas"] = {n: {**v, "pct_n": pct(v["n"], len(filas)),
                        "pct_ua": pct(v["ua"], total_ua)} for n, v in z.items()}

    # --- Serie diaria y ACWR del equipo (carga media por jugador/dia) ----
    # Se promedia entre los jugadores presentes para que la serie no dependa
    # del tamano de plantilla disponible cada dia.
    por_dia_jug = defaultdict(lambda: defaultdict(float))
    for f in filas:
        por_dia_jug[f["fecha"]][f["jugador"]] += f["ua"]
    dias, media = [], []
    d = d0
    while d <= d1:
        v = list(por_dia_jug.get(d, {}).values())
        dias.append(d)
        media.append(st.mean(v) if v else 0.0)
        d += timedelta(days=1)
    ac, ew = acwr_acoplado(media), acwr_ewma(media)
    res["serie_equipo"] = [
        {"fecha": dd.isoformat(), "ua": round(c, 1),
         "acwr": round(a, 2) if a else None,
         "acwr_ewma": round(e, 2) if e else None}
        for dd, c, a, e in zip(dias, media, ac, ew)
    ]

    # --- Semanas del equipo ----------------------------------------------
    # Carga, monotonia y strain se calculan PRIMERO por jugador y luego se
    # promedian entre jugadores. Promediar los individuales (y no derivar el
    # strain del producto de dos medias) mantiene las tres columnas sobre la
    # misma definicion y evita mezclar constructos individuales y de grupo.
    semanas = defaultdict(list)
    for j in jugadores:
        for x in bloque_semanal(filas, j):
            semanas[x["semana"]].append(x)
    sem_out = []
    for w in sorted(semanas):
        vals = semanas[w]
        cargas_w = [x["carga"] for x in vals]
        monos_w = [x["monotonia"] for x in vals if x["monotonia"]]
        strains_w = [x["strain"] for x in vals if x["strain"]]
        sem_out.append({
            "semana": w.isoformat(),
            "carga_ua": st.mean(cargas_w),
            "dias_entreno": st.mean([x["dias_entreno"] for x in vals]),
            "monotonia": st.mean(monos_w) if monos_w else None,
            "strain": st.mean(strains_w) if strains_w else None,
            "max_dia_ua": max(x["max_dia"] for x in vals),
            "jugadores_activos": sum(1 for x in vals if x["carga"] > 0),
            "cv_entre_jugadores_pct": cv(cargas_w),
        })
    for i in range(len(sem_out)):
        sem_out[i]["delta_pct"] = (
            pct(sem_out[i]["carga_ua"] - sem_out[i - 1]["carga_ua"],
                sem_out[i - 1]["carga_ua"]) if i and sem_out[i - 1]["carga_ua"] else None)
    res["semanas"] = sem_out

    # --- Densidad del microciclo -----------------------------------------
    sesiones_por_dia = defaultdict(set)
    for f in filas:
        sesiones_por_dia[f["fecha"]].add(f["sesion"])
    rachas, racha = [], 0
    d = d0
    while d <= d1:
        if d in sesiones_por_dia:
            racha += 1
        else:
            if racha:
                rachas.append(racha)
            racha = 0
        d += timedelta(days=1)
    if racha:
        rachas.append(racha)
    dobles = sum(1 for v in sesiones_por_dia.values() if len(v) >= 2)
    res["densidad"] = {
        "dias_entreno": len(sesiones_por_dia),
        "dias_descanso": res["periodo"]["dias_calendario"] - len(sesiones_por_dia),
        "pct_dias_entreno": pct(len(sesiones_por_dia), res["periodo"]["dias_calendario"]),
        "dias_doble_sesion": dobles,
        "pct_dias_doble": pct(dobles, len(sesiones_por_dia)),
        "sesiones_por_dia_medio": len(sesiones) / len(sesiones_por_dia),
        "racha_max_dias_consecutivos": max(rachas) if rachas else 0,
        "rachas": rachas,
    }

    # --- Perfil por jugador ----------------------------------------------
    # Disponibilidad = exposiciones registradas / exposiciones posibles
    # (sesiones del equipo dentro del rango de fechas del jugador).
    perfil = []
    for j in jugadores:
        sub = [f for f in filas if f["jugador"] == j]
        uas = [f["ua"] for f in sub]
        _, cargas_j = serie_diaria(filas, j)
        sem_j = bloque_semanal(filas, j)
        monos = [s["monotonia"] for s in sem_j if s["monotonia"]]
        acw = [a for a in acwr_acoplado(cargas_j) if a]
        posibles = len(sesiones)
        perfil.append({
            "jugador": j,
            "exposiciones": len(sub),
            "disponibilidad_pct": pct(len(sub), posibles),
            "horas": sum(f["dur"] for f in sub) / 60.0,
            "ua_total": sum(uas),
            "ua_semanal_media": st.mean([s["carga"] for s in sem_j]) if sem_j else 0.0,
            "ua_sesion_media": st.mean(uas),
            "rpe_medio": st.mean([f["rpe"] for f in sub]),
            "cv_carga_sesion_pct": cv(uas),
            "monotonia_media": st.mean(monos) if monos else None,
            "acwr_medio": st.mean(acw) if acw else None,
            "acwr_max": max(acw) if acw else None,
            "pct_semanas_acwr_alto": pct(sum(1 for a in acw if a > ACWR_OPTIMO[1]), len(acw)) if acw else 0.0,
            "partidos": sum(1 for f in sub if f["tipo"] == "Partido"),
        })
    res["jugadores"] = sorted(perfil, key=lambda p: -p["ua_total"])

    # --- Calidad del dato: RPE colectivo vs individual -------------------
    # Si todos los jugadores de una sesion comparten el mismo RPE, el dato
    # es una estimacion del staff, no una percepcion individual.
    ses_info = []
    for s in sesiones:
        sub = [f for f in filas if f["sesion"] == s]
        rpes = [f["rpe"] for f in sub]
        durs = [f["dur"] for f in sub]
        ses_info.append({
            "sesion": s, "fecha": min(f["fecha"] for f in sub).isoformat(),
            "n": len(sub), "tipo": sub[0]["tipo"],
            "rpe_unico": len(set(rpes)) == 1,
            "dur_unica": len(set(durs)) == 1,
            "cv_rpe_pct": cv(rpes),
        })
    colectivas = [s for s in ses_info if s["rpe_unico"]]
    res["calidad"] = {
        "sesiones_rpe_colectivo": len(colectivas),
        "pct_sesiones_rpe_colectivo": pct(len(colectivas), len(ses_info)),
        "registros_rpe_colectivo": sum(s["n"] for s in colectivas),
        "pct_registros_rpe_colectivo": pct(sum(s["n"] for s in colectivas), len(filas)),
        "sesiones_dur_individual": sum(1 for s in ses_info if not s["dur_unica"]),
        "cv_rpe_medio_pct": st.mean([s["cv_rpe_pct"] for s in ses_info]),
        "primera_sesion_colectiva": min((s["fecha"] for s in colectivas), default=None),
        "codigos_sesion_ausentes": [
            f"S{n:02d}" for n in range(1, 1 + max(int(s[1:]) for s in sesiones))
            if f"S{n:02d}" not in set(sesiones)],
    }
    res["sesiones"] = ses_info
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv", nargs="?",
                    default=str(Path(__file__).parent.parent / "notion_import" / "carga_historica.csv"))
    ap.add_argument("--salidas", default=str(Path(__file__).parent / "salidas"))
    a = ap.parse_args()

    filas = leer(a.csv)
    res = analizar(filas)
    out = Path(a.salidas)
    out.mkdir(parents=True, exist_ok=True)

    (out / "metricas.json").write_text(
        json.dumps(res, indent=2, ensure_ascii=False, default=str), encoding="utf-8")

    def escribir(nombre, filas_dict):
        if not filas_dict:
            return
        with open(out / nombre, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(filas_dict[0].keys()))
            w.writeheader()
            w.writerows(filas_dict)

    escribir("resumen_jugadores.csv", res["jugadores"])
    escribir("resumen_semanal.csv", res["semanas"])
    escribir("serie_diaria_equipo.csv", res["serie_equipo"])
    escribir("sesiones.csv", res["sesiones"])

    p = res["periodo"]
    print(f"Periodo {p['inicio']} -> {p['fin']} | {p['registros']} registros | "
          f"{p['jugadores']} jugadores | {p['sesiones']} sesiones")
    print(f"Exposicion: {res['exposicion']['total_horas_atleta']:.0f} h-atleta | "
          f"{res['exposicion']['total_ua']:.0f} UA")
    print(f"Salidas en {out}")


if __name__ == "__main__":
    main()
