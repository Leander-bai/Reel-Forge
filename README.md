# ReelForge

> AI-powered video editing — teach your style, sequence your clips, produce your reel.

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-2.5_Flash-4285F4?logo=google&logoColor=white)](https://deepmind.google/technologies/gemini/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

ReelForge is a full-stack AI film editing platform. Upload a reference video and the AI learns your personal editing style — pacing, captions, transitions, and narrative structure. Then upload your raw clips, and ReelForge automatically sequences them, writes captions, applies color grades, and renders a polished portrait MP4 — all powered by Google Gemini and FFmpeg.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [AI Agent System](#ai-agent-system)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Variables](#environment-variables)
  - [Running the App](#running-the-app)
- [Mobile App](#mobile-app)
- [API Reference](#api-reference)
- [Database Schema](#database-schema)
- [Video Processing Details](#video-processing-details)
- [Contributing](#contributing)
- [License](#license)

---

## Features

- **Style Learning** — Upload any previously edited video. The AI extracts your pacing, caption style, transition preferences, tone, and narrative sequencing logic into a reusable style template.
- **AI Sequencing** — After each clip upload, the AI re-orders all shots and assigns per-clip speed (0.25x–2.0x), color grade, captions, trim points, and sub-clip ranges.
- **User-Editable Captions** — Every AI-generated caption is fully editable inline. Choose from 8 animation styles (`static`, `fade`, `typewriter`, `pop`, `bold`, `highlight`, `mixed`, `glow`) and 3 sizes, or disable captions per shot.
- **Sub-clip Selection** — Pick one or more time ranges within each clip using a draggable timeline. Each segment gets its own independent playback speed.
- **Background Music** — Upload an audio track per project, set mix volume (0–100%), and optionally mute original clip audio. Full FFmpeg audio mixing in the final export.
- **One-Click Export** — Smart trimming, per-segment speed control, 5 color presets, 8 caption animations, real xfade transitions — all rendered as a portrait 1080×1920 MP4.
- **Automatic Quality Review** — A dedicated AI review agent scores the edit (0–100) across caption quality, sequence flow, transitions, and style consistency, then auto-applies improvements.
- **Cross-Platform** — Full web experience plus an Expo / React Native mobile app with native iOS camera support (Cinematic, Slo-mo, and more).

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Web Frontend | React 18 + Vite + TypeScript + Tailwind CSS + shadcn/ui |
| Mobile | Expo / React Native + React Navigation |
| Backend | Express.js + TypeScript |
| Database | PostgreSQL + Drizzle ORM |
| AI | Google Gemini (`gemini-2.5-flash`) |
| Video Processing | FFmpeg |
| State Management | TanStack Query v5 |
| Form Handling | React Hook Form + Zod |
| Routing | Wouter (web) / React Navigation (mobile) |

---

## Project Structure

```
reelforge/
├── client/                   # Web frontend (React + Vite)
│   └── src/
│       ├── App.tsx            # Root router
│       ├── pages/
│       │   ├── home.tsx       # Project & style template dashboard
│       │   └── editor.tsx     # Shot upload, AI editor, export
│       └── components/
│           ├── shot-card.tsx  # Sub-clip editor + caption editor
│           └── timeline-editor.tsx
├── server/                   # Backend (Express)
│   ├── index.ts               # Server entry point
│   ├── routes.ts              # All API routes
│   ├── gemini.ts              # AI agent implementations
│   ├── video-producer.ts      # FFmpeg rendering pipeline
│   └── storage.ts             # Database CRUD (Drizzle)
├── shared/
│   └── schema.ts              # DB models, Zod schemas, shared types
├── migrations/                # SQL migration files
├── mobile/                    # Expo / React Native app
│   ├── App.tsx
│   └── src/
│       ├── screens/
│       │   ├── HomeScreen.tsx
│       │   └── EditorScreen.tsx
│       └── components/
│           └── CameraCapture.tsx
└── uploads/                   # Local file storage (git-ignored)
```

---

## AI Agent System

ReelForge uses a four-agent pipeline, all powered by Google Gemini:

### Agent 1 — Style Analyzer
Analyzes a reference video to extract:
- **Pacing** (cut rhythm and timing)
- **Caption format** (style, placement, density)
- **Transition style** (cut, dissolve, whip-pan, etc.)
- **Tone** (cinematic, vlog, documentary, etc.)
- **Sequencing style** (narrative arc logic)

Results are saved as a reusable style template that can be applied to any future project.

### Agent 2 — Sequencing & Editing Decisions
Triggered automatically after every clip upload:
1. Analyzes clip content, mood, and quality
2. Re-orders all project shots into the optimal narrative sequence
3. Assigns per-shot values: caption text, speed factor, color grade, trim start/end, caption animation style, and sub-clip time ranges
4. Incorporates the project's genre, mood, and any active style template

### Agent 3 — Video Production (FFmpeg Pipeline)
The rendering engine that processes the final export:
- **Smart trimming** — removes dead air from clip start/end
- **Sub-clip extraction** — each selected time range gets its own speed and is concatenated per shot before merging into the final timeline
- **Speed control** — `setpts` filter for video + `atempo` for audio sync
- **Color grading** — `warm` · `cool` · `cinematic` · `vibrant` · `desaturated`
- **Caption animations** — `static` · `fade` · `typewriter` · `pop` · `bold` · `highlight` · `mixed` · `glow`
- **Background music** — `amix` with configurable volume; original audio mute via `apad`
- **Transitions** — xfade dissolve / fade (0.5s crossfade)
- **Output** — 1080×1920 portrait MP4, 30fps, yuv420p

### Agent 4 — Edit Quality Reviewer
After sequencing, this agent scores the full edit across five dimensions:
- Caption quality
- Sequence flow
- Transition quality
- Style consistency
- Pacing

It then auto-applies fixes: rewriting captions, adjusting shot order, correcting speed factors, and updating color grades. Supports multiple review rounds with iteration tracking.

---

## Getting Started

### Prerequisites

- **Node.js** v20 or higher
- **npm** v9 or higher
- **PostgreSQL** v14 or higher
- **FFmpeg** installed and available on `$PATH`
- A **Google Gemini API key** (Gemini 2.5 Flash access required)

Verify FFmpeg is installed:
```bash
ffmpeg -version
```

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/your-username/reelforge.git
   cd reelforge
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up the database**

   Create a PostgreSQL database, then run migrations:
   ```bash
   npm run db:push
   ```

### Environment Variables

Create a `.env` file in the project root with the following variables:

```env
# Database
DATABASE_URL=postgresql://user:password@localhost:5432/reelforge

# Google Gemini AI
AI_INTEGRATIONS_GEMINI_API_KEY=your_gemini_api_key
AI_INTEGRATIONS_GEMINI_BASE_URL=https://generativelanguage.googleapis.com
```

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `AI_INTEGRATIONS_GEMINI_API_KEY` | Google Gemini API key |
| `AI_INTEGRATIONS_GEMINI_BASE_URL` | Gemini API base URL |

### Running the App

**Development** (starts both Express backend and Vite frontend on the same port):
```bash
npm run dev
```

Open [http://localhost:5000](http://localhost:5000) in your browser.

---

## Mobile App

The Expo / React Native app is located in the `mobile/` directory.

**Start the development server:**
```bash
cd mobile
npx expo start --tunnel
```

Scan the QR code with the **Expo Go** app on your iOS or Android device.

**Key mobile features:**
- Browse and manage projects
- Upload shots directly from the camera roll
- Capture new footage with native iOS camera (Cinematic mode, Slo-mo support)
- View AI-generated shot sequences and edit status

---

## API Reference

All endpoints are prefixed with `/api`.

### Style Templates

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/style-templates` | List all style templates |
| `GET` | `/api/style-templates/:id` | Get a single style template |
| `POST` | `/api/style-templates` | Upload a reference video and create a style template (multipart: `video`, `title`) |
| `DELETE` | `/api/style-templates/:id` | Delete a style template |

### Projects

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/projects` | List all projects |
| `POST` | `/api/projects` | Create a project (`title`, `description`, `genre`, `mood`, `styleTemplateId`) |
| `GET` | `/api/projects/:id` | Get project with all shots and analyses |
| `PATCH` | `/api/projects/:id/status` | Update project status |
| `DELETE` | `/api/projects/:id` | Delete a project and all its shots |

### Shots

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/projects/:id/shots` | Upload a shot video (multipart: `video`, optional `duration`) |
| `GET` | `/api/shots/:id` | Get a single shot with its analysis |
| `DELETE` | `/api/shots/:id` | Delete a shot |

### Shot Analyses

| Method | Path | Description |
|--------|------|-------------|
| `PATCH` | `/api/shot-analyses/:shotId` | Update caption, captionStyle, captionSize, speedFactor, colorGrade, clipVolume |
| `PATCH` | `/api/shot-analyses/:id/subclips` | Save sub-clip time ranges (`subClips: [{start, end, speedFactor}]`) |

### Production

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/projects/:id/finalize` | Render the final video with all shots and settings |
| `POST` | `/api/projects/:id/music` | Upload background music (multipart: `audio`) |
| `PATCH` | `/api/projects/:id/music` | Set `musicVolume` (0–1) and `muteOriginalAudio` (boolean) |
| `DELETE` | `/api/projects/:id/music` | Remove background music from project |

### Reviews

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/projects/:id/reviews` | List all review rounds for a project |
| `POST` | `/api/projects/:id/reviews` | Trigger a new AI quality review |
| `GET` | `/api/projects/:id/reviews/latest` | Get the most recent review |

### Files

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/uploads/:filename` | Serve an uploaded file (video, audio, or final export) |

---

## Database Schema

### `style_templates`
| Column | Type | Description |
|--------|------|-------------|
| `id` | serial | Primary key |
| `title` | text | Template display name |
| `source_file_name` | text | Original uploaded video filename |
| `status` | text | `analyzing` · `ready` · `error` |
| `pacing` | text | AI-extracted pacing description |
| `caption_format` | text | AI-extracted caption format |
| `transition_style` | text | AI-extracted transition preference |
| `text_placement` | text | Caption placement preference |
| `tone` | text | Overall editorial tone |
| `sequencing_style` | text | Narrative sequencing approach |

### `projects`
| Column | Type | Description |
|--------|------|-------------|
| `id` | serial | Primary key |
| `title` | text | Project name |
| `genre` | text | Film genre (drama, documentary, etc.) |
| `mood` | text | Target mood (neutral, intense, etc.) |
| `style_template_id` | integer | FK → style_templates |
| `status` | text | `recording` · `editing` · `producing` · `complete` · `error` |
| `final_video_file_name` | text | Rendered output filename |
| `music_file_name` | text | Background audio filename |
| `music_volume` | real | 0.0–1.0 |
| `mute_original_audio` | boolean | Mute all clip audio |

### `shots`
| Column | Type | Description |
|--------|------|-------------|
| `id` | serial | Primary key |
| `project_id` | integer | FK → projects (cascade delete) |
| `order_index` | integer | Upload order |
| `file_name` | text | Uploaded video filename |
| `duration` | real | Clip duration in seconds |
| `status` | text | `uploading` · `analyzing` · `ready` · `error` |

### `shot_analyses`
| Column | Type | Description |
|--------|------|-------------|
| `id` | serial | Primary key |
| `shot_id` | integer | FK → shots (cascade delete) |
| `caption` | text | AI-generated caption text (max 50 chars) |
| `caption_style` | text | `static` · `fade` · `typewriter` · `pop` · `bold` · `highlight` · `mixed` · `glow` |
| `caption_size` | text | `small` · `normal` · `large` |
| `speed_factor` | real | Playback speed (0.25–2.0) |
| `color_grade` | text | `warm` · `cool` · `cinematic` · `vibrant` · `desaturated` · `none` |
| `trim_start` | real | Seconds to trim from clip start |
| `trim_end` | real | Seconds to trim from clip end |
| `suggested_order` | integer | AI-recommended position in sequence |
| `sub_clips` | jsonb | Array of `{start, end, speedFactor}` objects |
| `quality_score` | real | AI quality score (0.0–1.0) |

### `edit_reviews`
| Column | Type | Description |
|--------|------|-------------|
| `id` | serial | Primary key |
| `project_id` | integer | FK → projects (cascade delete) |
| `round` | integer | Review iteration number |
| `overall_score` | real | Edit quality score (0–100) |
| `caption_quality` | text | Caption assessment |
| `sequence_quality` | text | Sequencing assessment |
| `transition_quality` | text | Transition assessment |
| `style_consistency` | text | Style consistency assessment |
| `pacing_notes` | text | Pacing feedback |
| `improvements` | text | Summary of applied improvements |
| `shot_fixes` | jsonb | Per-shot correction details |

#### SubClip Type (`shot_analyses.sub_clips`)

```ts
type SubClip = {
  start: number;       // seconds from clip start
  end: number;         // seconds from clip start (must be > start)
  speedFactor: number; // 0.25 – 2.0
}
```

---

## Video Processing Details

### File Size Strategy

| File Size | Strategy |
|-----------|----------|
| ≤ 4 MB | Full base64 sent inline to Gemini |
| > 4 MB | FFmpeg frame extraction (6 frames for shots, 12 for style analysis) |

### Supported Upload Formats

| Media | Formats | Size Limit |
|-------|---------|------------|
| Video | Any FFmpeg-compatible format (`.mp4`, `.mov`, `.webm`, etc.) | 100 MB |
| Audio | `.mp3`, `.aac`, `.m4a` | 50 MB |

### Output Specification

| Property | Value |
|----------|-------|
| Resolution | 1080 × 1920 (portrait) |
| Frame rate | 30fps |
| Pixel format | yuv420p |
| Container | MP4 |
| Transitions | xfade dissolve (0.5s) |

---

## Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create a feature branch:
   ```bash
   git checkout -b feature/your-feature-name
   ```
3. Make your changes and commit:
   ```bash
   git commit -m "feat: add your feature"
   ```
4. Push to your fork:
   ```bash
   git push origin feature/your-feature-name
   ```
5. Open a Pull Request against the `main` branch

### Commit Message Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` — new feature
- `fix:` — bug fix
- `docs:` — documentation changes
- `refactor:` — code restructuring without behavior change
- `chore:` — maintenance tasks

---

## License

This project is licensed under the [MIT License](LICENSE).

---

<p align="center">Built with React, Express, PostgreSQL, Google Gemini, and FFmpeg.</p>
