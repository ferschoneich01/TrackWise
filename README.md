# TrackWise — Finanzas Personales Multimoneda (NIO / USD)

Aplicación móvil minimalista de finanzas personales diseñada para Nicaragua (manejo nativo de Córdobas `C$` y Dólares `US$`), con control de tarjetas de crédito y compras en cuotas, simulador de escenarios de compra y asesoría financiera impulsada por IA.

## Estructura del Monorepo

```text
TrackWise/
├── backend/                 # API REST independiente (Node.js + TypeScript + Fastify + Prisma + Clean Architecture)
├── mobile/                  # App móvil (React Native + Expo Router + TypeScript + Zustand + TanStack Query)
├── docs/                    # Guías de arquitectura y despliegue (Railway + Expo)
├── docker-compose.yml       # Orquestación local (PostgreSQL 16 + Backend API)
└── README.md
```

## Inicio Rápido con Docker (Entorno Local)

1. Copia el archivo de variables de entorno de ejemplo si deseas personalizar valores locales:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Levanta PostgreSQL y el servicio de Backend:
   ```bash
   docker compose up --build
   ```
3. Verifica el estado del servicio y la conexión a PostgreSQL:
   ```bash
   curl http://localhost:3000/health
   ```

## Desarrollo Local sin Docker (Solo Backend)

Requisitos: Node.js `>= 22`, PostgreSQL `16+`.

```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

## Despliegue en Railway y Expo

Consulta la guía paso a paso en [docs/DEPLOY_RAILWAY_AND_EXPO.md](./docs/DEPLOY_RAILWAY_AND_EXPO.md) para desplegar PostgreSQL + `/backend` en Railway (con migraciones automáticas de Prisma y CORS seguro para producción) y configurar `EXPO_PUBLIC_API_URL` en `/mobile`.
