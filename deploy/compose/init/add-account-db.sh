#!/bin/sh
# Idempotent: create the account role + database on an existing control-plane
# Postgres volume. init/control-plane-db.sh only runs on empty PGDATA.
set -eu

assert_ident() {
  case "$1" in
    '' | *[!a-zA-Z0-9_]* )
      echo "add-account-db: invalid identifier: $1" >&2
      exit 1
      ;;
  esac
}

sql_literal() {
  printf "%s" "$1" | sed "s/'/''/g"
}

ADMIN_USER="${CONTROL_PLANE_DB_ADMIN_USER:-${POSTGRES_USER:-lw_pg}}"
ROLE="${ACCOUNT_DB_USER:-account}"
DB="${ACCOUNT_DB_NAME:-account}"
PASS="${ACCOUNT_DB_PASSWORD:?ACCOUNT_DB_PASSWORD is required}"

assert_ident "$ADMIN_USER"
assert_ident "$ROLE"
assert_ident "$DB"
LIT_PASS="$(sql_literal "$PASS")"

psql -v ON_ERROR_STOP=1 --username "$ADMIN_USER" --dbname postgres <<EOSQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${ROLE}') THEN
    CREATE ROLE ${ROLE} LOGIN PASSWORD '${LIT_PASS}';
  ELSE
    ALTER ROLE ${ROLE} WITH LOGIN PASSWORD '${LIT_PASS}';
  END IF;
END
\$\$;
EOSQL

EXISTS="$(psql -v ON_ERROR_STOP=1 --username "$ADMIN_USER" --dbname postgres -Atc \
  "SELECT 1 FROM pg_database WHERE datname = '${DB}'")"

if [ "$EXISTS" != "1" ]; then
  psql -v ON_ERROR_STOP=1 --username "$ADMIN_USER" --dbname postgres <<EOSQL
		CREATE DATABASE ${DB} OWNER ${ROLE};
		REVOKE ALL ON DATABASE ${DB} FROM PUBLIC;
		GRANT CONNECT, TEMPORARY ON DATABASE ${DB} TO ${ROLE};
EOSQL
  psql -v ON_ERROR_STOP=1 --username "$ADMIN_USER" --dbname "$DB" <<EOSQL
		REVOKE ALL ON SCHEMA public FROM PUBLIC;
		GRANT ALL ON SCHEMA public TO ${ROLE};
		ALTER SCHEMA public OWNER TO ${ROLE};
EOSQL
  echo "add-account-db: created database ${DB} owned by ${ROLE}"
else
  echo "add-account-db: database ${DB} already exists; role password refreshed"
fi
