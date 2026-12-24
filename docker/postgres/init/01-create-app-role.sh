#!/bin/sh
set -eu
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 --set=app_password="$POSTGRES_APP_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE moderation_app LOGIN PASSWORD %L', :'app_password') \gexec
SELECT 'CREATE DATABASE moderation_dev OWNER moderation_app' \gexec
SELECT 'CREATE DATABASE moderation_shadow OWNER moderation_app' \gexec
SQL