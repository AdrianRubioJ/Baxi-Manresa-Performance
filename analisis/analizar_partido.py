#!/usr/bin/env python3
"""
Analisis de minutos, rotaciones y carga individual de un partido a partir
de un log de cambios.

Reconstruye el quinteto en pista segundo a segundo y calcula: minutos por
jugador y cuarto, turnos (stints) con su duracion, turno continuo mas largo
—uniendo los descansos cortos entre cuartos pero no el descanso largo—,
descansos, reparto de minutos, densidad de rotacion y carga de partido en UA
(sRPE x minutos).

USO:
    python analizar_partido.py partidos/2026-10-23_sichuan.json
    python analizar_partido.py <json> --cuarto-s 720    # reglamento 4x12'
    python analizar_partido.py <json> --rpe 8.5
"""

import argparse
import json
import statistics as st
from collections import defaultdict
from pathlib import Path

# Descanso entre cuartos (FIBA): 2' entre 1-2 y 3-4, 15' en el descanso.
# Un turno que cruza un descanso corto sigue siendo un esfuerzo continuado;
# uno que cruza el descanso largo, no.
DESCANSO_CORTO = {1: 120, 3: 120}
UMBRAL_TURNO_LARGO = 8 * 60      # turnos >= 8' se marcan como largos
RPE_PARTIDO_DEFECTO = 8.5        # RPE historico de partido del equipo


def seg(t):
    """'4:35' -> 275 segundos restantes."""
    m, s = t.split(":")
    return int(m) * 60 + int(s)


def mmss(s):
    s = int(round(s))
    return f"{s // 60}:{s % 60:02d}"


def reconstruir(cfg, cuarto_s):
    """Devuelve los intervalos en pista de cada jugador, en tiempo absoluto
    de partido (segundos desde el salto inicial)."""
    eventos = sorted(
        [e for e in cfg["eventos"] if e.get("subs")],
        key=lambda e: (e["c"], -seg(e["t"])),
    )
    por_cuarto = defaultdict(list)
    for e in eventos:
        por_cuarto[e["c"]].append(e)

    intervalos = defaultdict(list)   # jugador -> [(ini_abs, fin_abs, cuarto)]
    incidencias = []

    for c in (1, 2, 3, 4):
        base = (c - 1) * cuarto_s
        pista = {str(j) for j in cfg["quintetos_iniciales"][str(c)]}
        entrada = {j: base for j in pista}

        for e in por_cuarto[c]:
            t_abs = base + (cuarto_s - seg(e["t"]))
            for fuera, dentro in e["subs"]:
                fuera, dentro = str(fuera), str(dentro)
                if fuera not in pista:
                    incidencias.append(
                        f"C{c} {e['t']}: sale el {fuera} sin estar en pista")
                else:
                    intervalos[fuera].append((entrada[fuera], t_abs, c))
                    pista.discard(fuera)
                    entrada.pop(fuera, None)
                if dentro in pista:
                    incidencias.append(
                        f"C{c} {e['t']}: entra el {dentro} estando ya en pista")
                else:
                    pista.add(dentro)
                    entrada[dentro] = t_abs
            if len(pista) != 5:
                incidencias.append(
                    f"C{c} {e['t']}: {len(pista)} jugadores en pista")

        fin = base + cuarto_s
        for j in pista:
            intervalos[j].append((entrada[j], fin, c))

    return intervalos, incidencias


def unir_turnos(intervalos, cuarto_s):
    """Une intervalos contiguos que solo estan separados por un descanso
    corto entre cuartos (fin de C1->inicio de C2, fin de C3->inicio de C4)."""
    turnos = {}
    for j, ivs in intervalos.items():
        ivs = sorted(ivs)
        out = []
        for ini, fin, c in ivs:
            if out:
                p_ini, p_fin, p_c, p_puente = out[-1]
                corte = p_c  # el turno previo acababa al final del cuarto p_c
                if (abs(p_fin - ini) < 1 and p_fin % cuarto_s == 0
                        and corte in DESCANSO_CORTO):
                    out[-1] = (p_ini, fin, c, True)
                    continue
            out.append((ini, fin, c, False))
        turnos[j] = out
    return turnos


def analizar(cfg, cuarto_s, rpe):
    total_s = cuarto_s * 4
    intervalos, incidencias = reconstruir(cfg, cuarto_s)
    turnos = unir_turnos(intervalos, cuarto_s)
    jugadores = sorted(intervalos, key=lambda j: int(j))

    filas = []
    for j in jugadores:
        ivs = sorted(intervalos[j])
        por_c = defaultdict(float)
        for ini, fin, c in ivs:
            por_c[c] += fin - ini
        tot = sum(por_c.values())
        trs = [(a, b) for a, b, _, _ in turnos[j]]
        dur = [b - a for a, b in trs]
        # Descansos: huecos entre el fin de un turno y el inicio del siguiente
        descansos = [trs[i + 1][0] - trs[i][1] for i in range(len(trs) - 1)]
        filas.append({
            "jugador": j,
            "nombre": cfg.get("dorsales", {}).get(j),
            "etiqueta": f"#{j} {cfg['dorsales'][j].split()[-1]}" if j in cfg.get("dorsales", {}) else f"#{j}",
            "segundos": tot,
            "min": tot / 60,
            "pct_partido": 100 * tot / total_s,
            "por_cuarto": {c: por_c.get(c, 0.0) for c in (1, 2, 3, 4)},
            "turnos": len(trs),
            "turno_medio": st.mean(dur),
            "turno_max": max(dur),
            "turno_min": min(dur),
            "turnos_largos": sum(1 for d in dur if d >= UMBRAL_TURNO_LARGO),
            "descanso_medio": st.mean(descansos) if descansos else 0.0,
            "descanso_max": max(descansos) if descansos else 0.0,
            "ratio_trabajo_descanso": (tot / sum(descansos)) if descansos and sum(descansos) else None,
            "primera_parte": por_c.get(1, 0) + por_c.get(2, 0),
            "segunda_parte": por_c.get(3, 0) + por_c.get(4, 0),
            "carga_ua": (tot / 60) * rpe,
            "detalle_turnos": [
                {"ini": a, "fin": b, "dur": b - a, "cuarto": c, "puente": p}
                for a, b, c, p in turnos[j]
            ],
        })

    filas.sort(key=lambda f: -f["segundos"])
    mins = [f["min"] for f in filas]
    top5 = sum(sorted(mins, reverse=True)[:5])

    equipo = {
        "jugadores_usados": len(filas),
        "minutos_totales": total_s * 5 / 60,
        "minutos_medios": st.mean(mins),
        "sd_minutos": st.stdev(mins),
        "cv_minutos_pct": 100 * st.stdev(mins) / st.mean(mins),
        "rango_minutos": [min(mins), max(mins)],
        "pct_top5": 100 * top5 / (total_s * 5 / 60),
        "cambios": sum(len(e["subs"]) for e in cfg["eventos"] if e.get("subs")),
        "cambios_inferidos": sum(len(e["subs"]) for e in cfg["eventos"]
                                 if e.get("subs") and e.get("inferido")),
        "paradas_con_cambio": len({(e["c"], e["t"]) for e in cfg["eventos"] if e.get("subs")}),
        "turnos_totales": sum(f["turnos"] for f in filas),
        "turno_medio_equipo": st.mean([f["turno_medio"] for f in filas]),
        "turnos_largos": sum(f["turnos_largos"] for f in filas),
        "carga_total_ua": (total_s * 5 / 60) * rpe,
        "rpe_usado": rpe,
        "cuarto_s": cuarto_s,
    }
    return {"equipo": equipo, "jugadores": filas, "incidencias": incidencias}


def parciales(cfg):
    out, prev = [], (0, 0)
    for p in cfg["parciales"]:
        out.append({
            "cuarto": p["cuarto"],
            "nosotros": p["nosotros"] - prev[0],
            "ellos": p["ellos"] - prev[1],
            "acum_nosotros": p["nosotros"],
            "acum_ellos": p["ellos"],
            "dif": p["nosotros"] - p["ellos"],
        })
        prev = (p["nosotros"], p["ellos"])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("json")
    ap.add_argument("--cuarto-s", type=int, default=None,
                    help="duracion del cuarto en segundos (defecto: la del fichero)")
    ap.add_argument("--rpe", type=float, default=RPE_PARTIDO_DEFECTO)
    ap.add_argument("--salidas", default=None)
    a = ap.parse_args()

    cfg = json.loads(Path(a.json).read_text(encoding="utf-8"))
    cuarto_s = a.cuarto_s or cfg["partido"].get("duracion_cuarto_s", 600)
    res = analizar(cfg, cuarto_s, a.rpe)
    res["partido"] = cfg["partido"]
    res["parciales"] = parciales(cfg)
    res["notas"] = cfg.get("notas_observador", [])
    res["correcciones"] = [
        {"c": e["c"], "t": e["t"], "inferido": bool(e.get("inferido")),
         "texto": e["correccion"]}
        for e in cfg["eventos"] if e.get("correccion")]

    p = cfg["partido"]
    print(f"{p['fecha']} vs {p['rival']} — {p['resultado']['nosotros']}-{p['resultado']['ellos']}")
    print(f"Cuartos de {cuarto_s//60}' | RPE aplicado {a.rpe}\n")
    print(f"{'#':>14} {'MIN':>6} {'%':>5} {'C1':>5} {'C2':>5} {'C3':>5} {'C4':>5} "
          f"{'trn':>3} {'medio':>6} {'MAX':>6} {'desc':>6} {'UA':>5}")
    for f in res["jugadores"]:
        pc = f["por_cuarto"]
        print(f"{f['etiqueta']:>14} {mmss(f['segundos']):>6} {f['pct_partido']:5.1f} "
              f"{mmss(pc[1]):>5} {mmss(pc[2]):>5} {mmss(pc[3]):>5} {mmss(pc[4]):>5} "
              f"{f['turnos']:>3} {mmss(f['turno_medio']):>6} {mmss(f['turno_max']):>6} "
              f"{mmss(f['descanso_medio']):>6} {f['carga_ua']:5.0f}")
    e = res["equipo"]
    print(f"\n{e['jugadores_usados']} jugadores | media {e['minutos_medios']:.1f}' "
          f"| CV {e['cv_minutos_pct']:.1f}% | top-5 {e['pct_top5']:.1f}% de los minutos")
    print(f"{e['cambios']} cambios en {e['paradas_con_cambio']} paradas "
          f"({e['cambios_inferidos']} inferidos) | turno medio {mmss(e['turno_medio_equipo'])} "
          f"| {e['turnos_largos']} turnos >= 8'")
    print(f"Carga de partido: {e['carga_total_ua']:.0f} UA")
    if res["incidencias"]:
        print("\nINCIDENCIAS:")
        for i in res["incidencias"]:
            print("  -", i)

    if a.salidas:
        out = Path(a.salidas); out.mkdir(parents=True, exist_ok=True)
        (out / (Path(a.json).stem + ".json")).write_text(
            json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\nSalida en {out}")


if __name__ == "__main__":
    main()
