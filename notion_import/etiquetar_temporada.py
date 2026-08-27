#!/usr/bin/env python3
"""
Etiqueta retroactivamente TODAS las filas existentes (Jugadores, Carga
diaria, Mediciones) con Equipo="Liaoning Leopards" y Temporada="2026-27".

A partir de ahora, cualquier dato nuevo (de este u otro equipo) debe
llevar estos dos campos desde el momento de creación — así el Índice Log
puede separar y comparar entre equipos/temporadas desde el primer día.

USO:
    export NOTION_TOKEN="ntn_xxx"
    pip install requests
    python etiquetar_temporada.py
"""

import os
import sys
import time

import requests

NOTION_VERSION = "2022-06-28"
QUERY_API = "https://api.notion.com/v1/data_sources/{id}/query"
PAGE_API = "https://api.notion.com/v1/pages/{id}"

DATA_SOURCES = {
    "Jugadores": "4fc85018-614d-4d2f-b20e-b8b3fd16897b",
    "Carga diaria": "75ea4d04-b95d-45bc-b1e2-33e8b9c94813",
    "Mediciones": "899178fd-d388-4811-b88d-2001b32196a6",
}

EQUIPO = "Liaoning Leopards"
TEMPORADA = "2026-27"

token = os.environ.get("NOTION_TOKEN")
if not token:
    sys.exit("Falta NOTION_TOKEN en el entorno.")

headers = {
    "Authorization": f"Bearer {token}",
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
}


def get_all_pages(data_source_id):
    pages = []
    cursor = None
    while True:
        body = {"page_size": 100}
        if cursor:
            body["start_cursor"] = cursor
        resp = requests.post(
            QUERY_API.format(id=data_source_id), headers=headers, json=body, timeout=30
        )
        resp.raise_for_status()
        data = resp.json()
        pages.extend(data["results"])
        if not data.get("has_more"):
            break
        cursor = data["next_cursor"]
    return pages


for name, ds_id in DATA_SOURCES.items():
    print(f"\n=== {name} ===")
    pages = get_all_pages(ds_id)
    print(f"Filas encontradas: {len(pages)}")

    updated, skipped, failed = 0, 0, 0

    for p in pages:
        props = p.get("properties", {})
        equipo_prop = props.get("Equipo", {}).get("select")
        if equipo_prop is not None:
            skipped += 1
            continue  # ya etiquetada, no la toco

        payload = {
            "properties": {
                "Equipo": {"select": {"name": EQUIPO}},
                "Temporada": {"rich_text": [{"text": {"content": TEMPORADA}}]},
            }
        }
        resp = requests.patch(
            PAGE_API.format(id=p["id"]), headers=headers, json=payload, timeout=30
        )
        if resp.status_code == 200:
            updated += 1
        else:
            failed += 1
            print("  FALLO:", p["id"], resp.status_code, resp.text[:150])

        time.sleep(0.35)

    print(f"Actualizadas: {updated} | Ya etiquetadas: {skipped} | Fallos: {failed}")

print("\nCompletado.")
