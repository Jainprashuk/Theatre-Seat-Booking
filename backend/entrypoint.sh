#!/bin/sh
# Container start: wait for Postgres, apply migrations, then serve.
set -e

# compose already waits for the db healthcheck; this loop is a second guard
# for when the backend is started some other way or the db restarts.
echo "Waiting for database..."
python - <<'EOF'
import sys
import time

import django
from django.db import connection
from django.db.utils import OperationalError

django.setup()
for attempt in range(30):
    try:
        connection.ensure_connection()
        print("Database is ready.")
        sys.exit(0)
    except OperationalError:
        time.sleep(1)
print("Database did not become ready in 30 s.", file=sys.stderr)
sys.exit(1)
EOF

python manage.py migrate --noinput
python manage.py seed

exec gunicorn config.wsgi:application \
    --bind 0.0.0.0:8000 \
    --workers "${GUNICORN_WORKERS:-3}" \
    --access-logfile -
