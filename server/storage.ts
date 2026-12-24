import { db } from "./db";
import { projects, shots, shotAnalyses, styleTemplates, editReviews } from "@shared/schema";
import type { Project, InsertProject, Shot, InsertShot, ShotAnalysis, InsertShotAnalysis, ShotWithAnalysis, ProjectWithShots, StyleTemplate, InsertStyleTemplate, EditReview, InsertEditReview } from "@shared/schema";
import { eq, asc, desc } from "drizzle-orm";

export interface IStorage {
  createStyleTemplate(data: InsertStyleTemplate): Promise<StyleTemplate>;
  getStyleTemplate(id: number): Promise<StyleTemplate | undefined>;
  getAllStyleTemplates(): Promise<StyleTemplate[]>;
  updateStyleTemplate(id: number, data: Partial<StyleTemplate>): Promise<StyleTemplate | undefined>;
  deleteStyleTemplate(id: number): Promise<void>;

  createProject(data: InsertProject): Promise<Project>;
  getProject(id: number): Promise<Project | undefined>;
  getProjectWithShots(id: number): Promise<ProjectWithShots | undefined>;
  getAllProjects(): Promise<Project[]>;
  updateProjectStatus(id: number, status: string, editSummary?: string, finalVideoFileName?: string): Promise<Project | undefined>;
  updateProjectMusic(id: number, data: { musicFileName?: string | null; musicVolume?: number; muteOriginalAudio?: boolean }): Promise<Project | undefined>;
  deleteProject(id: number): Promise<void>;

  createShot(data: InsertShot): Promise<Shot>;
  getShot(id: number): Promise<Shot | undefined>;
  getShotsByProject(projectId: number): Promise<ShotWithAnalysis[]>;
  updateShotStatus(id: number, status: string): Promise<Shot | undefined>;
  updateShotThumbnail(id: number, thumbnailUrl: string): Promise<Shot | undefined>;
  updateShotDuration(id: number, duration: number): Promise<Shot | undefined>;
  deleteShot(id: number): Promise<void>;

  createShotAnalysis(data: InsertShotAnalysis): Promise<ShotAnalysis>;
  getShotAnalysis(shotId: number): Promise<ShotAnalysis | undefined>;
  updateShotAnalysis(shotId: number, data: Partial<InsertShotAnalysis>): Promise<ShotAnalysis | undefined>;

  createEditReview(data: InsertEditReview): Promise<EditReview>;
  getEditReviewsByProject(projectId: number): Promise<EditReview[]>;
  getLatestEditReview(projectId: number): Promise<EditReview | undefined>;
  updateEditReview(id: number, data: Partial<EditReview>): Promise<EditReview | undefined>;
}

export class DatabaseStorage implements IStorage {
  async createStyleTemplate(data: InsertStyleTemplate): Promise<StyleTemplate> {
    const [template] = await db.insert(styleTemplates).values(data).returning();
    return template;
  }

  async getStyleTemplate(id: number): Promise<StyleTemplate | undefined> {
    const [template] = await db.select().from(styleTemplates).where(eq(styleTemplates.id, id));
    return template;
  }

  async getAllStyleTemplates(): Promise<StyleTemplate[]> {
    return db.select().from(styleTemplates).orderBy(desc(styleTemplates.createdAt));
  }

  async updateStyleTemplate(id: number, data: Partial<StyleTemplate>): Promise<StyleTemplate | undefined> {
    const [template] = await db.update(styleTemplates).set(data).where(eq(styleTemplates.id, id)).returning();
    return template;
  }

  async deleteStyleTemplate(id: number): Promise<void> {
    await db.delete(styleTemplates).where(eq(styleTemplates.id, id));
  }

  async createProject(data: InsertProject): Promise<Project> {
    const [project] = await db.insert(projects).values(data).returning();
    return project;
  }

  async getProject(id: number): Promise<Project | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    return project;
  }

  async getProjectWithShots(id: number): Promise<ProjectWithShots | undefined> {
    const project = await this.getProject(id);
    if (!project) return undefined;
    const projectShots = await this.getShotsByProject(id);
    return { ...project, shots: projectShots };
  }

  async getAllProjects(): Promise<Project[]> {
    return db.select().from(projects).orderBy(desc(projects.createdAt));
  }

  async updateProjectStatus(id: number, status: string, editSummary?: string, finalVideoFileName?: string): Promise<Project | undefined> {
    const updateData: Record<string, any> = { status };
    if (editSummary !== undefined) updateData.editSummary = editSummary;
    if (finalVideoFileName !== undefined) updateData.finalVideoFileName = finalVideoFileName;
    const [project] = await db.update(projects).set(updateData).where(eq(projects.id, id)).returning();
    return project;
  }

  async updateProjectMusic(id: number, data: { musicFileName?: string | null; musicVolume?: number; muteOriginalAudio?: boolean }): Promise<Project | undefined> {
    const [project] = await db.update(projects).set(data).where(eq(projects.id, id)).returning();
    return project;
  }

  async deleteProject(id: number): Promise<void> {
    await db.delete(projects).where(eq(projects.id, id));
  }

  async createShot(data: InsertShot): Promise<Shot> {
    const [shot] = await db.insert(shots).values(data).returning();
    return shot;
  }

  async getShot(id: number): Promise<Shot | undefined> {
    const [shot] = await db.select().from(shots).where(eq(shots.id, id));
    return shot;
  }

  async getShotsByProject(projectId: number): Promise<ShotWithAnalysis[]> {
    const projectShots = await db.select().from(shots).where(eq(shots.projectId, projectId)).orderBy(asc(shots.orderIndex));
    const result: ShotWithAnalysis[] = [];
    for (const shot of projectShots) {
      const analysis = await this.getShotAnalysis(shot.id);
      result.push({ ...shot, analysis: analysis || null });
    }
    return result;
  }

  async updateShotStatus(id: number, status: string): Promise<Shot | undefined> {
    const [shot] = await db.update(shots).set({ status }).where(eq(shots.id, id)).returning();
    return shot;
  }

  async updateShotThumbnail(id: number, thumbnailUrl: string): Promise<Shot | undefined> {
    const [shot] = await db.update(shots).set({ thumbnailUrl }).where(eq(shots.id, id)).returning();
    return shot;
  }

  async updateShotDuration(id: number, duration: number): Promise<Shot | undefined> {
    const [shot] = await db.update(shots).set({ duration }).where(eq(shots.id, id)).returning();
    return shot;
  }

  async deleteShot(id: number): Promise<void> {
    await db.delete(shots).where(eq(shots.id, id));
  }

  async createShotAnalysis(data: InsertShotAnalysis): Promise<ShotAnalysis> {
    const [analysis] = await db.insert(shotAnalyses).values(data).returning();
    return analysis;
  }

  async getShotAnalysis(shotId: number): Promise<ShotAnalysis | undefined> {
    const [analysis] = await db.select().from(shotAnalyses).where(eq(shotAnalyses.shotId, shotId));
    return analysis;
  }

  async updateShotAnalysis(shotId: number, data: Partial<InsertShotAnalysis>): Promise<ShotAnalysis | undefined> {
    const [analysis] = await db.update(shotAnalyses).set(data).where(eq(shotAnalyses.shotId, shotId)).returning();
    return analysis;
  }

  async createEditReview(data: InsertEditReview): Promise<EditReview> {
    const [review] = await db.insert(editReviews).values(data).returning();
    return review;
  }

  async getEditReviewsByProject(projectId: number): Promise<EditReview[]> {
    return db.select().from(editReviews).where(eq(editReviews.projectId, projectId)).orderBy(asc(editReviews.round));
  }

  async getLatestEditReview(projectId: number): Promise<EditReview | undefined> {
    const [review] = await db.select().from(editReviews).where(eq(editReviews.projectId, projectId)).orderBy(desc(editReviews.round)).limit(1);
    return review;
  }

  async updateEditReview(id: number, data: Partial<EditReview>): Promise<EditReview | undefined> {
    const [review] = await db.update(editReviews).set(data).where(eq(editReviews.id, id)).returning();
    return review;
  }
}

export const storage = new DatabaseStorage();
