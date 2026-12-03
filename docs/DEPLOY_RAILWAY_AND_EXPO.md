# Guía de Despliegue a Producción: Railway (Backend + PostgreSQL) y Expo (Mobile)

Esta guía resume los pasos exactos para desplegar **TrackWise** en producción con migraciones automáticas de Prisma, CORS seguro y conexión desde la app móvil Expo.

---

## Parte 1: Desplegar PostgreSQL y el Backend en Railway

### 1. Crear proyecto y base de datos PostgreSQL
1. Inicia sesión en [Railway](https://railway.com) y haz clic en **New Project**.
2. Selecciona **Add a Database -> PostgreSQL**.
3. Espera a que el servicio `Postgres` esté en estado **Online**; Railway generará automáticamente la variable `DATABASE_URL`.

### 2. Conectar el servicio Backend (`/backend`)
1. Dentro del mismo proyecto, haz clic en **+ New -> GitHub Repo** y selecciona tu repositorio `TrackWise`.
2. Abre **Settings -> Source -> Root Directory** y establece:
   ```text
   /backend
   ```
3. Railway detectará automáticamente `backend/Dockerfile` y `backend/railway.json`:
   - Build multi-stage sobre `node:22-bookworm-slim` con usuario no-root (`trackwise`).
   - Al iniciar el contenedor, `docker-entrypoint.sh` valida `DATABASE_URL`, ejecuta `npx --no-install prisma migrate deploy` y luego levanta `node dist/main.js`.
   - El healthcheck automático apunta a `GET /health` (timeout 60s).

### 3. Configurar Variables de Entorno en Railway (Backend -> Variables)
Agrega las siguientes variables en el servicio Backend:

| Variable | Valor recomendado en producción |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `CORS_ORIGIN` | `https://tu-dominio-web.com` *(lista separada por comas; en producción `*` se bloquea automáticamente para navegadores, mientras las apps móviles nativas iOS/Android sin cabecera `Origin` siguen funcionando)* |
| `JWT_ACCESS_SECRET` | Secreto aleatorio >= 32 caracteres (`openssl rand -base64 48`) |
| `JWT_REFRESH_SECRET` | Secreto aleatorio distinto >= 32 caracteres (`openssl rand -base64 48`) |
| `JWT_ACCESS_EXPIRES_IN` | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | `7d` |
| `DEFAULT_PREFERRED_CURRENCY` | `NIO` |
| `DEFAULT_USD_TO_NIO_RATE` | `36.6243` |
| `GEMINI_API_KEY` | Tu clave de Google AI Studio (requerida para respuestas IA reales) |
| `GEMINI_MODEL` | `gemini-2.5-flash` |
| `INBOUND_EMAIL_WEBHOOK_SECRET` | Secreto HMAC-SHA256 aleatorio (opcional hasta conectar reenvío de correos) |

> **Nota sobre `PORT`:** Railway inyecta `PORT` automáticamente y el servidor Fastify lee `process.env.PORT`.

### 4. Generar dominio público y verificar salud
1. En el servicio Backend, ve a **Settings -> Networking -> Generate Domain**.
2. Railway te asignará una URL HTTPS (ej. `https://trackwise-backend-production.up.railway.app`).
3. Verifica que las migraciones y PostgreSQL respondan correctamente:
   ```bash
   curl https://trackwise-backend-production.up.railway.app/health
   ```
   Debes recibir HTTP `200` con `"status": "ok"` y `"checks.database.status": "up"`.

---

## Parte 2: Configurar Variables de Entorno en Expo (`/mobile`)

### 1. Entorno local conectado a Railway (o a tu PC)
1. Copia el archivo de ejemplo en `/mobile`:
   ```bash
   cd mobile
   cp .env.example .env
   ```
2. Edita `mobile/.env` y apunta `EXPO_PUBLIC_API_URL` a tu URL HTTPS de Railway (sin barra `/` final):
   ```env
   EXPO_PUBLIC_API_URL=https://trackwise-backend-production.up.railway.app
   ```
3. Inicia Expo:
   ```bash
   npx expo start
   ```

### 2. Compilación de producción con EAS Build (iOS / Android)
Define la variable pública en tu perfil de producción en `eas.json` o con el CLI de EAS:
```bash
eas env:create --name EXPO_PUBLIC_API_URL --value https://trackwise-backend-production.up.railway.app --environment production --visibility plaintext
```
> **Seguridad:** Nunca coloques `GEMINI_API_KEY` ni secretos JWT en `/mobile/.env`; todas las llamadas a Gemini y la validación de sesiones ocurren exclusivamente en el backend de Railway.
