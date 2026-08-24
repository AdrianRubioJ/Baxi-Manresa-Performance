#!/usr/bin/env python3
"""
Importa el histórico completo de carga diaria (826 filas) a la base
"Carga diaria" de Notion, dentro del proyecto Liaoning · Rendimiento.

USO:
    export NOTION_TOKEN="ntn_xxx"      # token de integración interna
    python importar_carga_notion.py carga_historica.csv

REQUISITOS:
    pip install requests

NOTAS:
- La base "Carga diaria" ya existe y tiene el campo fórmula "Carga UA"
  (RPE x Duracion min), que se calcula solo. No se envía.
- Los jugador_id del CSV ya son los page_id reales de la base Jugadores.
- Rate limit de Notion: ~3 req/s. El script duerme 0.35s entre llamadas.
- Es idempotente por título: si vuelves a ejecutarlo, duplica. Ejecuta una vez.
"""

import csv
import os
import sys
import time

import requests

DATA_SOURCE_ID = "75ea4d04-b95d-45bc-b1e2-33e8b9c94813"  # Carga diaria
NOTION_VERSION = "2022-06-28"
API = "https://api.notion.com/v1/pages"

token = os.environ.get("NOTION_TOKEN")
if not token:
    sys.exit("Falta NOTION_TOKEN en el entorno.")

headers = {
    "Authorization": f"Bearer {token}",
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
}

csv_path = sys.argv[1] if len(sys.argv) > 1 else "carga_historica.csv"

with open(csv_path, encoding="utf-8") as f:
    rows = list(csv.DictReader(f))

print(f"Filas a importar: {len(rows)}")

ok, fallos = 0, []

for i, r in enumerate(rows, 1):
    titulo = f"{r['jugador']} — {r['sesion']} ({r['tipo_orig']})"

    props = {
        "Nombre": {"title": [{"text": {"content": titulo[:2000]}}]},
        "Fecha": {"date": {"start": r["fecha"]}},
        "Jugador": {"relation": [{"id": r["jugador_id"]}]},
        "Tipo": {"select": {"name": r["tipo"]}},
    }

    if r["rpe"]:
        props["RPE"] = {"number": float(r["rpe"])}
    if r["duracion"]:
        props["Duracion min"] = {"number": float(r["duracion"])}

    payload = {
        "parent": {"type": "data_source_id", "data_source_id": DATA_SOURCE_ID},
        "properties": props,
    }

    try:
        resp = requests.post(API, headers=headers, json=payload, timeout=30)
        if resp.status_code == 200:
            ok += 1
        else:
            fallos.append((i, titulo, resp.status_code, resp.text[:200]))
    except Exception as e:  # noqa: BLE001
        fallos.append((i, titulo, "EXC", str(e)[:200]))

    if i % 50 == 0:
        print(f"  {i}/{len(rows)} — ok: {ok}, fallos: {len(fallos)}")

    time.sleep(0.35)  # rate limit

print(f"\nCompletado. Creadas: {ok}. Fallos: {len(fallos)}")

if fallos:
    print("\nPrimeros fallos:")
    for f_ in fallos[:10]:
        print(" ", f_)
