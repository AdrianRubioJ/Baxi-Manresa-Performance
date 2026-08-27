# Importación histórica a Notion (Carga diaria)

Script para cargar el histórico de carga diaria (826 filas) a la base "Carga
diaria" de Notion, dentro del proyecto Liaoning · Rendimiento.

## Uso

```bash
pip install requests
export NOTION_TOKEN="ntn_xxx"   # token de integración interna, no lo commitees
python importar_carga_notion.py carga_historica.csv
```

## Notas

- La base "Carga diaria" ya existe y tiene el campo fórmula "Carga UA"
  (RPE x Duración min), que se calcula solo. No se envía.
- Los `jugador_id` del CSV ya son los `page_id` reales de la base Jugadores.
- Rate limit de Notion: ~3 req/s. El script duerme 0.35s entre llamadas.
- **No es idempotente**: si vuelves a ejecutarlo, duplica las filas. Ejecuta
  una sola vez.

## Etiquetado retroactivo (Equipo / Temporada)

`etiquetar_temporada.py` recorre TODAS las filas existentes en Jugadores,
Carga diaria y Mediciones y les añade `Equipo="Liaoning Leopards"` y
`Temporada="2026-27"`, saltando las filas que ya tengan `Equipo` asignado.
A partir de ahora, cualquier dato nuevo (de este u otro equipo) debe llevar
estos dos campos desde el momento de creación, para que el Índice Log pueda
separar y comparar entre equipos/temporadas.

```bash
pip install requests
export NOTION_TOKEN="ntn_xxx"
python etiquetar_temporada.py
```

- **Sí es idempotente**: las filas ya etiquetadas se saltan, así que se
  puede volver a ejecutar sin duplicar ni pisar datos.
- Las 864 filas existentes (16 Jugadores + 16 Mediciones + 832 Carga diaria)
  ya se etiquetaron manualmente vía el conector MCP de Notion.
