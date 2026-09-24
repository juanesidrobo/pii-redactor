# Runbook de produccion

Procedimiento para reproducir la instalacion actual de PII Redactor en una VM
Ubuntu 24.04, operarla y recuperarla. La configuracion de referencia usa:

- Proyecto en `/opt/pii-redactor`.
- Rama de despliegue `master`.
- Usuario del sistema `deploy`.
- Docker Compose con `compose.yaml` y `compose.prod.yaml`.
- API publicada solo en `127.0.0.1:3000`.
- Redis accesible solo dentro de la red privada de Docker.
- Caddy como terminador TLS en los puertos 80 y 443.
- Una Deploy Key de GitHub de solo lectura.
- `API_KEYS_JSON` para aislar cada cliente.

No copies secretos, valores de `.env`, cuerpos con PII ni logs completos a
tickets, chats o capturas.

## 1. Parametros de la instalacion

Define estos valores antes de comenzar:

```text
VM_IP=IP_PUBLICA_DE_LA_VM
SSH_USER=deploy
SSH_PORT=22
DOMAIN=pii-api.pii-redactor.site
REPOSITORY=juanesidrobo/pii-redactor
BRANCH=master
APP_DIR=/opt/pii-redactor
```

La VM de referencia para la beta tiene Ubuntu 24.04 LTS, 2 vCPU, 4 GB de RAM
y disco SSD. El NSG de Azure debe permitir entrada unicamente a:

```text
22/tcp   SSH, preferiblemente restringido a IPs administrativas
80/tcp   HTTP, necesario para Caddy y la emision inicial del certificado
443/tcp  HTTPS
```

No abras `3000/tcp` ni `6379/tcp` en Azure o UFW. Docker debe vincular la API
exclusivamente a loopback (`127.0.0.1:3000`), nunca a una interfaz publica, y no
debe publicar Redis al host.

## 2. Comprobaciones previas

Antes de configurar Caddy:

1. Asigna una IP publica estatica a la VM.
2. Crea el registro DNS `A` del dominio hacia esa IP.
3. Comprueba desde una red externa que el dominio resuelve la IP correcta.
4. Confirma que Azure permite 80 y 443.

Desde PowerShell:

```powershell
Resolve-DnsName pii-api.pii-redactor.site
Test-NetConnection IP_PUBLICA_DE_LA_VM -Port 22
```

No continues con TLS si el DNS todavia apunta a otra maquina.

## 3. Usuario de despliegue y acceso SSH

Entra con el usuario administrativo creado en Azure. Si `deploy` no existe:

```bash
sudo adduser deploy
sudo usermod -aG sudo deploy
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
sudo install -m 600 -o deploy -g deploy ~/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
```

Abre otra terminal y prueba el acceso antes de cerrar la sesion actual:

```powershell
ssh -i "RUTA_A_LA_CLAVE_PRIVADA" deploy@IP_PUBLICA_DE_LA_VM
```

Si se usa un puerto SSH distinto de 22, anade `-p PUERTO` y abre ese puerto en
el NSG y UFW antes de cambiar `sshd`.

No desactives contrasenas ni acceso root hasta confirmar una segunda conexion
por clave.

## 4. Paquetes base

Como `deploy`:

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y \
  ca-certificates \
  curl \
  debian-archive-keyring \
  debian-keyring \
  fail2ban \
  git \
  gnupg \
  jq \
  nano \
  unattended-upgrades \
  ufw \
  util-linux
```

`util-linux` proporciona `flock`, utilizado por `deploy-pii` para impedir dos
despliegues simultaneos.

Si existe `/var/run/reboot-required`, reinicia antes de continuar y vuelve a
conectarte. Comprueba despues del reinicio que SSH y la version actualizada del
sistema funcionan:

```bash
if [ -f /var/run/reboot-required ]; then sudo reboot; fi
```

## 5. Firewall del sistema

Autoriza SSH antes de activar UFW para no perder acceso:

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

Si SSH no usa el puerto 22, reemplazalo por el puerto real. No uses solamente
el perfil `OpenSSH` sin comprobar que coincide con la configuracion activa.

## 6. Docker Engine y Compose

Instala Docker desde el repositorio oficial:

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | sudo gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null

sudo apt update
sudo apt install -y \
  containerd.io \
  docker-buildx-plugin \
  docker-ce \
  docker-ce-cli \
  docker-compose-plugin

sudo systemctl enable --now docker
sudo usermod -aG docker deploy
```

Sal de SSH y vuelve a entrar para aplicar el grupo. Verifica sin `sudo`:

```bash
docker --version
docker compose version
docker run --rm hello-world
```

Pertenecer al grupo `docker` equivale practicamente a tener privilegios root.
No anadas usuarios que no administren la aplicacion.

## 7. Deploy Key de GitHub

Genera una clave exclusiva para este repositorio como usuario `deploy`:

```bash
install -d -m 700 ~/.ssh
ssh-keygen \
  -t ed25519 \
  -C "pii-redactor-production" \
  -f ~/.ssh/pii_redactor_deploy_key
chmod 600 ~/.ssh/pii_redactor_deploy_key
chmod 644 ~/.ssh/pii_redactor_deploy_key.pub
```

Para despliegue no interactivo, la Deploy Key no debe pedir passphrase. En
GitHub, anade el contenido de la clave publica en:

```text
Repository > Settings > Deploy keys > Add deploy key
Title: pii-redactor production VM
Allow write access: desactivado
```

Configura un alias que obligue a usar esa identidad:

```bash
cat > ~/.ssh/config <<'EOF'
Host github-pii-redactor
    HostName github.com
    User git
    IdentityFile ~/.ssh/pii_redactor_deploy_key
    IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config
```

Obtiene la clave publica de host de GitHub y compara su fingerprint con la
documentacion oficial de GitHub antes de aceptarla. No confies ciegamente en
el resultado de `ssh-keyscan`:

```bash
GITHUB_HOST_FILE="$(mktemp)"
chmod 600 "$GITHUB_HOST_FILE"
ssh-keyscan -t ed25519 github.com > "$GITHUB_HOST_FILE"
ssh-keygen -lf "$GITHUB_HOST_FILE"
```

Despues de verificar el fingerprint:

```bash
cat "$GITHUB_HOST_FILE" >> ~/.ssh/known_hosts
chmod 600 ~/.ssh/known_hosts
rm "$GITHUB_HOST_FILE"
unset GITHUB_HOST_FILE
ssh -T github-pii-redactor
```

GitHub debe indicar que la autenticacion fue correcta y que no proporciona
acceso shell. Ese comando puede terminar con codigo 1 aunque la autenticacion
haya funcionado; valida el mensaje mostrado.

No uses un token personal dentro de la URL remota, `.env` o `deploy-pii`.

## 8. Clonar el repositorio

```bash
sudo mkdir -p /opt/pii-redactor
sudo chown deploy:deploy /opt/pii-redactor
git clone \
  --branch master \
  --single-branch \
  git@github-pii-redactor:juanesidrobo/pii-redactor.git \
  /opt/pii-redactor
cd /opt/pii-redactor
```

Verifica los valores exactos. La rama es `master`, no `main`, y no debe existir
un nivel adicional `/opt/pii-redactor/app`:

```bash
git branch --show-current
git remote get-url origin
git status --short --branch
```

Esperado:

```text
master
git@github-pii-redactor:juanesidrobo/pii-redactor.git
## master...origin/master
```

La VM es un destino de despliegue. No edites, hagas commits ni dejes archivos
sin seguimiento dentro de `/opt/pii-redactor`. `deploy-pii` reemplaza los
archivos versionados con `origin/master` y rechaza modificaciones o archivos
sin seguimiento que Git no ignore. Los unicos artefactos locales esperados son
`.env` y los patrones excluidos tanto por `.gitignore` como por `.dockerignore`.

## 9. Configurar secretos y limites

Crea primero `/opt/pii-redactor/.env` con permisos seguros y editablo despues.
Asi el secreto nunca existe temporalmente en un archivo legible por otros
usuarios:

```bash
cd /opt/pii-redactor
if [[ ! -e .env ]]; then
  install -m 600 /dev/null .env
  nano .env
else
  echo 'AVISO: .env ya existe y no se sobrescribira.' >&2
fi
```

Debe contener una sola configuracion de claves: usa `API_KEYS_JSON` y deja
fuera `API_KEY`. `REDIS_URL` y `PORT` no se configuran aqui porque
`compose.yaml` fija la red interna de Redis y el puerto 3000 de la API.

```dotenv
API_KEYS_JSON={"beta-001":"REEMPLAZAR_CON_64_CARACTERES_HEX_ALEATORIOS"}
PII_TTL_SECONDS=900
DEFAULT_PHONE_COUNTRY=US
RATE_LIMIT_MAX=120
UNAUTHENTICATED_RATE_LIMIT_MAX=30
TRUST_PROXY_HOPS=1
MAX_TEXT_LENGTH=250000
BODY_LIMIT=256kb
```

Genera una clave distinta por cliente:

```bash
openssl rand -hex 32
```

Reglas de `API_KEYS_JSON`:

- Debe estar en una sola linea y ser JSON valido.
- El identificador del cliente debe cumplir `[a-z0-9][a-z0-9_-]{0,62}`.
- Cada clave debe tener entre 32 y 256 caracteres.
- Una clave no puede pertenecer a dos clientes.
- Cada cliente tiene una clave, o temporalmente dos durante una rotacion.
- No configures simultaneamente `API_KEY` y `API_KEYS_JSON`.

Ejemplo multicliente:

```dotenv
API_KEYS_JSON={"beta-001":"REEMPLAZAR_CON_CLAVE_ALEATORIA_1_DE_AL_MENOS_32_CARACTERES","beta-002":"REEMPLAZAR_CON_CLAVE_ALEATORIA_2_DE_AL_MENOS_32_CARACTERES"}
```

Ejemplo durante una rotacion:

```dotenv
API_KEYS_JSON={"beta-001":["REEMPLAZAR_CON_CLAVE_ACTUAL_DE_AL_MENOS_32_CARACTERES","REEMPLAZAR_CON_CLAVE_SIGUIENTE_DE_AL_MENOS_32_CARACTERES"]}
```

Protege el archivo:

```bash
sudo chown deploy:deploy /opt/pii-redactor/.env
chmod 600 /opt/pii-redactor/.env
stat -c '%a %U:%G %n' /opt/pii-redactor/.env
```

Esperado:

```text
600 deploy:deploy /opt/pii-redactor/.env
```

Valida el JSON sin imprimir las claves:

```bash
grep '^API_KEYS_JSON=' .env \
  | cut -d= -f2- \
  | jq -e 'type == "object" and length > 0' >/dev/null
```

No ejecutes `source .env`: Bash puede eliminar las comillas internas del JSON.
No pongas lineas dotenv dentro de `compose.prod.yaml`.

## 10. Validar y arrancar Docker Compose

Los archivos versionados ya contienen la configuracion correcta:

- `compose.yaml` publica `127.0.0.1:3000:3000`.
- Redis no publica puertos al host.
- La red `backend` es interna.
- API y Redis usan filesystem de solo lectura, capacidades eliminadas y limites.
- `compose.prod.yaml` configura rotacion de logs y no contiene secretos.

Valida sin mostrar la configuracion resuelta:

```bash
cd /opt/pii-redactor
docker compose -f compose.yaml -f compose.prod.yaml config --quiet
```

No ejecutes `docker compose ... config` sin `--quiet` en terminales grabadas,
logs o soporte: la salida resuelve e imprime `API_KEYS_JSON`.

Construye, valida la configuracion completa y arranca. El bloque usa
condicionales para que una validacion fallida nunca continue hasta `up`:

```bash
if grep -q '^API_KEY=' .env && grep -q '^API_KEYS_JSON=' .env; then
  echo 'ERROR: elimina API_KEY; produccion debe usar solo API_KEYS_JSON.' >&2
elif docker compose -f compose.yaml -f compose.prod.yaml build --pull api \
  && docker compose -f compose.yaml -f compose.prod.yaml run --rm --no-deps api \
    node -e "const c=require('./src/api/server').loadConfig(); require('./src/detectors/phone').resolvePhoneCountry(c.defaultPhoneCountry)"
then
  docker compose -f compose.yaml -f compose.prod.yaml up -d --remove-orphans \
    && docker compose -f compose.yaml -f compose.prod.yaml ps
else
  echo 'ERROR: validacion fallida; no se arrancara la nueva API.' >&2
fi
```

La validacion intermedia comprueba formato de tenants, longitud y unicidad de
claves, cardinalidad de rotacion y limites antes de sustituir un contenedor
saludable. Espera a que ambos servicios aparezcan como `healthy`.

## 11. Verificacion local y de puertos

```bash
curl --fail --silent --show-error http://127.0.0.1:3000/live
curl --fail --silent --show-error http://127.0.0.1:3000/health
ss -lnt
```

Esperado:

- `/live` y `/health` devuelven estado correcto.
- `127.0.0.1:3000` aparece en escucha.
- No aparece `0.0.0.0:3000` ni `[::]:3000`.
- El host no escucha en `6379`.

Que `docker compose ps` muestre `6379/tcp` para Redis no significa que sea
publico. Solo es un problema si aparece una vinculacion como
`0.0.0.0:6379->6379/tcp` o si `ss -lnt` muestra el puerto en el host.

## 12. Instalar y configurar Caddy

```bash
sudo apt install -y apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | sudo gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
sudo apt update
sudo apt install -y caddy
```

Copia el archivo versionado y reemplaza el dominio de ejemplo:

```bash
cd /opt/pii-redactor
sudo install -m 644 deploy/Caddyfile.example /etc/caddy/Caddyfile
sudo sed -i 's/pii-api\.example\.com/pii-api.pii-redactor.site/' /etc/caddy/Caddyfile
```

El resultado debe ser:

```caddyfile
{
    log default {
        format filter {
            wrap json
            fields {
                request>headers delete
            }
        }
    }
}

pii-api.pii-redactor.site {
    encode zstd gzip

    request_body {
        max_size 1MB
    }

    reverse_proxy 127.0.0.1:3000
}
```

El filtro de logs es obligatorio para evitar registrar `x-api-key` y otros
headers. El limite de Caddy de 1 MB es un tope externo; la API aplica su limite
mas estricto de `BODY_LIMIT=256kb`.

Valida antes de recargar:

```bash
sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
sudo journalctl -u caddy --since "5 minutes ago" --no-pager
```

Prueba desde la VM y desde otra red:

```bash
curl --fail --silent --show-error https://pii-api.pii-redactor.site/health
```

Si Caddy no obtiene el certificado, revisa primero DNS, NSG, UFW, puertos 80/443
y el log de Caddy. No abras el puerto 3000 como solucion.

## 13. Instalar `deploy-pii`

Crea `/usr/local/bin/deploy-pii` con el siguiente contenido. Usa `sudo tee`
para escribir realmente el archivo y conserva `BRANCH="master"`:

```bash
sudo tee /usr/local/bin/deploy-pii >/dev/null <<'DEPLOY_SCRIPT'
#!/usr/bin/env bash

set -Eeuo pipefail

APP_DIR="/opt/pii-redactor"
BRANCH="master"
REMOTE="origin"
DOMAIN="https://pii-api.pii-redactor.site"
LOCK_DIR="$HOME/.cache/pii-redactor"
LOCK_FILE="$LOCK_DIR/deploy.lock"

COMPOSE_FILES=(
  "-f" "compose.yaml"
  "-f" "compose.prod.yaml"
)

log() {
  printf '\n[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

fail() {
  log "ERROR: $*"
  exit 1
}

cd "$APP_DIR" || fail "No existe $APP_DIR"

install -d -m 700 "$LOCK_DIR"
exec 9>"$LOCK_FILE"
flock -n 9 || fail "Ya existe otro despliegue en ejecucion."

command -v git >/dev/null || fail "Git no esta instalado."
command -v docker >/dev/null || fail "Docker no esta instalado."
command -v curl >/dev/null || fail "curl no esta instalado."
docker compose version >/dev/null || fail "Docker Compose no esta disponible."
test -f compose.yaml || fail "No existe compose.yaml."
test -f compose.prod.yaml || fail "No existe compose.prod.yaml."
test -f .env || fail "No existe el archivo .env."
test -r .env || fail "El usuario actual no puede leer .env."
if grep -q '^API_KEY=' .env && grep -q '^API_KEYS_JSON=' .env; then
  fail "Configura solo API_KEYS_JSON; elimina API_KEY."
fi
[[ -z "$(git status --porcelain --untracked-files=all)" ]] \
  || fail "El arbol de trabajo no esta limpio; no se desplegara."

OLD_COMMIT="$(git rev-parse HEAD)"
log "Commit actualmente desplegado: $OLD_COMMIT"

OLD_IMAGE_ID="$(docker compose "${COMPOSE_FILES[@]}" images -q api 2>/dev/null || true)"
ROLLBACK_IMAGE="pii-redactor-api:rollback-${OLD_COMMIT}"
if [[ -n "$OLD_IMAGE_ID" ]]; then
  docker image tag "$OLD_IMAGE_ID" "$ROLLBACK_IMAGE"
fi

log "Descargando cambios de $REMOTE/$BRANCH..."
git fetch --prune "$REMOTE" "$BRANCH"
NEW_COMMIT="$(git rev-parse "$REMOTE/$BRANCH")"
log "Commit remoto disponible: $NEW_COMMIT"

rollback() {
  local exit_code="${1:-1}"
  local rollback_started=false
  local reset_ok=false
  trap - ERR
  set +e
  log "El despliegue fallo. Iniciando rollback a $OLD_COMMIT..."

  if git reset --hard "$OLD_COMMIT" \
    && [[ "$(git rev-parse HEAD 2>/dev/null)" == "$OLD_COMMIT" ]]; then
    reset_ok=true
  else
    log "ALERTA: no se pudo restaurar el commit $OLD_COMMIT."
  fi

  if [[ "$reset_ok" == true ]] \
    && docker compose "${COMPOSE_FILES[@]}" config --quiet; then
    if [[ -n "$OLD_IMAGE_ID" ]] && docker image inspect "$ROLLBACK_IMAGE" >/dev/null 2>&1; then
      if docker image tag "$ROLLBACK_IMAGE" pii-redactor-api:latest; then
        if docker compose "${COMPOSE_FILES[@]}" up -d --no-build --force-recreate api; then
          RUNNING_IMAGE_ID="$(docker inspect --format '{{.Image}}' "$(docker compose "${COMPOSE_FILES[@]}" ps -q api)" 2>/dev/null)"
          if [[ "$RUNNING_IMAGE_ID" == "$OLD_IMAGE_ID" ]]; then
            rollback_started=true
          else
            log "ALERTA: el contenedor no usa la imagen anterior."
          fi
        fi
      fi
    else
      log "No existe una imagen anterior; reconstruyendo el commit de rollback."
      if docker compose "${COMPOSE_FILES[@]}" build api; then
        if docker compose "${COMPOSE_FILES[@]}" up -d --remove-orphans; then
          rollback_started=true
        fi
      fi
    fi

    if [[ "$rollback_started" == true ]]; then
      for attempt in {1..30}; do
        if curl --fail --silent http://127.0.0.1:3000/health >/dev/null; then
          log "Rollback completado. La API anterior volvio a responder."
          exit "$exit_code"
        fi
        sleep 2
      done
    fi
  fi

  log "ALERTA: el rollback no pudo verificarse."
  docker compose "${COMPOSE_FILES[@]}" ps || true
  docker compose "${COMPOSE_FILES[@]}" logs --tail=100 api || true
  exit "$exit_code"
}

trap 'rollback $?' ERR

log "Aplicando codigo de $REMOTE/$BRANCH..."
git reset --hard "$NEW_COMMIT"
git --no-pager log -1 --oneline

log "Validando Docker Compose..."
docker compose "${COMPOSE_FILES[@]}" config --quiet

log "Construyendo imagen actualizada..."
docker compose "${COMPOSE_FILES[@]}" build --pull api

log "Validando configuracion de la aplicacion..."
docker compose "${COMPOSE_FILES[@]}" run --rm --no-deps api \
  node -e "const c=require('./src/api/server').loadConfig(); require('./src/detectors/phone').resolvePhoneCountry(c.defaultPhoneCountry)"

log "Aplicando actualizacion..."
docker compose "${COMPOSE_FILES[@]}" up -d --remove-orphans

LOCAL_OK=false
for attempt in {1..30}; do
  if curl --fail --silent http://127.0.0.1:3000/health >/dev/null; then
    LOCAL_OK=true
    break
  fi
  log "Intento local $attempt/30..."
  sleep 2
done
if [[ "$LOCAL_OK" != true ]]; then
  log "ERROR: la API no respondio localmente."
  rollback 1
fi

HTTPS_OK=false
for attempt in {1..15}; do
  if curl --fail --silent "${DOMAIN}/health" >/dev/null; then
    HTTPS_OK=true
    break
  fi
  log "Intento HTTPS $attempt/15..."
  sleep 2
done
if [[ "$HTTPS_OK" != true ]]; then
  log "ERROR: la API no respondio por HTTPS."
  rollback 1
fi

docker compose "${COMPOSE_FILES[@]}" ps
trap - ERR
if [[ -n "$OLD_IMAGE_ID" ]]; then
  docker image rm "$ROLLBACK_IMAGE" >/dev/null 2>&1 || true
fi
log "Despliegue completado correctamente: $NEW_COMMIT"
DEPLOY_SCRIPT
```

Instala y valida:

```bash
sudo chown root:root /usr/local/bin/deploy-pii
sudo chmod 755 /usr/local/bin/deploy-pii
bash -n /usr/local/bin/deploy-pii
/usr/local/bin/deploy-pii
```

No ejecutes el script con `sudo`: debe usar la Deploy Key, el repositorio y el
grupo Docker del usuario `deploy`.

## 14. Prueba funcional Redact y Restore

No cargues `.env` con `source` y no escribas la clave literalmente en el
historial. Introduce una clave de beta y guardala temporalmente en un archivo
de headers con modo `600`; asi tampoco aparece en los argumentos de `curl`
visibles mediante `ps`:

```bash
read -rsp "API key de prueba: " SMOKE_API_KEY; echo
if (( ${#SMOKE_API_KEY} < 32 || ${#SMOKE_API_KEY} > 256 )) \
  || [[ "$SMOKE_API_KEY" == *$'\n'* || "$SMOKE_API_KEY" == *$'\r'* ]]; then
  echo 'La clave debe tener 32-256 caracteres y no contener saltos de linea.' >&2
  unset SMOKE_API_KEY
  return 1 2>/dev/null || false
fi
SMOKE_HEADER_FILE="$(mktemp)"
chmod 600 "$SMOKE_HEADER_FILE"
trap 'rm -f "$SMOKE_HEADER_FILE"' EXIT
printf 'x-api-key: %s\n' "$SMOKE_API_KEY" > "$SMOKE_HEADER_FILE"

REDACT_RESPONSE="$(curl --fail --silent --show-error \
  -H @"$SMOKE_HEADER_FILE" \
  -X POST 'https://pii-api.pii-redactor.site/v1/redact' \
  -H 'content-type: application/json' \
  -H "x-idempotency-key: deploy-$(date +%s)" \
  --data '{"text":"Contact synthetic.user@example.com at +1 202 555 0123","phoneCountry":"US"}')"

printf '%s' "$REDACT_RESPONSE" \
  | jq -e '.maskedText | contains("{{EMAIL_1}}") and contains("{{PHONE_1}}")' >/dev/null

REQUEST_ID="$(printf '%s' "$REDACT_RESPONSE" | jq -r '.requestId')"
MASKED_TEXT="$(printf '%s' "$REDACT_RESPONSE" | jq -r '.maskedText')"

curl --fail --silent --show-error \
  -H @"$SMOKE_HEADER_FILE" \
  -X POST 'https://pii-api.pii-redactor.site/v1/restore' \
  -H 'content-type: application/json' \
  --data "$(jq -nc --arg requestId "$REQUEST_ID" --arg text "$MASKED_TEXT" '{requestId:$requestId,text:$text}')" \
  | jq -e '.restoredText == "Contact synthetic.user@example.com at +1 202 555 0123"' >/dev/null

rm -f "$SMOKE_HEADER_FILE"
trap - EXIT
unset SMOKE_API_KEY SMOKE_HEADER_FILE REDACT_RESPONSE REQUEST_ID MASKED_TEXT
```

Usa siempre datos sinteticos. Restore consume el mapa; no repitas esa llamada
con el mismo `requestId`.

## 15. Endurecimiento final

Solo despues de probar una segunda conexion SSH por clave, crea un archivo que
se procese antes que la configuracion de `cloud-init`. OpenSSH conserva el
primer valor encontrado para estas opciones, por lo que un archivo `99-*`
puede no anular `/etc/ssh/sshd_config.d/50-cloud-init.conf`:

```bash
sudo tee /etc/ssh/sshd_config.d/00-pii-redactor.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
PubkeyAuthentication yes
EOF
sudo sshd -t
sudo sshd -T | grep -E '^(permitrootlogin|passwordauthentication|pubkeyauthentication) '
sudo systemctl reload ssh
```

La salida efectiva debe incluir `permitrootlogin no`, `passwordauthentication
no` y `pubkeyauthentication yes`. Manteniendo abierta la sesion actual, abre
otra y confirma el acceso. Activa los servicios operativos:

```bash
sudo systemctl enable --now fail2ban
sudo fail2ban-client status
sudo dpkg-reconfigure --priority=low unattended-upgrades
```

Revisa que actualizaciones automaticas o reinicios no ocurran durante pruebas
de Restore con mapas pendientes.

## 16. Checklist de aceptacion

- [ ] DNS apunta a la IP publica estatica correcta.
- [ ] NSG y UFW permiten solo SSH, 80 y 443.
- [ ] SSH por clave funciona para `deploy` y las contrasenas estan desactivadas.
- [ ] La Deploy Key es exclusiva, de solo lectura y autentica sin interaccion.
- [ ] El repositorio esta en `/opt/pii-redactor`, rama `master`.
- [ ] `.env` pertenece a `deploy:deploy`, tiene modo `600` y solo usa `API_KEYS_JSON`.
- [ ] Cada cliente tiene una clave unica.
- [ ] `docker compose ... config --quiet` finaliza correctamente.
- [ ] API y Redis aparecen saludables.
- [ ] Solo `127.0.0.1:3000` esta publicado; Redis no publica puerto.
- [ ] Caddy elimina headers de sus logs.
- [ ] `/health` responde localmente y por HTTPS.
- [ ] La prueba sintetica Redact/Restore funciona.
- [ ] `deploy-pii` usa `master`, tiene sintaxis valida y completa un despliegue.
- [ ] No hay secretos en historial, logs, repositorio o archivos YAML.

## 17. Operacion diaria

Todos estos comandos se ejecutan desde `/opt/pii-redactor`:

```bash
docker compose -f compose.yaml -f compose.prod.yaml ps
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m api
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m redis
curl --fail http://127.0.0.1:3000/live
curl --fail http://127.0.0.1:3000/health
curl --fail https://pii-api.pii-redactor.site/health
docker stats --no-stream
df -h
docker system df
ss -lnt
```

No compartas logs completos sin revisarlos. Aunque la aplicacion evita registrar
valores detectados, n8n, Caddy mal configurado, APM u otros componentes pueden
contener informacion sensible.

## 18. Desplegar una actualizacion

Antes de desplegar:

1. Confirma que CI y pruebas locales aprobaron el commit.
2. Confirma que el commit esta en `origin/master`.
3. Evita el despliegue durante Restore activos o espera al menos el TTL si el
   cambio requiere reiniciar Redis.
4. No modifiques archivos manualmente en la VM.

Ejecuta:

```bash
/usr/local/bin/deploy-pii
```

Verifica:

```bash
cd /opt/pii-redactor
git status --short --branch
git log -1 --oneline
docker compose -f compose.yaml -f compose.prod.yaml ps
curl --fail http://127.0.0.1:3000/health
curl --fail https://pii-api.pii-redactor.site/health
```

El script recrea normalmente solo la API. No uses `docker compose down` para
un despliegue rutinario: detendria Redis y eliminaria todos los mapas pendientes.

## 19. Alta, revocacion y rotacion de clientes

Antes de editar, crea una copia temporal protegida fuera del repositorio:

```bash
ENV_BACKUP="$(mktemp "$HOME/pii-redactor-env.XXXXXX")"
chmod 600 "$ENV_BACKUP"
cp /opt/pii-redactor/.env "$ENV_BACKUP"
```

Si la validacion, recreacion o health check falla, recupera inmediatamente la
configuracion anterior y recrea la API:

```bash
cd /opt/pii-redactor
cp "$ENV_BACKUP" /opt/pii-redactor/.env
chmod 600 /opt/pii-redactor/.env
docker compose -f compose.yaml -f compose.prod.yaml up -d --no-deps --force-recreate api
for attempt in {1..30}; do
  curl --fail --silent http://127.0.0.1:3000/health >/dev/null && break
  sleep 2
done
curl --fail http://127.0.0.1:3000/health
```

Despues de una operacion verificada, elimina la copia y la variable:

```bash
rm -f "$ENV_BACKUP"
unset ENV_BACKUP
```

### Alta

1. Genera una clave distinta con `openssl rand -hex 32`.
2. Anade un tenant nuevo a `API_KEYS_JSON` manteniendo el JSON en una linea.
3. Valida el JSON con `jq` y la configuracion completa con la imagen, sin
   imprimir secretos.
4. Recrea solo la API.
5. Prueba con datos sinteticos y entrega la clave por un canal seguro.

```bash
cd /opt/pii-redactor
wait_local_health() {
  for attempt in {1..30}; do
    curl --fail --silent http://127.0.0.1:3000/health >/dev/null && return 0
    sleep 2
  done
  return 1
}

if grep -q '^API_KEY=' .env && grep -q '^API_KEYS_JSON=' .env; then
  echo 'ERROR: elimina API_KEY; produccion debe usar solo API_KEYS_JSON.' >&2
elif docker compose -f compose.yaml -f compose.prod.yaml config --quiet \
  && docker compose -f compose.yaml -f compose.prod.yaml run --rm --no-deps api \
    node -e "const c=require('./src/api/server').loadConfig(); require('./src/detectors/phone').resolvePhoneCountry(c.defaultPhoneCountry)"
then
  if ! docker compose -f compose.yaml -f compose.prod.yaml up -d --no-deps --force-recreate api \
    || ! wait_local_health
  then
    echo 'ERROR: la nueva configuracion fallo; restaurando .env.' >&2
    cp "$ENV_BACKUP" .env
    chmod 600 .env
    docker compose -f compose.yaml -f compose.prod.yaml up -d --no-deps --force-recreate api
    wait_local_health || echo 'ALERTA: la API anterior tampoco se recupero.' >&2
  fi
else
  echo 'ERROR: validacion fallida; la API actual no fue recreada.' >&2
fi
unset -f wait_local_health
```

### Revocacion

Elimina la entrada o clave comprometida, ejecuta las dos validaciones anteriores
y recrea solo la API. Los mapas ya creados siguen aislados por tenant hasta
consumirse o expirar, pero la clave revocada deja de poder acceder a ellos.

### Rotacion sin corte

1. Configura temporalmente `["CLAVE_ACTUAL","CLAVE_SIGUIENTE"]` para el tenant.
2. Ejecuta ambas validaciones, recrea solo la API y verifica la clave nueva.
3. Actualiza la credencial n8n.
4. Elimina la clave anterior.
5. Recrea solo la API y comprueba que la anterior devuelve 401.

Nunca asignes la misma clave a dos tenants ni dejes permanentemente dos claves.

## 20. Diagnostico y recuperacion

### Caddy devuelve 502

1. Prueba `/live` y `/health` en `127.0.0.1:3000`.
2. Revisa `docker compose ps` y los logs recientes de API y Redis.
3. Si `/live` funciona pero `/health` falla, diagnostica Redis.
4. Si ambos funcionan localmente, revisa Caddy y su configuracion.

```bash
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m api
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m redis
sudo journalctl -u caddy --since "30 minutes ago" --no-pager
sudo caddy validate --config /etc/caddy/Caddyfile
```

### Redis no responde

```bash
docker compose -f compose.yaml -f compose.prod.yaml exec redis redis-cli ping
docker compose -f compose.yaml -f compose.prod.yaml exec redis redis-cli INFO memory
```

Reinicia Redis solo como ultimo recurso:

```bash
docker compose -f compose.yaml -f compose.prod.yaml restart redis
```

Redis es efimero. Reiniciarlo, recrearlo o ejecutar `docker compose down`
elimina los mapas pendientes. Los workflows afectados deben empezar de nuevo
desde Redact.

### Rollback manual

`deploy-pii` intenta rollback automaticamente si falla el build o los health
checks. Si no puede recuperarse:

```bash
cd /opt/pii-redactor
git fetch --prune origin master
git reset --hard COMMIT_ANTERIOR_APROBADO
docker compose -f compose.yaml -f compose.prod.yaml config --quiet
docker compose -f compose.yaml -f compose.prod.yaml build api
docker compose -f compose.yaml -f compose.prod.yaml up -d --remove-orphans
curl --fail http://127.0.0.1:3000/health
curl --fail https://pii-api.pii-redactor.site/health
```

No reinicies Redis durante el rollback salvo que la version cambie el formato
de los mapas y se haya aceptado perderlos. Un rollback entre 0.3.x y 0.4.x no
conserva compatibilidad de mapas.

### Disco lleno

```bash
df -h
docker system df
docker compose -f compose.yaml -f compose.prod.yaml logs --tail=100 api
```

Los logs Docker ya rotan por tamano. Antes de limpiar imagenes, identifica que
ocupa espacio. No uses comandos globales de borrado sin revisar su alcance.

### Posible PII o secreto en logs

1. Deten nuevos workflows sin borrar evidencia tecnica.
2. Restringe inmediatamente el acceso a los logs.
3. Registra hora, version y componentes afectados sin copiar el contenido.
4. Identifica si provino de API, Caddy, n8n, APM o proveedor LLM.
5. Rota las claves que pudieron exponerse.
6. Corrige la causa y anade una prueba de regresion.
7. Aplica el procedimiento legal y contractual antes de reanudar.

## 21. Arquitectura esperada

```text
Internet
   |
   | HTTPS :443
   v
Caddy
   |
   | HTTP 127.0.0.1:3000
   v
PII Redactor API
   |
   | red privada interna de Docker
   v
Redis :6379
```

Flujo de actualizacion:

```text
Repositorio local -> git push origin master -> Deploy Key en la VM
                  -> /usr/local/bin/deploy-pii -> health local y HTTPS
```
