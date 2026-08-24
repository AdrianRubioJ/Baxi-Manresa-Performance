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
