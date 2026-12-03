#!/usr/bin/env bash
# ============================================================================
# GII - Instalacion del paquete en el VPS
#
# Requiere: psql en el PATH y variables de conexion de PostgreSQL.
#   PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD
#   o bien DATABASE_URL=postgresql://usuario:clave@host:puerto/base
#
# Uso:
#   cd gii-release-XXXX
#   bash cargar-grafo.sh
# ============================================================================

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PSQL="${PSQL:-psql}"

if [ -n "${DATABASE_URL:-}" ]; then
  run() { "$PSQL" "$DATABASE_URL" "$@"; }
else
  : "${PGDATABASE:?Defina PGDATABASE o DATABASE_URL}"
  run() { "$PSQL" "$@"; }
fi

echo "== GII 1/3: estructura =="
run -v ON_ERROR_STOP=1 -f "$DIR/10_schema.sql"

echo "== GII 2/3: datos del grafo =="
run -v ON_ERROR_STOP=1 -f "$DIR/20_grafo.sql"

echo "== GII 3/3: verificacion =="
run -v ON_ERROR_STOP=1 -f "$DIR/90_verificar.sql"

echo "== GII: carga completada =="
