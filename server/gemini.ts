import { GoogleGenAI } from "@google/genai";
import * as fs from "fs";
import * as path from "path";
import { execSync } from "child_process";

const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

export interface VideoAnalysisResult {
  sceneDescription: string;
  detectedMood: string;
  suggestedTransition: string;
  qualityScore: number;
  tags: string[];
  editNotes: string;
  suggestedOrder: number;
  sequenceReason: string;
  caption: string;
  speedFactor: number;
  colorGrade: string;
  trimStart: number;
  trimEnd: number;
}

export interface SequenceEntry {
  shotId: number;
  suggestedOrder: number;
  suggestedTransition: string;
  sequenceReason: string;
  caption: string;
  speedFactor: number;
  colorGrade: string;
  trimStart: number;
  trimEnd: number;
  captionStyle: string;
  captionSize: string;
  subClips?: Array<{ start: number; end: number; speedFactor: number }> | null;
}

export interface StyleAnalysisResult {
  pacing: string;
  captionFormat: string;
  transitionStyle: string;
  textPlacement: string;
  tone: string;
  sequencingStyle: string;
  rawAnalysis: string;
}

const MAX_INLINE_SIZE = 4 * 1024 * 1024;
const NUM_FRAMES = 6;
const STYLE_FRAMES = 12;

function extractFrames(videoPath: string, numFrames: number = NUM_FRAMES): string[] {
  const tmpDir = path.join(path.dirname(videoPath), ".frames_" + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    let duration = 10;
    try {
      const probe = execSync(
        `ffprobe -v error -show_entries format=duration -of csv=p=0 "${videoPath}"`,
        { timeout: 15000 }
      ).toString().trim();
      const parsed = parseFloat(probe);
      if (!isNaN(parsed) && parsed > 0) duration = parsed;
    } catch {}

    const interval = Math.max(0.5, duration / (numFrames + 1));

    for (let i = 0; i < numFrames; i++) {
      const timestamp = interval * (i + 1);
      const outPath = path.join(tmpDir, `frame_${i}.jpg`);
      try {
        execSync(
          `ffmpeg -y -ss ${timestamp.toFixed(2)} -i "${videoPath}" -vframes 1 -q:v 3 -vf "scale='min(1280,iw)':-2" "${outPath}"`,
          { timeout: 15000, stdio: "pipe" }
        );
      } catch {}
    }

    const frames: string[] = [];
    for (let i = 0; i < numFrames; i++) {
      const framePath = path.join(tmpDir, `frame_${i}.jpg`);
      if (fs.existsSync(framePath)) {
        frames.push(fs.readFileSync(framePath).toString("base64"));
      }
    }
    return frames;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

function buildVideoParts(filePath: string, prompt: string): any[] {
  const fileSize = fs.statSync(filePath).size;

  if (fileSize <= MAX_INLINE_SIZE) {
    const videoBuffer = fs.readFileSync(filePath);
    const base64Video = videoBuffer.toString("base64");
    const ext = path.extname(filePath).toLowerCase();
    const mimeType = ext === ".webm" ? "video/webm" : ext === ".mp4" ? "video/mp4" : "video/webm";
    return [
      { inlineData: { mimeType, data: base64Video } },
      { text: prompt },
    ];
  }

  console.log(`Video too large (${(fileSize / 1024 / 1024).toFixed(1)}MB), extracting ${NUM_FRAMES} key frames...`);
  const frames = extractFrames(filePath);
  if (frames.length === 0) throw new Error("Could not extract any frames from video");

  const parts = frames.map((frameData) => ({
    inlineData: { mimeType: "image/jpeg", data: frameData },
  }));
  parts.push({
    text: `These ${frames.length} frames are sampled evenly across the video clip. Analyze them together as a single shot.\n\n${prompt}`,
  } as any);
  return parts;
}

export async function analyzeEditingStyle(filePath: string): Promise<StyleAnalysisResult> {
  console.log("[Style Agent] Analyzing editing style from reference video...");

  const frames = extractFrames(filePath, STYLE_FRAMES);
  if (frames.length === 0) throw new Error("Could not extract frames from style reference video");

  const prompt = `You are an expert video editor and style analyst. Analyze this edited video to extract the creator's EDITING STYLE and IDENTITY. These frames are sampled evenly across a fully edited video.

Study everything carefully:
- How fast or slow are cuts? What's the pacing rhythm?
- Are there captions/text overlays? What format? (lowercase, uppercase, short phrases, full sentences, emoji usage, font style hints)
- Where is text placed on screen? (center, bottom third, top, varied positions)
- What transitions are used between scenes? (hard cuts, dissolves, zooms, swipes)
- What's the overall tone? (casual vlog, cinematic, energetic, calm, professional, humorous)
- How are scenes sequenced? (chronological, thematic, hook-first, building energy)

Respond with ONLY valid JSON (no markdown, no code blocks):
{
  "pacing": "Detailed description of the editing pace — average cut length, rhythm patterns, whether it speeds up or stays steady",
  "captionFormat": "Exact caption style — capitalization, punctuation, length, emoji usage, whether they describe action or add commentary, example formats",
  "transitionStyle": "What transitions dominate — hard cuts, dissolves, zoom transitions, etc. and when each is used",
  "textPlacement": "Where text/captions appear on screen — position, size, background treatment (shadow, box, none)",
  "tone": "The overall editorial voice — formal, casual, energetic, minimalist, humorous, cinematic, etc.",
  "sequencingStyle": "How the editor structures the narrative — does it open with a hook, build chronologically, use montage sections, end with a payoff"
}`;

  const parts: any[] = frames.map((frameData) => ({
    inlineData: { mimeType: "image/jpeg", data: frameData },
  }));
  parts.push({ text: `These ${frames.length} frames are sampled evenly across a fully edited reference video. ${prompt}` });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts }],
    });

    const text = response.text || "";
    const cleanedText = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
    const result = JSON.parse(cleanedText);

    console.log("[Style Agent] Style analysis complete.");
    return {
      pacing: result.pacing || "Standard pacing",
      captionFormat: result.captionFormat || "Short descriptive captions",
      transitionStyle: result.transitionStyle || "Hard cuts",
      textPlacement: result.textPlacement || "Lower third",
      tone: result.tone || "Casual",
      sequencingStyle: result.sequencingStyle || "Chronological",
      rawAnalysis: text,
    };
  } catch (error) {
    console.error("[Style Agent] Style analysis error:", error);
    return {
      pacing: "Unable to analyze — using standard pacing",
      captionFormat: "Short lowercase captions",
      transitionStyle: "Hard cuts between scenes",
      textPlacement: "Center bottom with shadow",
      tone: "Casual and authentic",
      sequencingStyle: "Chronological with a hook opening",
      rawAnalysis: "Analysis failed",
    };
  }
}

export async function analyzeVideoShot(
  filePath: string,
  shotIndex: number,
  totalShots: number,
  projectGenre: string,
  projectMood: string,
): Promise<VideoAnalysisResult> {
  const prompt = `You are a professional film editor analyzing a shot in a ${projectGenre} film with a "${projectMood}" mood.

Analyze this video clip and respond with ONLY valid JSON (no markdown, no code blocks):
{
  "sceneDescription": "Brief but vivid description of what's happening in this shot (2-3 sentences)",
  "detectedMood": "The mood/emotion of this specific shot",
  "suggestedTransition": "cut",
  "qualityScore": 0.0 to 1.0 rating of technical quality,
  "tags": ["array", "of", "relevant", "tags"],
  "editNotes": "Professional editing advice for this shot",
  "suggestedOrder": ${shotIndex + 1},
  "sequenceReason": "Initial analysis - awaiting sequence comparison",
  "caption": "",
  "speedFactor": 1.0 (0.5=half-speed slow-mo for dramatic/beautiful moments, 0.75=slight slow-mo, 1.0=normal, 1.25=slight speedup, 1.5=fast montage, 2.0=timelapse feel),
  "colorGrade": "none" (options: "none", "warm" for golden/sunset feel, "cool" for blue/moody, "cinematic" for desaturated film look, "vibrant" for punchy saturated colors, "desaturated" for muted tones),
  "trimStart": 0.0 (seconds to trim from start — cut dead air, hesitation, or boring lead-in),
  "trimEnd": 0.0 (seconds to trim from end — cut trailing dead air or abrupt endings)
}`;

  try {
    const parts = buildVideoParts(filePath, prompt);
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts }],
    });

    const text = response.text || "";
    const cleanedText = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

    try {
      const result = JSON.parse(cleanedText);
      return {
        sceneDescription: result.sceneDescription || "Scene analysis unavailable",
        detectedMood: result.detectedMood || "neutral",
        suggestedTransition: result.suggestedTransition || "cut",
        qualityScore: Math.min(1, Math.max(0, result.qualityScore || 0.5)),
        tags: Array.isArray(result.tags) ? result.tags : [],
        editNotes: result.editNotes || "No specific notes",
        suggestedOrder: result.suggestedOrder || shotIndex + 1,
        sequenceReason: result.sequenceReason || "Initial analysis",
        caption: result.caption || "",
        speedFactor: Math.min(2.0, Math.max(0.25, result.speedFactor || 1.0)),
        colorGrade: ["warm", "cool", "cinematic", "vibrant", "desaturated", "none"].includes(result.colorGrade) ? result.colorGrade : "none",
        trimStart: Math.max(0, result.trimStart || 0),
        trimEnd: Math.max(0, result.trimEnd || 0),
      };
    } catch {
      return {
        sceneDescription: text.slice(0, 200) || "Analysis completed",
        detectedMood: projectMood,
        suggestedTransition: "cut",
        qualityScore: 0.7,
        tags: [projectGenre],
        editNotes: "Auto-analysis fallback",
        suggestedOrder: shotIndex + 1,
        sequenceReason: "Initial analysis",
        caption: "",
        speedFactor: 1.0,
        colorGrade: "none",
        trimStart: 0,
        trimEnd: 0,
      };
    }
  } catch (error) {
    console.error("Gemini analysis error:", error);
    return {
      sceneDescription: "Analysis pending - service temporarily unavailable",
      detectedMood: projectMood,
      suggestedTransition: "cut",
      qualityScore: 0.5,
      tags: [],
      editNotes: "Analysis could not be completed",
      suggestedOrder: shotIndex + 1,
      sequenceReason: "Analysis failed",
      caption: "",
      speedFactor: 1.0,
      colorGrade: "none",
      trimStart: 0,
      trimEnd: 0,
    };
  }
}

export async function resequenceAllShots(
  allShots: { shotId: number; sceneDescription: string; detectedMood: string; qualityScore: number; tags: string[]; editNotes: string; duration: number | null }[],
  projectDescription: string,
  projectGenre: string,
  projectMood: string,
  styleTemplate: { pacing: string; captionFormat: string; transitionStyle: string; textPlacement: string; tone: string; sequencingStyle: string } | null
): Promise<SequenceEntry[]> {
  if (allShots.length <= 1) {
    const singleCaption = allShots.length === 1
      ? await generateSingleCaption(allShots[0].sceneDescription, projectDescription, styleTemplate)
      : "";
    return allShots.map((s) => ({
      shotId: s.shotId,
      suggestedOrder: 1,
      suggestedTransition: "fade in",
      sequenceReason: allShots.length === 1 ? "Only shot — opens the sequence" : "Default order",
      caption: singleCaption,
      speedFactor: 1.0,
      colorGrade: "none" as string,
      trimStart: 0,
      trimEnd: 0,
      captionStyle: "fade" as string,
      captionSize: "large" as string,
    }));
  }

  const shotsDescription = allShots.map((s) =>
    `SHOT_ID=${s.shotId}: "${s.sceneDescription}" | mood: ${s.detectedMood} | quality: ${(s.qualityScore * 100).toFixed(0)}% | duration: ${s.duration?.toFixed(1) || "unknown"}s | tags: [${s.tags.join(", ")}]`
  ).join("\n");

  const styleContext = styleTemplate
    ? `\n\nIMPORTANT — FOLLOW THIS EDITING STYLE EXACTLY:
- Pacing: ${styleTemplate.pacing}
- Caption format: ${styleTemplate.captionFormat}
- Transitions: ${styleTemplate.transitionStyle}
- Tone: ${styleTemplate.tone}
- Sequencing approach: ${styleTemplate.sequencingStyle}

You MUST generate captions that match the caption format described above. Every shot needs a caption in this style. BUT — captions must still tell a STORY, not describe the scene. Even when matching a style, write narrative text that evokes emotion and builds a story arc across all shots.`
    : `\n\nGenerate SHORT narrative captions (under 8 words) that tell a STORY — NOT descriptions of what's on screen. The viewer can see what's happening. Your captions should be voiceover narration that evokes emotion and advances a narrative arc.`;

  const descriptionContext = projectDescription
    ? `\n\nPROJECT CONTEXT: "${projectDescription}" — Use this to inform the narrative flow and caption content.`
    : "";

  const prompt = `You are a professional film editor AND storyteller. Your job is to craft a NARRATIVE from these clips — not just describe what's on screen, but tell a STORY that makes the viewer feel something. Think like a filmmaker who uses captions as voiceover narration, not labels.

PROJECT: ${projectGenre} film, "${projectMood}" mood.${descriptionContext}${styleContext}

CLIPS TO SEQUENCE:
${shotsDescription}

STORYTELLING IS YOUR #1 PRIORITY. Captions must NOT be descriptions of what the viewer already sees. Instead:
- BAD captions: "Walking through the hallway", "The lounge area", "A view of the rooftop"
- GOOD captions: "Where it all begins", "The spot nobody knows about", "Above it all"
- GREAT captions: "Every story starts somewhere", "Hidden in plain sight", "This changes everything"

Build a NARRATIVE ARC across all clips:
- HOOK: First caption grabs attention, creates curiosity
- BUILD: Middle captions develop the story, reveal layers, build emotion
- PAYOFF: Final caption delivers a satisfying conclusion or cliffhanger

THINK STEP BY STEP:
1. What STORY are these clips telling? Find the emotional thread that connects them
2. What's the HOOK? Which clip opens with maximum intrigue?
3. How does each clip ADVANCE the story — not just show a new location?
4. Write captions that are NARRATION, not description — the viewer can already see what's happening
5. What CAPTION ANIMATION STYLE amplifies each story beat? (typewriter for reveals, fade for emotional, pop for energy, static for quick beats)
6. Should the caption be LARGER for pivotal moments or SMALLER for subtle beats?
7. Should any clip be slowed down for dramatic weight or sped up for energy?
8. What color treatment enhances each story beat's emotion?
9. Should any clip be trimmed to tighten the narrative pacing?
10. Does any clip have DEAD TIME or MIXED ENERGY sections? If a clip has a slow intro but great action in the middle, or a boring middle section, suggest subClips to keep only the compelling parts. Each sub-clip segment can have its own speedFactor. Only suggest subClips when genuinely beneficial — omit or use null if the full clip is usable.

Respond with ONLY valid JSON — an array with exactly ${allShots.length} entries:
[
  {
    "shotId": <SHOT_ID number>,
    "suggestedOrder": <position 1 through ${allShots.length}>,
    "suggestedTransition": "cut" or "dissolve" or "fade",
    "sequenceReason": "Why this clip belongs at this position",
    "caption": "The caption text for this clip matching the style",
    "captionStyle": "static" or "fade" or "typewriter" or "pop" or "bold" or "highlight" or "mixed" or "glow",
    "captionSize": "small" or "normal" or "large",
    "speedFactor": 1.0 (0.5=slow-mo, 0.75=slightly slow, 1.0=normal, 1.25=slightly fast, 1.5=fast montage, 2.0=timelapse),
    "colorGrade": "none" or "warm" or "cool" or "cinematic" or "vibrant" or "desaturated",
    "trimStart": 0.0 (seconds to cut from start, 0 if no trim needed),
    "trimEnd": 0.0 (seconds to cut from end, 0 if no trim needed),
    "subClips": null or [{"start": 0.0, "end": 5.0, "speedFactor": 1.0}, ...] (use only when clip has dead time or mixed energy sections; null means use full clip)
  }
]

CAPTION STYLE GUIDE:
- "static"=always visible plain text
- "fade"=smoothly fades in then out
- "typewriter"=characters appear one by one like typing
- "pop"=text pops in with a scale burst
- "bold"=UPPERCASE bold white text with heavy drop shadow — use for powerful opening hooks or impactful moments
- "highlight"=golden/yellow accent text with shadow — use for key reveals or emotional highlights
- "mixed"=two-line split typography: first half in bold uppercase, second half in italic serif with golden color — use for storytelling moments (like "MEMORY" + "Refresh")
- "glow"=luminous white text with layered glow effect — use for dreamy, atmospheric, or magical moments
CAPTION SIZE GUIDE: "large"=big impactful text for opening/closing/hero shots, "normal"=standard size, "small"=subtle text for quick cuts or secondary info.
PREFER the visual styles (bold, highlight, mixed, glow) over plain styles (static) for a professional cinematic look. Use "mixed" often — it creates the most striking visual effect.
COLOR GRADING GUIDE: "warm"=golden/sunset feel, "cool"=blue/moody, "cinematic"=desaturated+high contrast film look, "vibrant"=punchy saturated, "desaturated"=muted tones, "none"=keep original.
SPEED GUIDE: Use slow-mo (0.5-0.75) for beautiful/dramatic moments. Use speedup (1.25-1.5) for montage/transition shots. Keep most clips at 1.0.
TRIM GUIDE: Trim dead air, hesitation, or boring sections from start/end. Keep trims under half the clip duration. Use 0 if the clip is tight already.
SUBCLIPS GUIDE: Use subClips when a clip has clearly distinct sections (e.g., first 2s boring setup → then great action). List ranges in chronological order. Each segment gets its own speedFactor. If the clip is solid throughout, use null.

Every suggestedOrder must be unique (1 through ${allShots.length}). Every shotId must appear exactly once.`;

  try {
    console.log(`[Agent] Resequencing ${allShots.length} shots with captions...`);
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const text = response.text || "";
    const cleanedText = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

    const result = JSON.parse(cleanedText);
    if (!Array.isArray(result) || result.length !== allShots.length) {
      throw new Error("Invalid sequence response: wrong number of entries");
    }

    const shotIds = new Set(allShots.map(s => s.shotId));
    const orders = new Set<number>();

    for (const entry of result) {
      if (!shotIds.has(entry.shotId)) throw new Error(`Unknown shotId: ${entry.shotId}`);
      if (orders.has(entry.suggestedOrder)) throw new Error(`Duplicate order: ${entry.suggestedOrder}`);
      orders.add(entry.suggestedOrder);
    }

    console.log(`[Agent] Sequencing complete. Order: ${result.map((r: any) => `Shot${r.shotId}→#${r.suggestedOrder}`).join(", ")}`);

    return result.map((entry: any) => {
      let subClips: Array<{ start: number; end: number; speedFactor: number }> | null = null;
      if (Array.isArray(entry.subClips) && entry.subClips.length > 0) {
        const validated = entry.subClips
          .filter((sc: any) =>
            typeof sc.start === "number" &&
            typeof sc.end === "number" &&
            sc.start >= 0 &&
            sc.end > sc.start
          )
          .map((sc: any) => ({
            start: Math.max(0, sc.start),
            end: Math.max(sc.start + 0.1, sc.end),
            speedFactor: Math.min(2.0, Math.max(0.25, sc.speedFactor || 1.0)),
          }));
        subClips = validated.length > 0 ? validated : null;
      }

      return {
        shotId: entry.shotId,
        suggestedOrder: entry.suggestedOrder,
        suggestedTransition: entry.suggestedTransition || "cut",
        sequenceReason: entry.sequenceReason || "Sequence determined by AI",
        caption: entry.caption || "",
        speedFactor: Math.min(2.0, Math.max(0.25, entry.speedFactor || 1.0)),
        colorGrade: ["warm", "cool", "cinematic", "vibrant", "desaturated", "none"].includes(entry.colorGrade) ? entry.colorGrade : "none",
        trimStart: Math.max(0, entry.trimStart || 0),
        trimEnd: Math.max(0, entry.trimEnd || 0),
        captionStyle: ["static", "fade", "typewriter", "pop", "bold", "highlight", "mixed", "glow"].includes(entry.captionStyle) ? entry.captionStyle : "mixed",
        captionSize: ["small", "normal", "large"].includes(entry.captionSize) ? entry.captionSize : "normal",
        subClips,
      };
    });
  } catch (error) {
    console.error("[Agent] Resequencing error:", error);
    return allShots.map((s, i) => ({
      shotId: s.shotId,
      suggestedOrder: i + 1,
      suggestedTransition: i === 0 ? "fade in" : "cut",
      sequenceReason: "Fallback order — resequencing failed",
      caption: "",
      speedFactor: 1.0,
      colorGrade: "none",
      trimStart: 0,
      trimEnd: 0,
      captionStyle: "static",
      captionSize: "normal",
    }));
  }
}

async function generateSingleCaption(
  sceneDescription: string,
  projectDescription: string,
  styleTemplate: { captionFormat: string; tone: string } | null
): Promise<string> {
  const styleHint = styleTemplate
    ? `Match this caption style: ${styleTemplate.captionFormat}. Tone: ${styleTemplate.tone}.`
    : "Write a short, evocative caption (under 8 words).";

  const context = projectDescription ? `Project context: "${projectDescription}". ` : "";

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `${context}Scene: "${sceneDescription}". ${styleHint}

IMPORTANT: Do NOT describe what's in the scene. The viewer can already see it. Instead, write narrative text that tells a story or evokes emotion. Think like a filmmaker writing voiceover, not a tour guide labeling rooms.
BAD: "A view of the hallway" or "The study room"
GOOD: "Where it all begins" or "The quiet before the storm"

Respond with ONLY the caption text, nothing else.`,
    });
    return (response.text || "").trim().replace(/^["']|["']$/g, "");
  } catch {
    return "";
  }
}

export interface EditReviewResult {
  overallScore: number;
  captionQuality: string;
  sequenceQuality: string;
  transitionQuality: string;
  styleConsistency: string;
  pacingNotes: string;
  improvements: string;
  reorderedSequence: number[] | null;
  shotFixes: { shotId: number; issue: string; fixedCaption?: string; fixedTransition?: string; fixedSpeed?: number; fixedColorGrade?: string; fixedTrimStart?: number; fixedTrimEnd?: number; fixedCaptionStyle?: string; fixedCaptionSize?: string }[];
}

export async function deliberateOnEdit(
  allShots: { shotId: number; sceneDescription: string; detectedMood: string; qualityScore: number; tags: string[]; caption: string; suggestedOrder: number; suggestedTransition: string; duration: number | null }[],
  projectDescription: string,
  projectGenre: string,
  projectMood: string,
  styleTemplate: { pacing: string; captionFormat: string; transitionStyle: string; textPlacement: string; tone: string; sequencingStyle: string } | null,
  previousReviews: string[]
): Promise<EditReviewResult> {
  const sorted = [...allShots].sort((a, b) => a.suggestedOrder - b.suggestedOrder);

  const shotsDescription = sorted.map((s: any) =>
    `SHOT_ID=${s.shotId} [Order #${s.suggestedOrder}]: "${s.sceneDescription}" | mood: ${s.detectedMood} | quality: ${(s.qualityScore * 100).toFixed(0)}% | duration: ${s.duration?.toFixed(1) || "?"}s | transition: ${s.suggestedTransition} | caption: "${s.caption}" | captionStyle: ${s.captionStyle || "static"} | captionSize: ${s.captionSize || "normal"} | speed: ${s.speedFactor || 1.0}x | color: ${s.colorGrade || "none"} | trim: ${s.trimStart || 0}s-${s.trimEnd || 0}s`
  ).join("\n");

  const styleContext = styleTemplate
    ? `\nEDITING STYLE TO MATCH:
- Pacing: ${styleTemplate.pacing}
- Caption format: ${styleTemplate.captionFormat}
- Transitions: ${styleTemplate.transitionStyle}
- Tone: ${styleTemplate.tone}
- Sequencing: ${styleTemplate.sequencingStyle}`
    : "";

  const previousContext = previousReviews.length > 0
    ? `\nPREVIOUS REVIEW FEEDBACK (check if these were addressed):\n${previousReviews.map((r, i) => `Round ${i + 1}: ${r}`).join("\n")}`
    : "";

  const prompt = `You are Agent 4: the Edit Quality Reviewer. You are a meticulous senior editor who deliberates over every detail of this edit. Your job is to critically evaluate the current state of the edit and ACTIVELY FIX issues.

PROJECT: ${projectGenre} film, "${projectMood}" mood. ${projectDescription ? `Context: "${projectDescription}"` : ""}${styleContext}${previousContext}

CURRENT EDIT STATE:
${shotsDescription}

DELIBERATE on each of these aspects step by step:

1. STORYTELLING — Do the captions tell a STORY or do they just describe what's on screen? Captions should be narrative voiceover, NOT labels. "Walking through the hall" is BAD. "Where it all begins" is GOOD. Rewrite any descriptive or generic captions into story-driven narration. There should be a clear narrative arc: hook → build → payoff.
2. CAPTION VISUAL STYLES — Are the caption styles visually striking? PREFER "mixed" (two-line split with bold+italic), "bold" (uppercase heavy shadow), "highlight" (golden accent), "glow" (luminous) over plain "static". Also consider "typewriter" for reveals, "fade" for calm, "pop" for energy. Are sizes right (large for pivotal moments, small for subtle beats)?
3. SEQUENCE — Does the shot order tell a coherent story? Is there a strong hook opening? Does it build emotional momentum? Is the ending a satisfying payoff or cliffhanger?
4. TRANSITIONS — Are transition choices appropriate between each pair of shots? Do they match the style template? (use "cut", "dissolve", or "fade")
5. STYLE CONSISTENCY — Does the overall edit match the editing style template? Or is it generic?
6. PACING & SPEED — Given shot durations, does the pacing feel right? Should any shots be slowed down for dramatic weight or sped up for energy?
7. COLOR GRADING — Do the color grades enhance each story beat's emotion? Should any be changed?
8. TRIMMING — Are any clips too long with dead air? Should trims be adjusted to tighten the narrative?

For EVERY shot that has an issue, provide a concrete fix.

CRITICAL REORDERING RULE: If you want to change the order of ANY shot, you MUST provide a COMPLETE reordering of ALL shots in the "reorderedSequence" field. This must be an array with ALL shot IDs in the new order. Partial reorderings break the system. If you don't want to change the order, omit "reorderedSequence" entirely.

Respond with ONLY valid JSON (no markdown, no code blocks):
{
  "overallScore": 0.0 to 1.0 (be honest and critical),
  "captionQuality": "Detailed assessment of caption quality and consistency",
  "sequenceQuality": "Assessment of the narrative flow and shot ordering",
  "transitionQuality": "Assessment of transition choices between shots",
  "styleConsistency": "How well the edit matches the style template (or general best practices if no template)",
  "pacingNotes": "Pacing rhythm analysis based on shot durations, speed choices, and content",
  "improvements": "Top 3 most impactful changes that would elevate this edit",
  "reorderedSequence": [<SHOT_ID_first>, <SHOT_ID_second>, ...] or omit if current order is fine,
  "shotFixes": [
    {
      "shotId": <SHOT_ID>,
      "issue": "What's wrong with this shot's current edit",
      "fixedCaption": "Better caption if caption needs fixing (omit if fine)",
      "fixedTransition": "Better transition: cut, dissolve, or fade (omit if fine)",
      "fixedSpeed": 1.0 (new speed factor if speed should change, omit if fine),
      "fixedColorGrade": "color grade if it should change (omit if fine)",
      "fixedTrimStart": 0.0 (new trim start if it should change, omit if fine),
      "fixedTrimEnd": 0.0 (new trim end if it should change, omit if fine),
      "fixedCaptionStyle": "static" or "fade" or "typewriter" or "pop" or "bold" or "highlight" or "mixed" or "glow" (omit if fine),
      "fixedCaptionSize": "small" or "normal" or "large" (omit if fine)
    }
  ]
}

CAPTION STYLE GUIDE:
- "static"=plain text always visible
- "fade"=smooth fade in/out — for calm/elegant
- "typewriter"=characters type in — for dramatic reveals
- "pop"=text pops in with scale burst — for energetic/punchy
- "bold"=UPPERCASE bold with heavy shadow — for powerful hooks/impactful moments
- "highlight"=golden/yellow accent with shadow — for key reveals/emotional highlights
- "mixed"=two-line split: bold uppercase + italic serif in gold — for storytelling (best visual style)
- "glow"=luminous layered glow — for dreamy/atmospheric/magical
PREFER bold/highlight/mixed/glow for professional cinematic look. If a shot uses "static", consider upgrading to a visual style.
CAPTION SIZE GUIDE: "large"=big impactful text, "normal"=standard, "small"=subtle for quick cuts.

Be CRITICAL. A score above 0.85 means the edit is truly excellent. Most first passes should score 0.5-0.7. Only include shots in shotFixes that actually have issues.`;

  try {
    console.log(`[Review Agent] Deliberating on edit with ${allShots.length} shots (round ${previousReviews.length + 1})...`);
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const text = response.text || "";
    const cleanedText = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
    const result = JSON.parse(cleanedText);

    console.log(`[Review Agent] Review complete. Score: ${result.overallScore}, Fixes: ${result.shotFixes?.length || 0} shots`);

    const reorderedSequence = Array.isArray(result.reorderedSequence) && result.reorderedSequence.length === allShots.length
      ? result.reorderedSequence
      : null;

    if (reorderedSequence) {
      console.log(`[Review Agent] Proposing full reorder: ${reorderedSequence.join(" → ")}`);
    }

    return {
      overallScore: Math.min(1, Math.max(0, result.overallScore || 0.5)),
      captionQuality: result.captionQuality || "Assessment unavailable",
      sequenceQuality: result.sequenceQuality || "Assessment unavailable",
      transitionQuality: result.transitionQuality || "Assessment unavailable",
      styleConsistency: result.styleConsistency || "Assessment unavailable",
      pacingNotes: result.pacingNotes || "Assessment unavailable",
      improvements: result.improvements || "No specific improvements suggested",
      reorderedSequence,
      shotFixes: Array.isArray(result.shotFixes) ? result.shotFixes : [],
    };
  } catch (error) {
    console.error("[Review Agent] Deliberation error:", error);
    return {
      overallScore: 0.5,
      captionQuality: "Review could not be completed",
      sequenceQuality: "Review could not be completed",
      transitionQuality: "Review could not be completed",
      styleConsistency: "Review could not be completed",
      pacingNotes: "Review could not be completed",
      improvements: "Review could not be completed",
      reorderedSequence: null,
      shotFixes: [],
    };
  }
}

export async function deliberateForRedo(
  allShots: { shotId: number; sceneDescription: string; detectedMood: string; qualityScore: number; tags: string[]; caption: string; suggestedOrder: number; suggestedTransition: string; duration: number | null }[],
  projectDescription: string,
  projectGenre: string,
  projectMood: string,
  previousEditSummary: string,
  styleTemplate: { pacing: string; captionFormat: string; transitionStyle: string; textPlacement: string; tone: string; sequencingStyle: string } | null
): Promise<EditReviewResult> {
  const sorted = [...allShots].sort((a, b) => a.suggestedOrder - b.suggestedOrder);

  const shotsDescription = sorted.map((s: any) =>
    `SHOT_ID=${s.shotId} [Order #${s.suggestedOrder}]: "${s.sceneDescription}" | mood: ${s.detectedMood} | quality: ${(s.qualityScore * 100).toFixed(0)}% | duration: ${s.duration?.toFixed(1) || "?"}s | transition: ${s.suggestedTransition} | caption: "${s.caption}" | captionStyle: ${s.captionStyle || "static"} | captionSize: ${s.captionSize || "normal"} | speed: ${s.speedFactor || 1.0}x | color: ${s.colorGrade || "none"} | trim: ${s.trimStart || 0}s-${s.trimEnd || 0}s`
  ).join("\n");

  const styleContext = styleTemplate
    ? `\nEDITING STYLE TO MATCH:
- Pacing: ${styleTemplate.pacing}
- Caption format: ${styleTemplate.captionFormat}
- Transitions: ${styleTemplate.transitionStyle}
- Tone: ${styleTemplate.tone}
- Sequencing: ${styleTemplate.sequencingStyle}`
    : "";

  const prompt = `You are Agent 4: the Edit Quality Reviewer. The user just hit REDO — they are UNHAPPY with the previous video output. Your job is to figure out what went wrong and make SIGNIFICANT changes to improve the edit.

PROJECT: ${projectGenre} film, "${projectMood}" mood. ${projectDescription ? `Context: "${projectDescription}"` : ""}${styleContext}

PREVIOUS EDIT SUMMARY (this is what the user rejected):
"${previousEditSummary}"

CURRENT EDIT STATE (the shots/captions/sequence that produced the rejected video):
${shotsDescription}

The user clicked REDO because something was wrong — likely the captions were BORING and DESCRIPTIVE instead of telling a story. YOU MUST make meaningful changes. Don't return the same edit. Specifically:
1. COMPLETELY REWRITE captions as STORY NARRATION — do NOT describe what's on screen. Tell a story the viewer feels. "Walking through the hall" → "Where legends are made". "The lounge" → "The place nobody talks about". Build a narrative arc: hook → build → payoff
2. RECONSIDER the sequence — what order tells the most compelling story? Start with intrigue, build tension, end with impact
3. FIX transitions — use "cut", "dissolve", or "fade"
4. CHANGE caption styles — use visually stunning styles: "mixed" for storytelling, "bold" for hooks, "highlight" for reveals, "glow" for atmosphere
5. ADJUST caption sizes — large for pivotal story moments, small for subtle beats
6. CHANGE speed factors — slow-mo for dramatic weight, speedup for montage energy
7. CHANGE color grading — match the emotional arc (warm for nostalgia, cool for mystery, cinematic for drama)
8. ADJUST trims — cut dead air to keep narrative tight
9. Keep captions SHORT (under 8 words) — punchy, evocative, story-driven

CRITICAL REORDERING RULE: If you want to change the order of ANY shot, you MUST provide a COMPLETE reordering of ALL shots in the "reorderedSequence" field.

Respond with ONLY valid JSON (no markdown, no code blocks):
{
  "overallScore": 0.0 to 1.0,
  "captionQuality": "What was wrong with captions and how you fixed them",
  "sequenceQuality": "What was wrong with sequence and how you fixed it",
  "transitionQuality": "Transition assessment",
  "styleConsistency": "Style match assessment",
  "pacingNotes": "Pacing assessment",
  "improvements": "The 3 biggest changes you made in this redo pass",
  "reorderedSequence": [<SHOT_ID_first>, <SHOT_ID_second>, ...] or omit if keeping current order,
  "shotFixes": [
    {
      "shotId": <SHOT_ID>,
      "issue": "What was wrong",
      "fixedCaption": "New shorter caption (REQUIRED for every shot — rewrite ALL captions)",
      "fixedTransition": "New transition if needed (cut, dissolve, fade)",
      "fixedSpeed": 1.0 (new speed if changing, omit if fine),
      "fixedColorGrade": "new color grade if changing (omit if fine)",
      "fixedTrimStart": 0.0 (new trim start if changing, omit if fine),
      "fixedTrimEnd": 0.0 (new trim end if changing, omit if fine),
      "fixedCaptionStyle": "static" or "fade" or "typewriter" or "pop" or "bold" or "highlight" or "mixed" or "glow" (try striking visual styles!),
      "fixedCaptionSize": "small" or "normal" or "large" (try different sizes)
    }
  ]
}

CAPTION STYLE GUIDE:
- "bold"=UPPERCASE bold with heavy shadow — powerful hooks
- "highlight"=golden/yellow accent — key reveals
- "mixed"=two-line split typography (bold + italic serif in gold) — BEST visual style, use often
- "glow"=luminous layered glow — dreamy/atmospheric
- "fade"=smooth fade in/out, "typewriter"=type-in effect, "pop"=scale burst, "static"=plain
STRONGLY PREFER bold/highlight/mixed/glow over static/fade for a professional cinematic look. The user wants visually stunning captions like social media reels.
CAPTION SIZE GUIDE: "large"=big impactful text, "normal"=standard, "small"=subtle.

IMPORTANT: Include EVERY shot in shotFixes with a rewritten caption AND consider changing speed/color/trim/captionStyle/captionSize. The user wants a noticeably different result.`;

  try {
    console.log(`[Review Agent] REDO deliberation for ${allShots.length} shots...`);
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const text = response.text || "";
    const cleanedText = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
    const result = JSON.parse(cleanedText);

    const reorderedSequence = Array.isArray(result.reorderedSequence) && result.reorderedSequence.length === allShots.length
      ? result.reorderedSequence
      : null;

    console.log(`[Review Agent] REDO review complete. Score: ${result.overallScore}, Fixes: ${result.shotFixes?.length || 0}, Reorder: ${reorderedSequence ? "yes" : "no"}`);

    return {
      overallScore: Math.min(1, Math.max(0, result.overallScore || 0.5)),
      captionQuality: result.captionQuality || "Assessment unavailable",
      sequenceQuality: result.sequenceQuality || "Assessment unavailable",
      transitionQuality: result.transitionQuality || "Assessment unavailable",
      styleConsistency: result.styleConsistency || "Assessment unavailable",
      pacingNotes: result.pacingNotes || "Assessment unavailable",
      improvements: result.improvements || "No specific improvements suggested",
      reorderedSequence,
      shotFixes: Array.isArray(result.shotFixes) ? result.shotFixes : [],
    };
  } catch (error) {
    console.error("[Review Agent] REDO deliberation error:", error);
    return {
      overallScore: 0.5,
      captionQuality: "Review could not be completed",
      sequenceQuality: "Review could not be completed",
      transitionQuality: "Review could not be completed",
      styleConsistency: "Review could not be completed",
      pacingNotes: "Review could not be completed",
      improvements: "Review could not be completed",
      reorderedSequence: null,
      shotFixes: [],
    };
  }
}

export async function generateEditSummary(
  analyses: VideoAnalysisResult[],
  projectGenre: string,
  projectMood: string
): Promise<string> {
  const shotsInfo = analyses.map((a, i) =>
    `Shot ${i + 1}: ${a.sceneDescription} | Mood: ${a.detectedMood} | Quality: ${(a.qualityScore * 100).toFixed(0)}% | Transition: ${a.suggestedTransition} | Caption: "${a.caption}"`
  ).join("\n");

  const prompt = `You are a professional film editor. Here's the analysis of all shots in a ${projectGenre} film with a "${projectMood}" mood:

${shotsInfo}

Provide a brief professional edit summary (3-5 sentences) covering:
1. Overall narrative flow assessment
2. Pacing recommendations
3. Caption consistency notes
4. Final sequence assessment

Keep it concise and actionable, like notes from an editor to a director.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    return response.text || "Edit summary generation failed.";
  } catch (error) {
    console.error("Edit summary error:", error);
    return "Edit summary unavailable. Review individual shot analyses for details.";
  }
}
