# ReelForge (CutFlow) - Real-Time AI Film Editor

## Overview
ReelForge (internally CutFlow) is an AI film editing platform with a native mobile app (Expo/React Native) and Express.js backend. The web UI features a vibrant gradient background (pink/cyan/purple mesh), dark glassmorphism cards, and collapsible style template details. Four AI agents handle: (1) style analysis from reference videos, (2) shot sequencing with AI-generated captions + speed/color/trim decisions, (3) ffmpeg-based video production with speed ramps, color grading, smart trimming, real crossfade transitions, and portrait 1080x1920 MP4 output, and (4) edit quality reviewer that deliberates on every edit parameter — auto-applying fixes.

## Architecture
- **Mobile App**: Expo/React Native in `mobile/` — native camera, React Navigation, TanStack Query
- **Backend**: Express.js with TypeScript in `server/`
- **Database**: PostgreSQL via Drizzle ORM
- **AI**: Google Gemini (`gemini-2.5-flash`) via Replit AI Integrations
- **Video**: Native camera (expo-camera) for capture, multer for uploads, ffmpeg for production
- **Camera**: Native iOS camera via ImagePicker (all native modes: Cinematic, Slo-mo, etc.)

## Mobile App (`mobile/`)
- **App.tsx** — Entry point, React Navigation stack (Home → Editor)
- **src/screens/HomeScreen.tsx** — Style templates, project list/create
- **src/screens/EditorScreen.tsx** — Camera capture, shot timeline, finalize, video playback
- **src/components/CameraCapture.tsx** — Native iOS camera launcher (via ImagePicker) + library picker for video upload
- **src/components/ShotCard.tsx** — Shot display with AI analysis, captions, transitions, quality
- **src/components/ReviewPanel.tsx** — Edit quality review display with score bar, category breakdown, applied fixes
- **src/polyfills/url.ts** — URL polyfill for Hermes engine (fixes read-only URL.protocol crash)
- **src/lib/api.ts** — API client targeting backend (fetch, upload, CORS-ready)
- **src/types.ts** — TypeScript types mirroring shared schema
- Run with: `cd mobile && npx expo start --tunnel` (scan QR with Expo Go)

## AI Agent System

### Agent 1: Style Analyzer
- Upload reference video → AI extracts pacing, captions, transitions, tone, sequencing
- Creates reusable style template in DB

### Agent 2: Sequencing + Editing Decisions
- Each shot upload: analyze → resequence ALL shots → generate captions + speed + color grade + trim
- AI decides per-shot: speed factor (0.5x slow-mo to 2.0x timelapse), color grade (warm/cool/cinematic/vibrant/desaturated/none), trim points (cut dead air from start/end)
- Uses style template + project description for narrative flow

### Agent 3: Video Production
- Merges clips in AI order with full editing pipeline:
  - **Smart Trimming**: Cuts dead air from start/end per AI suggestion
  - **Speed Control**: Applies slow-mo (setpts) and audio tempo adjustment (atempo)
  - **Color Grading**: warm (golden), cool (blue), cinematic (desaturated+contrast), vibrant (saturated), desaturated (muted)
  - **Animated Captions**: 8 styles — static (plain text), fade (smooth in/out), typewriter (characters type in), pop (scale burst), bold (UPPERCASE heavy shadow), highlight (golden/yellow accent), mixed (two-line split: bold uppercase + italic serif in gold — like "MEMORY" + "Refresh"), glow (luminous layered glow); 3 sizes — small (32px), normal (42px), large (56px). Uses Liberation Sans Bold + Liberation Serif Bold Italic fonts
  - **Real Transitions**: xfade dissolve/fade between shots (0.5s) when AI suggests them
- Detects orientation (portrait/landscape) + rotation metadata, applies transpose for portrait output
- Output: 1080x1920 portrait MP4, 30fps normalized, yuv420p, faststart

### Agent 4: Edit Quality Reviewer
- Deliberates on the edit after sequencing (auto-triggered for 2+ shots)
- Evaluates: caption quality, sequence flow, transition choices, style consistency, pacing
- Auto-applies fixes: rewrites captions, changes transitions, reorders shots (complete reorder, not partial)
- Multiple review rounds — each round checks if previous feedback was addressed
- Manual trigger via "Review Edit Quality" button in the mobile app
- **Redo deliberation**: When user hits Redo, the agent reviews the previous edit summary, identifies what went wrong, rewrites ALL captions (shorter, punchier), reconsiders sequence, then re-produces
- Scores the edit 0-100% with detailed breakdown by category
- Captions capped at 40 chars, auto-scaled font size to fit 1080px width with 60px padding, positioned at 75% height

## Key Server Files
- `shared/schema.ts` — DB models: styleTemplates, projects, shots, shotAnalyses, editReviews
- `server/routes.ts` — API endpoints + agent triggers
- `server/gemini.ts` — Gemini agents: style analysis, shot analysis, sequencing, edit summary
- `server/video-producer.ts` — ffmpeg video production (merge + captions + portrait)
- `server/storage.ts` — Database CRUD
- `server/index.ts` — Express server with CORS support

## Schema
- `style_templates`: id, title, sourceFileName, status, pacing, captionFormat, transitionStyle, textPlacement, tone, sequencingStyle, rawAnalysis
- `projects`: id, title, description, genre, mood, styleTemplateId (FK), status, editSummary, finalVideoFileName, musicFileName, musicVolume, muteOriginalAudio
- `shots`: id, projectId, orderIndex, fileName, duration, status, thumbnailUrl
- `shot_analyses`: id, shotId, sceneDescription, detectedMood, suggestedTransition, qualityScore, tags, editNotes, suggestedOrder, sequenceReason, caption, speedFactor, colorGrade, trimStart, trimEnd, captionStyle, captionSize, subClips (jsonb — array of {start, end, speedFactor}), clipVolume (real, default 1.0 — per-clip audio level)
- `edit_reviews`: id, projectId, round, overallScore, captionQuality, sequenceQuality, transitionQuality, styleConsistency, pacingNotes, improvements, shotFixes (jsonb), status

## API Endpoints
- `GET/POST /api/style-templates` — List/create style templates
- `GET/POST /api/projects` — List/create projects
- `GET /api/projects/:id` — Project with shots
- `POST /api/projects/:id/shots` — Upload shot (multipart form)
- `POST /api/projects/:id/finalize` — Produce final video
- `GET/POST /api/projects/:id/reviews` — List/trigger edit reviews
- `GET /api/projects/:id/reviews/latest` — Latest review
- `PATCH /api/shot-analyses/:id` — Update caption text, captionStyle, captionSize, clipVolume
- `PATCH /api/projects/:id/shots/reorder` — Batch-update suggestedOrder for shots (timeline drag reorder)
- `PATCH /api/shot-analyses/:id/subclips` — Save sub-clip ranges (start/end/speedFactor per segment)
- `POST /api/projects/:id/music` — Upload background music audio file
- `PATCH /api/projects/:id/music` — Set musicVolume, muteOriginalAudio
- `DELETE /api/projects/:id/music` — Remove background music
- `GET /api/uploads/:filename` — Serve uploaded files
- `DELETE /api/shots/:id`, `DELETE /api/projects/:id` — Delete resources

## Video Size Handling
- Videos ≤ 4MB: full base64 to Gemini
- Videos > 4MB: ffmpeg frame extraction (6 for shots, 12 for style analysis)

## Dependencies (Backend)
- `@google/genai`, `multer`, `drizzle-orm`, `drizzle-zod`, `@tanstack/react-query`

## Dependencies (Mobile — `mobile/package.json`)
- `expo`, `expo-camera`, `expo-video`, `expo-file-system`, `expo-image-picker`
- `@react-navigation/native`, `@react-navigation/native-stack`
- `@tanstack/react-query`, `react-native-safe-area-context`, `react-native-screens`
