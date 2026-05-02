# Strickland Bot
## Advanced UFC Fight Prediction & Analysis System

Strickland Bot is an advanced UFC fight prediction system using GPT 5.5 and Opus 4.7 with nano-gpt, real-time odds integration, and comprehensive statistical analysis to provide accurate fight predictions and betting insights.

## Overview

### Key Features
- Real-time fight predictions
- Live betting odds integration
- Comprehensive fighter statistics
- Detailed statistical analysis

## Setup

### Runtime
- Bun
- Default port: `3088`
- Docker Compose service: `strickland-bot`

### Local Commands
```bash
bun install
bun start
bun run dev
bun run deploy-commands
```

### Docker
```bash
docker compose up -d --build
```

The Compose setup reads `.env`, maps host port `3088` to container port `3088`, stores the SQLite database under `./data`, and keeps cached event assets under `./cache`.
