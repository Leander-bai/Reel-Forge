import { sql } from "drizzle-orm";
import { pgTable, text, varchar, serial, integer, timestamp, jsonb, real, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const styleTemplates = pgTable("style_templates", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  sourceFileName: text("source_file_name").notNull(),
  status: text("status").notNull().default("analyzing"),
  pacing: text("pacing"),
  captionFormat: text("caption_format"),
  transitionStyle: text("transition_style"),
  textPlacement: text("text_placement"),
  tone: text("tone"),
  sequencingStyle: text("sequencing_style"),
  rawAnalysis: text("raw_analysis"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  genre: text("genre").notNull().default("drama"),
  mood: text("mood").notNull().default("neutral"),
  styleTemplateId: integer("style_template_id").references(() => styleTemplates.id),
  status: text("status").notNull().default("recording"),
  editSummary: text("edit_summary"),
  finalVideoFileName: text("final_video_file_name"),
  musicFileName: text("music_file_name"),
  musicVolume: real("music_volume").default(0.8),
  muteOriginalAudio: boolean("mute_original_audio").default(false),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const shots = pgTable("shots", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull(),
  fileName: text("file_name").notNull(),
  duration: real("duration"),
  status: text("status").notNull().default("uploading"),
  thumbnailUrl: text("thumbnail_url"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export type SubClip = { start: number; end: number; speedFactor: number };

export const shotAnalyses = pgTable("shot_analyses", {
  id: serial("id").primaryKey(),
  shotId: integer("shot_id").notNull().references(() => shots.id, { onDelete: "cascade" }),
  sceneDescription: text("scene_description"),
  detectedMood: text("detected_mood"),
  suggestedTransition: text("suggested_transition"),
  qualityScore: real("quality_score"),
  tags: text("tags").array(),
  editNotes: text("edit_notes"),
  suggestedOrder: integer("suggested_order"),
  sequenceReason: text("sequence_reason"),
  caption: text("caption"),
  speedFactor: real("speed_factor").default(1.0),
  colorGrade: text("color_grade").default("none"),
  trimStart: real("trim_start").default(0),
  trimEnd: real("trim_end").default(0),
  captionStyle: text("caption_style").default("static"),
  captionSize: text("caption_size").default("normal"),
  subClips: jsonb("sub_clips").$type<SubClip[]>(),
  clipVolume: real("clip_volume").default(1.0),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertStyleTemplateSchema = createInsertSchema(styleTemplates).omit({
  id: true,
  createdAt: true,
  status: true,
});

export const insertProjectSchema = createInsertSchema(projects).omit({
  id: true,
  createdAt: true,
  status: true,
  editSummary: true,
  finalVideoFileName: true,
  musicFileName: true,
  musicVolume: true,
  muteOriginalAudio: true,
});

export const insertShotSchema = createInsertSchema(shots).omit({
  id: true,
  createdAt: true,
});

export const editReviews = pgTable("edit_reviews", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  round: integer("round").notNull().default(1),
  overallScore: real("overall_score"),
  captionQuality: text("caption_quality"),
  sequenceQuality: text("sequence_quality"),
  transitionQuality: text("transition_quality"),
  styleConsistency: text("style_consistency"),
  pacingNotes: text("pacing_notes"),
  improvements: text("improvements"),
  shotFixes: jsonb("shot_fixes"),
  status: text("status").notNull().default("reviewing"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

const subClipZodSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  speedFactor: z.number().min(0.25).max(2.0),
}).refine((sc) => sc.start < sc.end, { message: "start must be less than end" });

export const insertShotAnalysisSchema = createInsertSchema(shotAnalyses).omit({
  id: true,
  createdAt: true,
}).extend({
  subClips: z.array(subClipZodSchema).nullable().optional(),
});

export const insertEditReviewSchema = createInsertSchema(editReviews).omit({
  id: true,
  createdAt: true,
});

export type StyleTemplate = typeof styleTemplates.$inferSelect;
export type InsertStyleTemplate = z.infer<typeof insertStyleTemplateSchema>;
export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Shot = typeof shots.$inferSelect;
export type InsertShot = z.infer<typeof insertShotSchema>;
export type ShotAnalysis = typeof shotAnalyses.$inferSelect;
export type InsertShotAnalysis = z.infer<typeof insertShotAnalysisSchema>;
export type EditReview = typeof editReviews.$inferSelect;
export type InsertEditReview = z.infer<typeof insertEditReviewSchema>;

export type ShotWithAnalysis = Shot & {
  analysis?: ShotAnalysis | null;
};

export type ProjectWithShots = Project & {
  shots: ShotWithAnalysis[];
};
