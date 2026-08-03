# Errores de la API

| HTTP | Error | Acción |
| ---: | --- | --- |
| 400 | `invalid_json` | Corregir el JSON enviado. |
| 400 | `invalid_request` | Corregir tipos, país o longitud de texto. |
| 400 | `invalid_request_id` | Usar el UUID devuelto por Redact. |
| 400 | `invalid_idempotency_key` | Usar 1-128 caracteres alfanuméricos, `.`, `_`, `:` o `-`. |
| 400 | `duplicate_placeholder` | Descartar la respuesta LLM y repetir el ciclo sin duplicar placeholders. |
| 401 | `unauthorized` | Revisar la credencial asignada al cliente. |
| 404 | `mapping_not_found_or_expired` | Reiniciar el ciclo desde Redact. |
| 409 | `idempotency_key_reused` | No reutilizar una clave para otro payload. |
| 409 | `idempotency_request_in_progress` | Reintentar con backoff usando la misma clave. |
| 413 | `payload_too_large` | Reducir el payload. |
| 429 | `rate_limit_exceeded` | Reintentar con backoff y jitter. |
| 500 | `internal_error` | Reintento limitado y alerta operativa. |
| 503 | `/health` devuelve `unavailable` | Revisar Redis y la red interna. |

Nunca reintentes Restore ciegamente. Un Restore correcto consume el mapa y un
segundo intento responderá `404`.
