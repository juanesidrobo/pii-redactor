# Runbook de producción

Todos los comandos se ejecutan desde el directorio del proyecto en la VM.

## Estado y diagnóstico

```bash
docker compose -f compose.yaml -f compose.prod.yaml ps
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m api
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m redis
curl --fail http://127.0.0.1:3000/live
curl --fail http://127.0.0.1:3000/health
docker stats --no-stream
df -h
docker system df
sudo ss -lntp
```

Solo deben ser públicos 80/443 y el puerto SSH autorizado. `3000` debe escuchar
en `127.0.0.1` y `6379` no debe aparecer en el host.

## API no responde o Caddy devuelve 502

1. Comprueba `/live` y `/health` localmente.
2. Revisa `docker compose ps` y los logs de API y Redis.
3. Si `/live` funciona pero `/health` falla, diagnostica Redis.
4. Si ambos funcionan, revisa `sudo journalctl -u caddy --since "30 minutes ago"`.
5. Reinicia solo el servicio afectado.

```bash
docker compose -f compose.yaml -f compose.prod.yaml restart api
sudo systemctl reload caddy
```

## Redis no responde

```bash
docker compose -f compose.yaml -f compose.prod.yaml restart redis
docker compose -f compose.yaml -f compose.prod.yaml exec redis redis-cli INFO memory
```

Reiniciar Redis elimina los mapas pendientes. Notifica que esos workflows deben
reiniciar el ciclo desde Redact.

## Rotar una clave

1. Genera una clave con `openssl rand -hex 32`.
2. Añádela como segundo elemento del cliente en `API_KEYS_JSON`.
3. Recrea la API y actualiza la credencial n8n.
4. Verifica Redact y Restore con la nueva clave.
5. Elimina la clave anterior y recrea nuevamente la API.

Ejemplo temporal:

```dotenv
API_KEYS_JSON={"cliente-a":["CLAVE_ACTUAL","CLAVE_SIGUIENTE"]}
```

## Actualizar

Espera al menos el TTL configurado o acepta la pérdida de mapas pendientes.

```bash
git fetch --all --prune
git checkout VERSION_O_TAG_APROBADO
docker compose -f compose.yaml -f compose.prod.yaml build --pull
docker compose -f compose.yaml -f compose.prod.yaml up -d
curl --fail http://127.0.0.1:3000/health
```

## Rollback

```bash
git checkout VERSION_O_COMMIT_ANTERIOR
docker compose -f compose.yaml -f compose.prod.yaml up --build -d
curl --fail http://127.0.0.1:3000/health
```

Un rollback entre 0.3.x y 0.4.x no conserva compatibilidad de mapas Redis.

## PII en logs

1. Detén nuevos workflows sin borrar evidencia técnica.
2. Restringe acceso a logs y registra hora, versión y componentes afectados.
3. No pegues el contenido en tickets o chats.
4. Identifica si provino de API, Caddy, n8n, APM o proveedor LLM.
5. Corrige, añade una prueba de regresión y rota secretos si pudieron exponerse.
6. Sigue el procedimiento legal y contractual aplicable antes de reanudar.
