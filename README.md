# Dice Five: Board Game Log

Dice Five is a comprehensive, local-first web application designed for board game enthusiasts to track their collections, log their gaming sessions, and generate insightful statistics about their family and friends' tabletop adventures.

![Statistics Dashboard Preview](https://via.placeholder.com/800x400?text=Dice+Five+Statistics+Dashboard)

## ✨ Features

- **Game Collection Manager**: Maintain a detailed catalog of your board games, including cover images, playtime, player counts, and a BGG (BoardGameGeek) style complexity rating.
- **Player Management**: Add and manage profiles for everyone in your gaming circle. Classify them by groups (e.g., Family, Friend) and attach custom avatars/profile pictures.
- **Session Logging**: A streamlined interface to record who played what, when, and what they scored. Supports identical tie-breakers (Joint 1st Place) natively. 
- **Deep Statistics Dashboard**:
  - Automatically calculates player win rates, total plays, and high scores.
  - Highlights the **Top Player** (most wins) for each of your "Most Played" games.
  - Generates comprehensive overall collection analytics.
- **Data Persistence**: Persists your collection, players, play logs, and stories in `data/db.json` via a unified Express backend (`server.js`), with atomic writes, optimistic concurrency checks (`revision`), and automatic rolling backups in `data/backups/`.

## 🛠️ Technology Stack

- **Framework**: React 19 + TypeScript
- **Build Tool**: Vite
- **Styling**: Tailwind CSS v4 + `clsx` / `tailwind-merge`
- **State Management**: Zustand (with custom JSON persistence middleware)
- **Icons**: Lucide React
- **Date Handling**: date-fns

## 🚀 Getting Started

### Prerequisites
Make sure you have [Node.js](https://nodejs.org/) (version 18+ recommended) installed on your machine.

### Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd boardgame-log
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Open your browser and navigate to the address shown in your terminal (typically `http://localhost:5173`).

### 🐳 Running with Docker

The easiest way to run the application in a production-like environment with persistent storage:

1. Build and start the container using Docker Compose:
   ```bash
   docker compose up -d
   ```

2. Access the application at `http://localhost:3000`.

3. **Data Persistence**:
   - The `./data` directory is mounted to `/app/data` in the container, storing `db.json`, `uploads/`, and rolling `backups/`.

---

## 💾 How Data is Saved
All reads, writes, image uploads, and BGG lookups are handled by `server.js` (proxied automatically by Vite in development via `npm run dev`).

- **Atomic writes & backups**: Every save writes to a temporary file before atomically renaming to `data/db.json`, while retaining the last 30 snapshots in `data/backups/`.
- **Conflict protection**: Each save carries an expected `revision`. If another tab/device modified the file in the meantime, the server responds with `409 Conflict` and the UI lets you reload or force-save instead of silently overwriting newer data.
- **Orphan upload cleanup**: Run `npm run cleanup-uploads` to inspect unreferenced files in `data/uploads/`, or `npm run cleanup-uploads -- --delete` to remove them.

## 🤝 Contributing
Feel free to open issues or submit pull requests. If you're adding new features that modify the global state, ensure you update the interfaces within `src/store/useBoardGameStore.ts`.
