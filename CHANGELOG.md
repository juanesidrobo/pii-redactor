# Changelog

## 0.4.0-beta.1

### Added

- API keys por cliente con aislamiento de mapas, idempotencia y rate limits.
- Rotación sin interrupción mediante dos claves simultáneas por cliente.
- Readiness de Redis en `/health` y liveness en `/live`.
- Pruebas adversariales de seguridad e integración con Redis real.
- CI con pruebas, auditoría, escaneo de secretos, Trivy y build Docker.

### Security

- Idempotencia reservada y completada atómicamente en Redis.
- Restore invalida la respuesta idempotente asociada al mapa consumido.
- Restore rechaza placeholders restaurables duplicados antes de consumir el mapa.
- El nodo n8n exige HTTPS excepto para localhost y no sigue redirecciones.
- Los errores del nodo y de la API no devuelven mensajes internos ni inputs.
- Docker publica la API solo en loopback y aplica límites y privilegios mínimos.

### Changed

- El límite HTTP predeterminado baja de 1 MB a 256 KB.
- El límite de texto predeterminado de la API es 250.000 caracteres.
- Los datos Redis se separan por cliente.
- La API y el entorno de desarrollo requieren Node.js 22 LTS o posterior.

### Migration

- `API_KEY` continúa disponible para una migración de un solo cliente.
- Para varios clientes debe usarse `API_KEYS_JSON`.
- Los mapas creados por 0.3.x no son restaurables después de actualizar. Espera
  a que termine el TTL antes del despliegue o acepta que esos ciclos fallen.

## 0.3.2

- Correcciones de correos seguidos por puntuación y falsos positivos telefónicos.
- Corpus de 159 casos y contratos PHONE, MIX y CARD.

## 0.3.1

- El nodo n8n dejó de copiar el input original a su salida.
