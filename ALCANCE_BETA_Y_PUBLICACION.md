# Alcance actual, beta y publicación

Fecha de referencia: 3 de agosto de 2026.

## 1. Estado actual

`pii-redactor` está listo para una beta controlada. Todavía no debe presentarse
como una solución que garantiza anonimización total ni como un producto listo
para procesar cualquier tipo de PII sin supervisión.

Versión actual:

```text
n8n-nodes-pii-redactor@0.4.0-beta.1
```

API administrada:

```text
https://pii-api.pii-redactor.site
```

Flujo esperado:

```text
Webhook -> PII Redactor (Redact) -> LLM -> PII Redactor (Restore)
```

El modelo de producto actual es:

1. El operador mantiene una API central.
2. Cada cliente instala el community node en su n8n.
3. Cada cliente recibe una API key exclusiva.
4. El texto original llega a la API, pero al LLM solo se envía `maskedText`.
5. Redis conserva temporalmente el mapa necesario para Restore.

## 2. Alcance técnico incluido

### PII soportada

- Correos electrónicos.
- Teléfonos internacionales y locales según `phoneCountry`.
- Tarjetas validadas con Luhn.
- IPv4 e IPv6.
- CIDR.
- IBAN.
- Documentos nacionales con contexto explícito para 18 países.

### Plataforma

- API Redact y Restore.
- Mapas temporales en Redis.
- TTL configurable.
- Consumo único durante Restore.
- Idempotencia atómica.
- Aislamiento por cliente.
- Rate limit por cliente y proceso.
- Rotación de claves sin interrupción.
- Nodo y credencial para n8n.
- HTTPS con Caddy.
- Docker Compose endurecido.
- Health y liveness checks.
- Errores estables sin devolver mapas ni valores detectados.

### Seguridad y operación verificadas

- API publicada únicamente en `127.0.0.1:3000` detrás de Caddy.
- Redis sin puerto público.
- Firewall limitado a SSH, HTTP y HTTPS.
- Contenedores sin capabilities y con filesystem read-only.
- Límites de CPU y memoria.
- Caddy elimina headers de sus logs.
- API y proxy no registraron PII sintética durante las pruebas.
- Construcción bloqueada si `npm audit` encuentra vulnerabilidades altas.
- Restore rechaza placeholders restaurables duplicados antes de consumir el mapa.
- Claves y mapas están separados por cliente.

### Calidad verificada

- 56 pruebas automatizadas.
- 159/159 fixtures aprobados.
- 100% de precisión y recall sobre el corpus sintético actual.
- Pruebas contra Redis 7.4 real.
- Pruebas concurrentes de idempotencia.
- Redact y Restore verificados en contenedores y por HTTPS.
- Tarball instalado correctamente en un n8n de prueba.
- Cero vulnerabilidades conocidas en el audit actual.

Estos resultados describen el corpus y entorno actuales. No garantizan el mismo
resultado con todo texto real.

## 3. Alcance no incluido

- Nombres de personas.
- Direcciones postales.
- Organizaciones.
- NER o modelos de IA para detección.
- OCR o procesamiento de archivos.
- Garantía de anonimización completa.
- Rate limit distribuido entre varias réplicas.
- Escalado horizontal.
- Alta disponibilidad multi-región.
- Panel administrativo.
- Alta y baja automática de clientes.
- Facturación.
- SLA comercial.
- Soporte formal 24/7.

No se recomienda ampliar este alcance antes de terminar la beta.

## 4. Limitaciones que se deben comunicar

- La detección es de mejor esfuerzo.
- Los teléfonos locales dependen del país configurado.
- Los documentos nacionales requieren contexto.
- Un placeholder alterado no puede restaurarse.
- Un mapa expirado o consumido no puede recuperarse.
- Reiniciar Redis elimina mapas pendientes.
- n8n puede almacenar el input original en su historial de ejecuciones.
- El cliente debe configurar correctamente retención, pruning y cifrado en n8n.
- La herramienta reduce exposición hacia el LLM, pero no reemplaza controles
  legales, organizacionales o de acceso.

## 5. Cómo crear una clave por cliente

No entregues la misma clave a varios usuarios. Usa un identificador interno que
no contenga correo, nombre completo ni otra PII.

Ejemplos válidos:

```text
beta-001
beta-agencia-a
cliente-soporte-01
```

En la VM, genera una clave:

```bash
openssl rand -hex 32
```

Edita `/opt/pii-redactor/.env` y agrega el cliente al objeto JSON. Mantén el
valor completo en una sola línea y entre comillas simples:

```dotenv
API_KEYS_JSON='{"primary":"CLAVE_ACTUAL","beta-001":"CLAVE_NUEVA_1","beta-002":"CLAVE_NUEVA_2"}'
```

Aplica el cambio sin reiniciar Redis:

```bash
cd /opt/pii-redactor
docker compose -f compose.yaml -f compose.prod.yaml up -d --force-recreate api
curl --fail http://127.0.0.1:3000/health
```

Entrega al usuario únicamente:

- Base URL: `https://pii-api.pii-redactor.site`.
- Su API key individual.
- Versión del nodo que debe instalar.
- Enlace al Quickstart y limitaciones.

Usa un gestor de contraseñas o un enlace secreto de un solo uso. No entregues
claves por tickets públicos, capturas, nombres de nodos o repositorios.

### Rotar una clave

Durante la rotación, el cliente puede tener dos claves:

```dotenv
API_KEYS_JSON='{"beta-001":["CLAVE_ACTUAL","CLAVE_SIGUIENTE"]}'
```

Procedimiento:

1. Añadir la nueva clave como segundo valor.
2. Recrear únicamente la API.
3. Actualizar la credencial en n8n.
4. Verificar Redact y Restore.
5. Eliminar la clave anterior.
6. Recrear nuevamente la API.

### Revocar un cliente

Elimina su entrada de `API_KEYS_JSON` y recrea la API. Sus mapas permanecen en
Redis hasta el TTL, pero ya no podrá consumirlos porque dejó de autenticarse.

## 6. Qué significa probar carga y recuperación en staging

Staging es una instalación separada de producción donde se pueden realizar
pruebas destructivas sin afectar workflows reales.

Las pruebas de carga consisten en enviar tráfico sintético concurrente para
comprobar:

- Latencia bajo el volumen esperado.
- Comportamiento del rate limit.
- Memoria consumida por mapas Redis.
- Recuperación de memoria después del TTL.
- Ausencia de errores 500 bajo carga nominal.

Las pruebas de recuperación consisten en provocar de forma controlada:

- Reinicio de la API.
- Reinicio o caída de Redis.
- Restore después del TTL.
- Despliegue defectuoso y rollback.
- Payloads demasiado grandes.
- Disco o memoria cercanos al límite.

Para una beta pequeña con datos sintéticos no es obligatorio crear staging de
inmediato. Sí debe hacerse antes de aceptar tráfico relevante, prometer
disponibilidad o ejecutar pruebas destructivas. Nunca deben detenerse Redis o
Caddy en producción solo para comprobar recuperación.

## 7. Publicar sin distribuir archivos `.tgz`

Sí: el community node puede publicarse en el registro público de npm. Una vez
publicado, no será necesario enviar el tarball a cada usuario.

El nombre está disponible en npm en la fecha de este documento:

```text
n8n-nodes-pii-redactor
```

Un administrador de n8n self-hosted podrá instalarlo desde:

```text
Settings -> Community Nodes -> Install
```

Nombre a introducir durante la beta:

```text
n8n-nodes-pii-redactor@beta
```

En una instalación manual o queue mode:

```bash
npm install n8n-nodes-pii-redactor@beta
```

Después se reinicia n8n.

Un dist-tag se resuelve al instalar. Si `beta` cambia después, el n8n existente
no se actualiza automáticamente; el administrador debe ejecutar la actualización.

## 8. Dos rutas de publicación

### Ruta A: beta pública no verificada

Es la ruta más rápida para usuarios self-hosted.

Características:

- El paquete es público en npm.
- Los usuarios lo instalan por nombre y no por `.tgz`.
- n8n advierte que es código comunitario no verificado.
- No aparece como nodo verificado en n8n Cloud.
- Los administradores self-hosted deben aceptar el riesgo al instalarlo.

Antes de publicar:

```bash
npm ci
npm test
npm run test:fixtures
npm run metrics
npm run benchmark
npm audit --audit-level=high
npm pack --dry-run
```

Publica la prerelease con el tag `beta`, nunca con `latest`:

```bash
npm login
npm whoami
npm publish --tag beta
```

npm exige 2FA o un mecanismo autorizado de publicación. Verifica después:

```bash
npm view n8n-nodes-pii-redactor version
npm view n8n-nodes-pii-redactor dist-tags
npm view n8n-nodes-pii-redactor versions --json
```

No se puede sobrescribir una versión publicada. Una corrección requiere, por
ejemplo:

```text
0.4.0-beta.2
0.4.0-beta.3
```

No ejecutes todavía `npm publish` si no quieres que el paquete y los diez
archivos incluidos sean públicos permanentemente.

### Ruta B: nodo verificado y visible en n8n

Es la ruta recomendada para una distribución amplia y para n8n Cloud, pero
requiere trabajo adicional.

Desde mayo de 2026, n8n exige que los nodos enviados a verificación se publiquen
desde GitHub Actions con provenance. Las reglas actuales también exigen:

- Repositorio público cuya URL coincida con `package.json`.
- Autor y maintainer consistentes entre npm y GitHub.
- Node escrito en TypeScript.
- Estructura y checks de `@n8n/node-cli`.
- Cero dependencias de runtime.
- Interfaz y documentación del paquete únicamente en inglés.
- Linter y scanner de community packages aprobados.
- Publicación desde `.github/workflows/publish.yml`.
- Envío posterior mediante n8n Creator Portal.

El paquete actual ya cumple el nombre, keyword, declaración `n8n`, licencia MIT
y ausencia de dependencias de runtime. Todavía no cumple completamente la ruta
verificada porque el nodo está en JavaScript, la documentación empaquetada está
en español, el repositorio es privado y el monorepo también contiene la API.

### Recomendación para la ruta verificada

No hagas público el monorepo actual sin decidir si quieres revelar el código de
la API. La separación recomendable es:

```text
Repositorio privado:
pii-redactor-api

Repositorio público:
n8n-nodes-pii-redactor
```

El repositorio público contendría únicamente:

- Nodo n8n.
- Credencial n8n.
- README en inglés.
- Ejemplos de workflow sin secretos.
- Tests del nodo.
- Configuración de `@n8n/node-cli`.
- Workflow de publicación npm con provenance.

Después se publica desde GitHub Actions y se presenta en:

```text
https://creators.n8n.io/nodes
```

Esta separación también permite mantener privada la implementación de la API
mientras el conector distribuido es auditable.

## 9. GitHub Actions: despliegue frente a publicación

El despliegue de la API puede seguir siendo manual mediante:

```bash
deploy-pii
```

No es necesario automatizar producción por cada push.

Sin embargo, `publish.yml` tendría otro propósito: publicar el paquete npm con
provenance. No desplegaría la API ni sustituiría `deploy-pii`. Solo se ejecutaría
al crear un tag de versión y sería necesario para solicitar verificación a n8n.

La publicación con provenance desde npm Trusted Publishing requiere:

- Runner hospedado por GitHub.
- Node 22.14 o posterior.
- npm 11.5.1 o posterior.
- Permiso `id-token: write`.
- Repositorio público para que npm genere provenance pública.
- `repository.url` en `package.json` exactamente igual al repositorio GitHub.

Para la primera beta no verificada puedes publicar manualmente. Si el objetivo
es la verificación, conviene separar primero el repositorio y publicar desde el
workflow correcto desde la primera versión de ese nuevo repositorio.

## 10. Cómo promocionarlo ahora

### Posicionamiento recomendado

Mensaje corto:

```text
Protege datos estructurados antes de enviarlos desde n8n a un LLM y restaura la
respuesta sin exponer el mapa de PII al proveedor del modelo.
```

No uses mensajes como:

```text
Detecta toda la PII.
Garantiza cumplimiento legal.
Anonimización completa.
Cero riesgo de fuga.
```

### Usuario inicial ideal

- Equipos que ya usan n8n y LLMs.
- Automatizaciones de soporte, tickets o formularios.
- Consultores y agencias con workflows controlados.
- Usuarios self-hosted capaces de instalar community nodes.
- Casos con correos, teléfonos, documentos, tarjetas, IP o IBAN.

### Material mínimo para una beta

- Página o README corto explicando el problema.
- Video de dos o tres minutos mostrando Redact, LLM y Restore.
- Workflow de ejemplo sin credenciales.
- Tabla clara de entidades soportadas y no soportadas.
- Quickstart.
- Limitaciones.
- Canal privado para feedback.
- Política de datos y condiciones de la beta.

### Propuesta de beta

```text
Participantes: 3-5
Duración: 1-2 semanas
Precio: gratuito o piloto sin compromiso
Datos: sintéticos o controlados inicialmente
Soporte: directo
Workflows: pocos y conocidos
```

No pidas textos reales con PII en reportes. Solicita versiones anonimizadas,
tipo de entidad, país, formato, versión, resultado esperado y obtenido.

## 11. Qué medir durante la beta

- Mensajes procesados por cliente.
- Latencia percibida.
- Respuestas 4xx, 5xx y 429.
- Restore expirados.
- Placeholders modificados por el LLM.
- Falsos positivos reportados.
- Falsos negativos reportados.
- Errores de configuración de `phoneCountry`.
- Dificultad de instalación y comprensión de la documentación.

No registres textos, valores detectados, mapas ni API keys para obtener estas
métricas.

Cada fallo reproducible debe seguir este proceso:

```text
Reporte anonimizado -> fixture -> test -> corrección -> nueva beta
```

## 12. Criterios para pasar de beta a estable

Publica `0.4.0` y mueve el dist-tag `latest` solo cuando:

- Hayan participado varios usuarios externos.
- La instalación desde npm funcione sin asistencia especial.
- No aparezca PII en logs.
- No existan falsos negativos críticos conocidos sin documentar.
- Los errores TTL y Restore sean comprendidos por los usuarios.
- La rotación y revocación de claves se hayan probado con clientes reales.
- El despliegue y rollback sean repetibles.
- README, Quickstart, Errors y Limitations estén actualizados.
- Exista una política clara de soporte, privacidad y retención.

Publicación estable recomendada:

```text
0.4.0-beta.1 -> 0.4.0-beta.2 -> 0.4.0-rc.1 -> 0.4.0
```

## 13. Prioridad recomendada desde hoy

1. Mantener la API y detectores congelados salvo correcciones.
2. Crear claves distintas para 3-5 participantes.
3. Decidir entre beta npm no verificada o preparar primero el repositorio público.
4. Publicar con `beta`, no con `latest`.
5. Preparar un workflow de ejemplo y un video corto.
6. Ejecutar la beta durante una o dos semanas.
7. Convertir cada fallo en fixture permanente.
8. Evaluar la separación del nodo y la API para solicitar verificación.
9. Revisar aspectos legales antes de aceptar PII real o cobrar.
10. Evaluar NER solo después de aprender de la beta.

## 14. Fuentes oficiales

- n8n, Building community nodes:
  <https://docs.n8n.io/integrations/community-nodes/building-community-nodes/>
- n8n, GUI installation:
  <https://docs.n8n.io/integrations/community-nodes/installation-and-management/gui-installation/>
- n8n, Manual installation:
  <https://docs.n8n.io/integrations/community-nodes/installation-and-management/manual-installation/>
- n8n, Verification guidelines:
  <https://docs.n8n.io/connect/create-nodes/build-your-node/reference/verification-guidelines/>
- n8n Creator Portal:
  <https://creators.n8n.io/nodes>
- npm, publicación de paquetes públicos:
  <https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/>
- npm, dist-tags:
  <https://docs.npmjs.com/adding-dist-tags-to-packages/>
- npm, Trusted Publishing:
  <https://docs.npmjs.com/trusted-publishers/>
