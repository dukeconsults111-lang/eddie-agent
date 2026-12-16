# Eddie — personal AI agent

Eddie is a mobile-first personal AI agent with an animated character, onboarding, memory, roles, web research, news, daily reports, tasks and a developer knowledge box.

## Run locally

```bash
npm install
npm start
```

Open http://localhost:4173. Data is saved in `data/db.json`.

## Deploy on Vercel

The app runs as one Vercel Function (`server.js`) with all routes handled by it. Static files are in `public/`.

Production data is saved in a private Vercel Blob store (`eddie/db.json`). Connect a private Blob store to the project and Vercel adds the needed environment variables automatically.

Optional environment variables:

- `OPENAI_API_KEY` or `GROQ_API_KEY` — use your own AI model instead of the free no-key provider.
- `AI_MODEL` — override the model name.
- `ADMIN_EMAILS` — comma-separated emails that get the Developer box. The first user is admin by default.

## Features

- Sign up / log in, onboarding (age group + interests), audience modes.
- Chat with animated Eddie, 18 roles, role switch suggestions.
- Memory and background self-learning after each chat.
- Web research with sources, shared knowledge store (Developer box).
- Matched news feed with pop-up alerts, daily tasks/goals, evening report.

Live: https://eddie-agent.vercel.app
