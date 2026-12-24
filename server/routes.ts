import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { analyzeVideoShot, analyzeEditingStyle, resequenceAllShots, generateEditSummary, deliberateOnEdit, deliberateForRedo, type VideoAnalysisResult } from "./gemini";
import { produceVideo } from "./video-producer";
import { insertProjectSchema, type InsertShotAnalysis } from "@shared/schema";
import { z } from "zod";
import multer from "multer";
import path from "path";
import fs from "fs";

const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, uniqueSuffix + path.extname(file.originalname || ".webm"));
    },
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
});

const ALLOWED_AUDIO_MIME = new Set(["audio/mpeg", "audio/mp3", "audio/aac", "audio/m4a", "audio/x-m4a", "audio/mp4"]);
const ALLOWED_AUDIO_EXT = new Set([".mp3", ".aac", ".m4a", ".mp4"]);

const uploadAudio = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, uniqueSuffix + path.extname(file.originalname || ".mp3"));
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (ALLOWED_AUDIO_MIME.has(file.mimetype) || ALLOWED_AUDIO_EXT.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only MP3, AAC, or M4A audio files are allowed"));
    }
  },
});

async function applyReviewFixes(
  reviewResult: { reorderedSequence: number[] | null; shotFixes: { shotId: number; issue: string; fixedCaption?: string; fixedTransition?: string; fixedSpeed?: number; fixedColorGrade?: string; fixedTrimStart?: number; fixedTrimEnd?: number; fixedCaptionStyle?: string; fixedCaptionSize?: string }[] },
  readyShotIds: number[]
): Promise<number> {
  let fixCount = 0;

  if (reviewResult.reorderedSequence && reviewResult.reorderedSequence.length === readyShotIds.length) {
    const allValid = reviewResult.reorderedSequence.every(id => readyShotIds.includes(id));
    const uniqueIds = new Set(reviewResult.reorderedSequence);
    if (allValid && uniqueIds.size === reviewResult.reorderedSequence.length) {
      for (let i = 0; i < reviewResult.reorderedSequence.length; i++) {
        const shotId = reviewResult.reorderedSequence[i];
        await storage.updateShotAnalysis(shotId, { suggestedOrder: i + 1 });
      }
      console.log(`[Review Agent] Applied complete reorder: ${reviewResult.reorderedSequence.map((id, i) => `Shot${id}→#${i + 1}`).join(", ")}`);
      fixCount += reviewResult.reorderedSequence.length;
    } else {
      console.log(`[Review Agent] Skipped invalid reorder (missing/duplicate shot IDs)`);
    }
  }

  for (const fix of reviewResult.shotFixes) {
    const updateData: Record<string, any> = {};
    if (fix.fixedCaption) {
      let caption = fix.fixedCaption.trim();
      const words = caption.split(/\s+/);
      if (words.length > 10) {
        caption = words.slice(0, 10).join(" ");
      }
      if (caption.length > 50) {
        caption = caption.slice(0, 47) + "...";
      }
      updateData.caption = caption;
    }
    if (fix.fixedTransition) updateData.suggestedTransition = fix.fixedTransition;
    if (fix.fixedSpeed != null) updateData.speedFactor = Math.min(2.0, Math.max(0.25, fix.fixedSpeed));
    const validColorGrades = ["warm", "cool", "cinematic", "vibrant", "desaturated", "none"];
    if (fix.fixedColorGrade && validColorGrades.includes(fix.fixedColorGrade)) updateData.colorGrade = fix.fixedColorGrade;
    if (fix.fixedTrimStart != null) updateData.trimStart = Math.max(0, fix.fixedTrimStart);
    if (fix.fixedTrimEnd != null) updateData.trimEnd = Math.max(0, fix.fixedTrimEnd);
    const validCaptionStyles = ["static", "fade", "typewriter", "pop", "bold", "highlight", "mixed", "glow"];
    if (fix.fixedCaptionStyle && validCaptionStyles.includes(fix.fixedCaptionStyle)) updateData.captionStyle = fix.fixedCaptionStyle;
    const validCaptionSizes = ["small", "normal", "large"];
    if (fix.fixedCaptionSize && validCaptionSizes.includes(fix.fixedCaptionSize)) updateData.captionSize = fix.fixedCaptionSize;
    if (Object.keys(updateData).length > 0) {
      await storage.updateShotAnalysis(fix.shotId, updateData);
      fixCount++;
    }
  }

  return fixCount;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  app.get("/api/style-templates", async (_req, res) => {
    try {
      const templates = await storage.getAllStyleTemplates();
      res.json(templates);
    } catch (error) {
      console.error("Error fetching style templates:", error);
      res.status(500).json({ error: "Failed to fetch style templates" });
    }
  });

  app.get("/api/style-templates/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const template = await storage.getStyleTemplate(id);
      if (!template) return res.status(404).json({ error: "Style template not found" });
      res.json(template);
    } catch (error) {
      console.error("Error fetching style template:", error);
      res.status(500).json({ error: "Failed to fetch style template" });
    }
  });

  app.post("/api/style-templates", upload.single("video"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No video file uploaded" });

      const title = req.body.title || "My Editing Style";

      const template = await storage.createStyleTemplate({
        title,
        sourceFileName: req.file.filename,
      });

      res.status(201).json(template);

      try {
        console.log(`[Style Agent] Starting analysis for template ${template.id}...`);
        const styleResult = await analyzeEditingStyle(req.file.path);

        await storage.updateStyleTemplate(template.id, {
          status: "ready",
          pacing: styleResult.pacing,
          captionFormat: styleResult.captionFormat,
          transitionStyle: styleResult.transitionStyle,
          textPlacement: styleResult.textPlacement,
          tone: styleResult.tone,
          sequencingStyle: styleResult.sequencingStyle,
          rawAnalysis: styleResult.rawAnalysis,
        });

        console.log(`[Style Agent] Template ${template.id} ready.`);
      } catch (error) {
        console.error("Style analysis failed:", error);
        await storage.updateStyleTemplate(template.id, { status: "error" });
      }
    } catch (error) {
      console.error("Error creating style template:", error);
      res.status(500).json({ error: "Failed to create style template" });
    }
  });

  app.delete("/api/style-templates/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const template = await storage.getStyleTemplate(id);
      if (template) {
        const filePath = path.join(uploadDir, template.sourceFileName);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
      await storage.deleteStyleTemplate(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting style template:", error);
      res.status(500).json({ error: "Failed to delete style template" });
    }
  });

  app.get("/api/projects", async (_req, res) => {
    try {
      const projects = await storage.getAllProjects();
      res.json(projects);
    } catch (error) {
      console.error("Error fetching projects:", error);
      res.status(500).json({ error: "Failed to fetch projects" });
    }
  });

  app.post("/api/projects", async (req, res) => {
    try {
      const parsed = insertProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
      }
      const project = await storage.createProject(parsed.data);
      res.status(201).json(project);
    } catch (error) {
      console.error("Error creating project:", error);
      res.status(500).json({ error: "Failed to create project" });
    }
  });

  app.get("/api/projects/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const project = await storage.getProjectWithShots(id);
      if (!project) return res.status(404).json({ error: "Project not found" });
      res.json(project);
    } catch (error) {
      console.error("Error fetching project:", error);
      res.status(500).json({ error: "Failed to fetch project" });
    }
  });

  app.patch("/api/projects/:id/status", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { status } = req.body;
      const validStatuses = ["recording", "editing", "producing", "complete", "error"];
      if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({ error: "Invalid status" });
      }
      const project = await storage.updateProjectStatus(id, status);
      if (!project) return res.status(404).json({ error: "Project not found" });
      res.json(project);
    } catch (error) {
      console.error("Error updating project:", error);
      res.status(500).json({ error: "Failed to update project" });
    }
  });

  app.delete("/api/projects/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteProject(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting project:", error);
      res.status(500).json({ error: "Failed to delete project" });
    }
  });

  app.post("/api/projects/:id/shots", upload.single("video"), async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      if (!req.file) return res.status(400).json({ error: "No video file uploaded" });

      const existingShots = await storage.getShotsByProject(projectId);
      const orderIndex = existingShots.length;

      const shot = await storage.createShot({
        projectId,
        orderIndex,
        fileName: req.file.filename,
        duration: req.body.duration ? parseFloat(req.body.duration) : null,
        status: "analyzing",
        thumbnailUrl: null,
      });

      res.status(201).json(shot);

      try {
        const analysis = await analyzeVideoShot(
          req.file.path,
          orderIndex,
          orderIndex + 1,
          project.genre,
          project.mood,
        );

        await storage.createShotAnalysis({
          shotId: shot.id,
          sceneDescription: analysis.sceneDescription,
          detectedMood: analysis.detectedMood,
          suggestedTransition: analysis.suggestedTransition,
          qualityScore: analysis.qualityScore,
          tags: analysis.tags,
          editNotes: analysis.editNotes,
          suggestedOrder: analysis.suggestedOrder,
          sequenceReason: analysis.sequenceReason,
          caption: analysis.caption,
          speedFactor: analysis.speedFactor,
          colorGrade: analysis.colorGrade,
          trimStart: analysis.trimStart,
          trimEnd: analysis.trimEnd,
        });

        await storage.updateShotStatus(shot.id, "ready");

        console.log(`[Agent] Shot ${shot.id} analyzed. Starting sequencing pass...`);
        const allShots = await storage.getShotsByProject(projectId);
        const readyShots = allShots.filter(s => s.status === "ready" && s.analysis);

        if (readyShots.length >= 1) {
          let styleTemplate = null;
          if (project.styleTemplateId) {
            const template = await storage.getStyleTemplate(project.styleTemplateId);
            if (template && template.status === "ready") {
              styleTemplate = {
                pacing: template.pacing || "",
                captionFormat: template.captionFormat || "",
                transitionStyle: template.transitionStyle || "",
                textPlacement: template.textPlacement || "",
                tone: template.tone || "",
                sequencingStyle: template.sequencingStyle || "",
              };
            }
          }

          const shotsForSequencing = readyShots.map(s => ({
            shotId: s.id,
            sceneDescription: s.analysis!.sceneDescription || "",
            detectedMood: s.analysis!.detectedMood || "",
            qualityScore: s.analysis!.qualityScore || 0.5,
            tags: s.analysis!.tags || [],
            editNotes: s.analysis!.editNotes || "",
            duration: s.duration,
          }));

          const newSequence = await resequenceAllShots(
            shotsForSequencing,
            project.description || "",
            project.genre,
            project.mood,
            styleTemplate
          );

          for (const entry of newSequence) {
            let aiSubClips = entry.subClips ?? null;
            if (aiSubClips && aiSubClips.length > 0) {
              aiSubClips = aiSubClips
                .map((sc) => ({ ...sc, start: Math.max(0, sc.start), end: Math.max(sc.start + 0.1, sc.end) }))
                .filter((sc) => sc.start < sc.end)
                .sort((a, b) => a.start - b.start)
                .filter((sc, idx, arr) => idx === 0 || sc.start >= arr[idx - 1].end);
              if (aiSubClips.length === 0) aiSubClips = null;
            }
            await storage.updateShotAnalysis(entry.shotId, {
              suggestedOrder: entry.suggestedOrder,
              suggestedTransition: entry.suggestedTransition,
              sequenceReason: entry.sequenceReason,
              caption: entry.caption,
              speedFactor: entry.speedFactor,
              colorGrade: entry.colorGrade,
              trimStart: entry.trimStart,
              trimEnd: entry.trimEnd,
              captionStyle: entry.captionStyle,
              captionSize: entry.captionSize,
              subClips: aiSubClips,
            });
          }

          console.log(`[Agent] Sequencing + captions complete for ${readyShots.length} shots`);

          if (readyShots.length >= 2) {
            try {
              const previousReviews = await storage.getEditReviewsByProject(projectId);
              const round = previousReviews.length + 1;

              const review = await storage.createEditReview({
                projectId,
                round,
                status: "reviewing",
              });

              const shotsForReview = readyShots.map(s => ({
                shotId: s.id,
                sceneDescription: s.analysis!.sceneDescription || "",
                detectedMood: s.analysis!.detectedMood || "",
                qualityScore: s.analysis!.qualityScore || 0.5,
                tags: s.analysis!.tags || [],
                caption: s.analysis!.caption || "",
                suggestedOrder: s.analysis!.suggestedOrder || s.orderIndex + 1,
                suggestedTransition: s.analysis!.suggestedTransition || "cut",
                duration: s.duration,
                speedFactor: s.analysis!.speedFactor || 1.0,
                colorGrade: s.analysis!.colorGrade || "none",
                trimStart: s.analysis!.trimStart || 0,
                trimEnd: s.analysis!.trimEnd || 0,
                captionStyle: s.analysis!.captionStyle || "static",
                captionSize: s.analysis!.captionSize || "normal",
              }));

              const prevImprovements = previousReviews
                .filter(r => r.status === "complete")
                .map(r => r.improvements || "");

              const reviewResult = await deliberateOnEdit(
                shotsForReview,
                project.description || "",
                project.genre,
                project.mood,
                styleTemplate,
                prevImprovements
              );

              await storage.updateEditReview(review.id, {
                overallScore: reviewResult.overallScore,
                captionQuality: reviewResult.captionQuality,
                sequenceQuality: reviewResult.sequenceQuality,
                transitionQuality: reviewResult.transitionQuality,
                styleConsistency: reviewResult.styleConsistency,
                pacingNotes: reviewResult.pacingNotes,
                improvements: reviewResult.improvements,
                shotFixes: reviewResult.shotFixes as any,
                status: "complete",
              });

              const readyShotIds = readyShots.map(s => s.id);
              const fixCount = await applyReviewFixes(reviewResult, readyShotIds);
              if (fixCount > 0) {
                console.log(`[Review Agent] Auto-applied ${fixCount} fixes after sequencing`);
              }

              console.log(`[Review Agent] Auto-review round ${round} complete. Score: ${reviewResult.overallScore}`);
            } catch (reviewErr) {
              console.error("[Review Agent] Auto-review failed:", reviewErr);
            }
          }
        }
      } catch (error) {
        console.error("Analysis failed for shot:", shot.id, error);
        await storage.updateShotStatus(shot.id, "error");
      }
    } catch (error) {
      console.error("Error uploading shot:", error);
      res.status(500).json({ error: "Failed to upload shot" });
    }
  });

  app.get("/api/shots/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const shot = await storage.getShot(id);
      if (!shot) return res.status(404).json({ error: "Shot not found" });
      const analysis = await storage.getShotAnalysis(id);
      res.json({ ...shot, analysis });
    } catch (error) {
      console.error("Error fetching shot:", error);
      res.status(500).json({ error: "Failed to fetch shot" });
    }
  });

  app.delete("/api/shots/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const shot = await storage.getShot(id);
      if (shot) {
        const filePath = path.join(uploadDir, shot.fileName);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
      await storage.deleteShot(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting shot:", error);
      res.status(500).json({ error: "Failed to delete shot" });
    }
  });

  app.patch("/api/shot-analyses/:shotId", async (req, res) => {
    try {
      const shotId = parseInt(req.params.shotId);
      if (isNaN(shotId)) return res.status(400).json({ error: "Invalid shot ID" });

      const validCaptionStyles = ["static", "fade", "typewriter", "pop", "bold", "highlight", "mixed", "glow"];
      const validCaptionSizes = ["small", "normal", "large"];
      const validColorGrades = ["warm", "cool", "cinematic", "vibrant", "desaturated", "none"];

      const { caption, captionStyle, captionSize, clipVolume, speedFactor, colorGrade } = req.body as {
        caption?: string;
        captionStyle?: string;
        captionSize?: string;
        clipVolume?: number;
        speedFactor?: number;
        colorGrade?: string;
      };

      const updateData: Partial<Pick<InsertShotAnalysis, "caption" | "captionStyle" | "captionSize" | "clipVolume" | "speedFactor" | "colorGrade">> = {};

      if (caption !== undefined) {
        updateData.caption = typeof caption === "string" ? caption : "";
      }
      if (captionStyle !== undefined) {
        if (!validCaptionStyles.includes(captionStyle)) {
          return res.status(400).json({ error: `Invalid captionStyle. Must be one of: ${validCaptionStyles.join(", ")}` });
        }
        updateData.captionStyle = captionStyle;
      }
      if (captionSize !== undefined) {
        if (!validCaptionSizes.includes(captionSize)) {
          return res.status(400).json({ error: `Invalid captionSize. Must be one of: ${validCaptionSizes.join(", ")}` });
        }
        updateData.captionSize = captionSize;
      }
      if (clipVolume !== undefined) {
        const vol = parseFloat(String(clipVolume));
        if (isNaN(vol) || vol < 0 || vol > 1) {
          return res.status(400).json({ error: "clipVolume must be a number between 0 and 1" });
        }
        updateData.clipVolume = vol;
      }
      if (speedFactor !== undefined) {
        const spd = parseFloat(String(speedFactor));
        if (isNaN(spd) || spd < 0.25 || spd > 2.0) {
          return res.status(400).json({ error: "speedFactor must be between 0.25 and 2.0" });
        }
        updateData.speedFactor = spd;
      }
      if (colorGrade !== undefined) {
        if (!validColorGrades.includes(colorGrade)) {
          return res.status(400).json({ error: `Invalid colorGrade. Must be one of: ${validColorGrades.join(", ")}` });
        }
        updateData.colorGrade = colorGrade;
      }

      if (Object.keys(updateData).length === 0) {
        return res.status(400).json({ error: "No valid fields to update" });
      }

      const analysis = await storage.updateShotAnalysis(shotId, updateData);
      if (!analysis) return res.status(404).json({ error: "Shot analysis not found" });
      res.json(analysis);
    } catch (error) {
      console.error("Error updating shot analysis:", error);
      res.status(500).json({ error: "Failed to update shot analysis" });
    }
  });

  const subClipSchema = z.object({
    start: z.number().min(0),
    end: z.number().min(0),
    speedFactor: z.number().min(0.25).max(2.0),
  }).refine((d) => d.start < d.end, { message: "start must be less than end" });

  const subClipsBodySchema = z.object({
    subClips: z.array(subClipSchema).nullable(),
  });

  // :id is the shots.id (foreign key on shot_analyses); storage methods use shotId semantics
  app.patch("/api/shot-analyses/:id/subclips", async (req, res) => {
    try {
      const shotId = parseInt(req.params.id);
      if (isNaN(shotId)) return res.status(400).json({ error: "Invalid shot ID" });

      const parsed = subClipsBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid subClips", details: parsed.error.flatten() });
      }

      let subClips = parsed.data.subClips;

      const existing = await storage.getShotAnalysis(shotId);
      if (!existing) return res.status(404).json({ error: "Shot analysis not found" });

      if (subClips && subClips.length > 0) {
        const shot = await storage.getShot(existing.shotId);
        const clipDuration = shot?.duration ?? Infinity;

        subClips = subClips
          .map((sc) => ({
            ...sc,
            start: Math.max(0, sc.start),
            end: clipDuration !== Infinity ? Math.min(sc.end, clipDuration) : sc.end,
          }))
          .filter((sc) => sc.start < sc.end)
          .sort((a, b) => a.start - b.start);

        for (let idx = 1; idx < subClips.length; idx++) {
          if (subClips[idx].start < subClips[idx - 1].end) {
            return res.status(400).json({
              error: `Sub-clip ${idx + 1} (${subClips[idx].start.toFixed(2)}s) overlaps with sub-clip ${idx} (ends at ${subClips[idx - 1].end.toFixed(2)}s). Ranges must not overlap.`,
            });
          }
        }
      }

      if (subClips !== null && subClips.length === 0) {
        subClips = null;
      }

      const analysis = await storage.updateShotAnalysis(shotId, { subClips });
      if (!analysis) return res.status(404).json({ error: "Shot analysis not found" });
      res.json(analysis);
    } catch (error) {
      console.error("Error updating subClips:", error);
      res.status(500).json({ error: "Failed to update sub-clips" });
    }
  });

  app.patch("/api/projects/:id/shots/reorder", async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      if (isNaN(projectId)) return res.status(400).json({ error: "Invalid project ID" });

      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const reorderSchema = z.object({
        order: z.array(z.object({ shotId: z.number().int().positive(), suggestedOrder: z.number().int().positive() })).min(1),
      });
      const parsed = reorderSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
      }

      const projectShots = await storage.getShotsByProject(projectId);
      const projectShotIds = new Set(projectShots.map((s) => s.id));

      for (const entry of parsed.data.order) {
        if (!projectShotIds.has(entry.shotId)) {
          return res.status(403).json({ error: `Shot ${entry.shotId} does not belong to project ${projectId}` });
        }
      }

      for (const entry of parsed.data.order) {
        await storage.updateShotAnalysis(entry.shotId, { suggestedOrder: entry.suggestedOrder });
      }

      res.json({ ok: true });
    } catch (error) {
      console.error("Error reordering shots:", error);
      res.status(500).json({ error: "Failed to reorder shots" });
    }
  });

  app.post("/api/projects/:id/music", uploadAudio.single("audio"), async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      if (isNaN(projectId)) return res.status(400).json({ error: "Invalid project ID" });

      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      if (!req.file) return res.status(400).json({ error: "No audio file uploaded" });

      if (project.musicFileName) {
        const oldPath = path.join(uploadDir, project.musicFileName);
        if (fs.existsSync(oldPath)) {
          try { fs.unlinkSync(oldPath); } catch {}
        }
      }

      const updated = await storage.updateProjectMusic(projectId, { musicFileName: req.file.filename });
      res.json(updated);
    } catch (error) {
      console.error("Error uploading music:", error);
      res.status(500).json({ error: "Failed to upload music" });
    }
  });

  app.patch("/api/projects/:id/music", async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      if (isNaN(projectId)) return res.status(400).json({ error: "Invalid project ID" });

      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const { musicVolume, muteOriginalAudio } = req.body as { musicVolume?: number; muteOriginalAudio?: boolean };
      const updateData: { musicVolume?: number; muteOriginalAudio?: boolean } = {};

      if (musicVolume !== undefined) {
        const vol = parseFloat(String(musicVolume));
        if (isNaN(vol) || vol < 0 || vol > 1) {
          return res.status(400).json({ error: "musicVolume must be a number between 0 and 1" });
        }
        updateData.musicVolume = vol;
      }
      if (muteOriginalAudio !== undefined) {
        updateData.muteOriginalAudio = Boolean(muteOriginalAudio);
      }
      if (Object.keys(updateData).length === 0) {
        return res.status(400).json({ error: "No valid fields to update" });
      }

      const updated = await storage.updateProjectMusic(projectId, updateData);
      res.json(updated);
    } catch (error) {
      console.error("Error updating music settings:", error);
      res.status(500).json({ error: "Failed to update music settings" });
    }
  });

  app.delete("/api/projects/:id/music", async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      if (isNaN(projectId)) return res.status(400).json({ error: "Invalid project ID" });

      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      if (project.musicFileName) {
        const filePath = path.join(uploadDir, project.musicFileName);
        if (fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch {}
        }
      }

      const updated = await storage.updateProjectMusic(projectId, { musicFileName: null });
      res.json(updated);
    } catch (error) {
      console.error("Error removing music:", error);
      res.status(500).json({ error: "Failed to remove music" });
    }
  });

  app.get("/api/projects/:id/reviews", async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      const reviews = await storage.getEditReviewsByProject(projectId);
      res.json(reviews);
    } catch (error) {
      console.error("Error fetching reviews:", error);
      res.status(500).json({ error: "Failed to fetch reviews" });
    }
  });

  app.get("/api/projects/:id/reviews/latest", async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      const review = await storage.getLatestEditReview(projectId);
      if (!review) return res.status(404).json({ error: "No reviews yet" });
      res.json(review);
    } catch (error) {
      console.error("Error fetching latest review:", error);
      res.status(500).json({ error: "Failed to fetch latest review" });
    }
  });

  app.post("/api/projects/:id/review", async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      const project = await storage.getProjectWithShots(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const readyShots = project.shots.filter(s => s.status === "ready" && s.analysis);
      if (readyShots.length === 0) return res.status(400).json({ error: "No analyzed shots to review" });

      const previousReviews = await storage.getEditReviewsByProject(projectId);
      const round = previousReviews.length + 1;

      const review = await storage.createEditReview({
        projectId,
        round,
        status: "reviewing",
      });

      res.status(201).json(review);

      try {
        let styleTemplate = null;
        if (project.styleTemplateId) {
          const template = await storage.getStyleTemplate(project.styleTemplateId);
          if (template && template.status === "ready") {
            styleTemplate = {
              pacing: template.pacing || "",
              captionFormat: template.captionFormat || "",
              transitionStyle: template.transitionStyle || "",
              textPlacement: template.textPlacement || "",
              tone: template.tone || "",
              sequencingStyle: template.sequencingStyle || "",
            };
          }
        }

        const shotsForReview = readyShots.map(s => ({
          shotId: s.id,
          sceneDescription: s.analysis!.sceneDescription || "",
          detectedMood: s.analysis!.detectedMood || "",
          qualityScore: s.analysis!.qualityScore || 0.5,
          tags: s.analysis!.tags || [],
          caption: s.analysis!.caption || "",
          suggestedOrder: s.analysis!.suggestedOrder || s.orderIndex + 1,
          suggestedTransition: s.analysis!.suggestedTransition || "cut",
          duration: s.duration,
          speedFactor: s.analysis!.speedFactor || 1.0,
          colorGrade: s.analysis!.colorGrade || "none",
          trimStart: s.analysis!.trimStart || 0,
          trimEnd: s.analysis!.trimEnd || 0,
          captionStyle: s.analysis!.captionStyle || "static",
          captionSize: s.analysis!.captionSize || "normal",
        }));

        const prevImprovements = previousReviews
          .filter(r => r.status === "complete")
          .map(r => r.improvements || "");

        const result = await deliberateOnEdit(
          shotsForReview,
          project.description || "",
          project.genre,
          project.mood,
          styleTemplate,
          prevImprovements
        );

        await storage.updateEditReview(review.id, {
          overallScore: result.overallScore,
          captionQuality: result.captionQuality,
          sequenceQuality: result.sequenceQuality,
          transitionQuality: result.transitionQuality,
          styleConsistency: result.styleConsistency,
          pacingNotes: result.pacingNotes,
          improvements: result.improvements,
          shotFixes: result.shotFixes as any,
          status: "complete",
        });

        const applyFixes = req.body?.applyFixes !== false;
        if (applyFixes) {
          const readyShotIds = readyShots.map(s => s.id);
          const fixCount = await applyReviewFixes(result, readyShotIds);
          if (fixCount > 0) {
            console.log(`[Review Agent] Applied ${fixCount} fixes to shots`);
          }
        }

        console.log(`[Review Agent] Review round ${round} complete. Score: ${result.overallScore}`);
      } catch (error) {
        console.error("Review failed:", error);
        await storage.updateEditReview(review.id, { status: "error" } as any);
      }
    } catch (error) {
      console.error("Error starting review:", error);
      res.status(500).json({ error: "Failed to start review" });
    }
  });

  app.get("/api/uploads/:filename", (req, res) => {
    const filePath = path.join(uploadDir, req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: "File not found" });
    res.sendFile(filePath);
  });

  app.post("/api/projects/:id/finalize", async (req, res) => {
    try {
      const projectId = parseInt(req.params.id);
      const project = await storage.getProjectWithShots(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const isRedo = project.status === "complete" || project.status === "error";

      await storage.updateProjectStatus(projectId, "producing");
      res.json({ status: "producing" });

      try {
        const readyShots = project.shots.filter(s => s.status === "ready" && s.analysis);

        if (isRedo && readyShots.length >= 1) {
          console.log(`[Redo] User requested redo for project ${projectId}. Running review deliberation...`);

          let styleTemplate = null;
          if (project.styleTemplateId) {
            const template = await storage.getStyleTemplate(project.styleTemplateId);
            if (template && template.status === "ready") {
              styleTemplate = {
                pacing: template.pacing || "",
                captionFormat: template.captionFormat || "",
                transitionStyle: template.transitionStyle || "",
                textPlacement: template.textPlacement || "",
                tone: template.tone || "",
                sequencingStyle: template.sequencingStyle || "",
              };
            }
          }

          const shotsForReview = readyShots.map(s => ({
            shotId: s.id,
            sceneDescription: s.analysis!.sceneDescription || "",
            detectedMood: s.analysis!.detectedMood || "",
            qualityScore: s.analysis!.qualityScore || 0.5,
            tags: s.analysis!.tags || [],
            caption: s.analysis!.caption || "",
            suggestedOrder: s.analysis!.suggestedOrder || s.orderIndex + 1,
            suggestedTransition: s.analysis!.suggestedTransition || "cut",
            duration: s.duration,
            speedFactor: s.analysis!.speedFactor || 1.0,
            colorGrade: s.analysis!.colorGrade || "none",
            trimStart: s.analysis!.trimStart || 0,
            trimEnd: s.analysis!.trimEnd || 0,
            captionStyle: s.analysis!.captionStyle || "static",
            captionSize: s.analysis!.captionSize || "normal",
          }));

          const redoResult = await deliberateForRedo(
            shotsForReview,
            project.description || "",
            project.genre,
            project.mood,
            project.editSummary || "No previous summary available",
            styleTemplate
          );

          const previousReviews = await storage.getEditReviewsByProject(projectId);
          const round = previousReviews.length + 1;
          const review = await storage.createEditReview({
            projectId,
            round,
            status: "reviewing",
          });

          await storage.updateEditReview(review.id, {
            overallScore: redoResult.overallScore,
            captionQuality: redoResult.captionQuality,
            sequenceQuality: redoResult.sequenceQuality,
            transitionQuality: redoResult.transitionQuality,
            styleConsistency: redoResult.styleConsistency,
            pacingNotes: redoResult.pacingNotes,
            improvements: redoResult.improvements,
            shotFixes: redoResult.shotFixes as any,
            status: "complete",
          });

          const readyShotIds = readyShots.map(s => s.id);
          const fixCount = await applyReviewFixes(redoResult, readyShotIds);
          console.log(`[Redo] Applied ${fixCount} fixes from redo deliberation (round ${round}, score: ${redoResult.overallScore})`);
        }

        const updatedProject = await storage.getProjectWithShots(projectId);
        const finalShots = updatedProject!.shots.filter(s => s.status === "ready" && s.analysis);

        const analyses: VideoAnalysisResult[] = finalShots
          .filter((s) => s.analysis)
          .map((s) => ({
            sceneDescription: s.analysis!.sceneDescription || "",
            detectedMood: s.analysis!.detectedMood || "",
            suggestedTransition: s.analysis!.suggestedTransition || "",
            qualityScore: s.analysis!.qualityScore || 0.5,
            tags: s.analysis!.tags || [],
            editNotes: s.analysis!.editNotes || "",
            suggestedOrder: s.analysis!.suggestedOrder || 0,
            sequenceReason: s.analysis!.sequenceReason || "",
            caption: s.analysis!.caption || "",
            speedFactor: s.analysis!.speedFactor || 1.0,
            colorGrade: s.analysis!.colorGrade || "none",
            trimStart: s.analysis!.trimStart || 0,
            trimEnd: s.analysis!.trimEnd || 0,
          }));

        const summary = await generateEditSummary(analyses, updatedProject!.genre, updatedProject!.mood);

        const shotsForMerge = finalShots
          .map((s) => ({
            filePath: path.join(uploadDir, s.fileName),
            caption: s.analysis!.caption || "",
            suggestedOrder: s.analysis!.suggestedOrder || s.orderIndex + 1,
            suggestedTransition: s.analysis!.suggestedTransition || "cut",
            speedFactor: s.analysis!.speedFactor || 1.0,
            colorGrade: s.analysis!.colorGrade || "none",
            trimStart: s.analysis!.trimStart || 0,
            trimEnd: s.analysis!.trimEnd || 0,
            captionStyle: s.analysis!.captionStyle || "static",
            captionSize: s.analysis!.captionSize || "normal",
            duration: s.duration || 5,
            subClips: (s.analysis!.subClips ?? null) as Array<{ start: number; end: number; speedFactor: number }> | null,
            clipVolume: s.analysis!.clipVolume ?? 1.0,
          }));

        console.log(`[Producer] Starting video production for project ${projectId} with ${shotsForMerge.length} shots...`);

        let musicOptions: { musicFilePath: string; musicVolume: number; muteOriginalAudio: boolean } | undefined;
        if (updatedProject!.musicFileName) {
          const musicFilePath = path.join(uploadDir, updatedProject!.musicFileName);
          if (fs.existsSync(musicFilePath)) {
            musicOptions = {
              musicFilePath,
              musicVolume: updatedProject!.musicVolume ?? 0.8,
              muteOriginalAudio: updatedProject!.muteOriginalAudio ?? false,
            };
          }
        }

        const finalVideoFileName = await produceVideo(shotsForMerge, updatedProject!.title, musicOptions);

        await storage.updateProjectStatus(projectId, "complete", summary, finalVideoFileName);
        console.log(`[Producer] Project ${projectId} complete: ${finalVideoFileName}`);
      } catch (error) {
        console.error("Finalize failed:", error);
        await storage.updateProjectStatus(projectId, "error");
      }
    } catch (error) {
      console.error("Error finalizing project:", error);
      res.status(500).json({ error: "Failed to finalize project" });
    }
  });

  return httpServer;
}
