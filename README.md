# Easy Alpha

Easy Alpha is an AI-assisted stock screening and research application with a React frontend, Firebase AI Logic integration, and a Python FastAPI backend.

## Repository contents

- `frontend/`: React, TypeScript, Vite, Tailwind CSS, multilingual UI, stock screening, decision reports, chat, and billing views.
- `backend/`: FastAPI routes, authentication, screening, agent workers, and billing services.

## Configuration

The frontend uses `frontend/.env.example` as a configuration template. Copy it to `.env` and configure the Firebase App Check reCAPTCHA Enterprise site key for your web app. The Firebase web app identifiers are currently defined in `frontend/src/lib/firebase.ts`.

Backend service settings are referenced through `app.core.config`. Configure the required service environment variables before starting the server. Do not commit service credentials, private keys, or local environment files.

## Development commands

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

```sh
cd backend
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

The frontend uses `/stock_screener_api` while the backend routes use `/api`; deployment requires an appropriate reverse proxy or equivalent routing configuration.

