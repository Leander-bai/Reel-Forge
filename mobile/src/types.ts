export interface StyleTemplate {
  id: number;
  title: string;
  sourceFileName: string;
  status: string;
  pacing: string | null;
  captionFormat: string | null;
  transitionStyle: string | null;
  textPlacement: string | null;
  tone: string | null;
  sequencingStyle: string | null;
  rawAnalysis: string | null;
  createdAt: string;
}

export interface ShotAnalysis {
  id: number;
  shotId: number;
  sceneDescription: string | null;
  detectedMood: string | null;
  suggestedTransition: string | null;
  qualityScore: number | null;
  tags: string[] | null;
  editNotes: string | null;
  suggestedOrder: number | null;
  sequenceReason: string | null;
  caption: string | null;
  speedFactor: number | null;
  colorGrade: string | null;
  trimStart: number | null;
  trimEnd: number | null;
  captionStyle: string | null;
  captionSize: string | null;
  createdAt: string;
}

export interface Shot {
  id: number;
  projectId: number;
  orderIndex: number;
  fileName: string;
  duration: number | null;
  status: string;
  thumbnailUrl: string | null;
  createdAt: string;
  analysis: ShotAnalysis | null;
}

export interface Project {
  id: number;
  title: string;
  description: string | null;
  genre: string;
  mood: string;
  styleTemplateId: number | null;
  status: string;
  editSummary: string | null;
  finalVideoFileName: string | null;
  createdAt: string;
}

export interface EditReview {
  id: number;
  projectId: number;
  round: number;
  overallScore: number | null;
  captionQuality: string | null;
  sequenceQuality: string | null;
  transitionQuality: string | null;
  styleConsistency: string | null;
  pacingNotes: string | null;
  improvements: string | null;
  shotFixes: any[] | null;
  status: string;
  createdAt: string;
}

export interface ProjectWithShots extends Project {
  shots: Shot[];
}
