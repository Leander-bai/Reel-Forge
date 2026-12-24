import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { Project, StyleTemplate } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Plus, Film, Trash2, Clock, CheckCircle2, Video,
  Upload, Loader2, Palette, AlertCircle, ChevronDown, Clapperboard
} from "lucide-react";
import bgImage from "@assets/截屏2026-03-08_13.50.48_1772992250676.png";

const genres = [
  "drama", "comedy", "action", "horror", "documentary",
  "thriller", "romance", "sci-fi", "adventure", "music-video", "vlog", "tour",
];

const moods = [
  "neutral", "tense", "joyful", "melancholic", "energetic",
  "serene", "dramatic", "mysterious", "romantic", "dark", "casual", "professional",
];

function statusIcon(status: string) {
  switch (status) {
    case "recording": return <Video className="w-3 h-3" />;
    case "editing": return <Clock className="w-3 h-3" />;
    case "complete": return <CheckCircle2 className="w-3 h-3" />;
    default: return <Film className="w-3 h-3" />;
  }
}

export default function Home() {
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [genre, setGenre] = useState("vlog");
  const [mood, setMood] = useState("casual");
  const [selectedStyleId, setSelectedStyleId] = useState<string>("");

  const [styleTitle, setStyleTitle] = useState("");
  const [isUploadingStyle, setIsUploadingStyle] = useState(false);
  const [expandedStyles, setExpandedStyles] = useState<Set<number>>(new Set());

  const { data: projects, isLoading: projectsLoading } = useQuery<Project[]>({
    queryKey: ["/api/projects"],
  });

  const { data: styleTemplates, isLoading: stylesLoading } = useQuery<StyleTemplate[]>({
    queryKey: ["/api/style-templates"],
    refetchInterval: 5000,
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const body: Record<string, any> = { title, description, genre, mood };
      const parsedStyleId = parseInt(selectedStyleId);
      if (!isNaN(parsedStyleId) && parsedStyleId > 0) body.styleTemplateId = parsedStyleId;
      const res = await apiRequest("POST", "/api/projects", body);
      return res.json();
    },
    onSuccess: (project: Project) => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      setOpen(false);
      setTitle("");
      setDescription("");
      navigate(`/editor/${project.id}`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/projects/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
    },
  });

  const deleteStyleMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/style-templates/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/style-templates"] });
    },
  });

  const handleStyleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingStyle(true);
    try {
      const formData = new FormData();
      formData.append("video", file);
      formData.append("title", styleTitle || "My Editing Style");

      const res = await fetch("/api/style-templates", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (!res.ok) throw new Error("Upload failed");

      queryClient.invalidateQueries({ queryKey: ["/api/style-templates"] });
      setStyleTitle("");
    } catch (error) {
      console.error("Style upload error:", error);
    } finally {
      setIsUploadingStyle(false);
      e.target.value = "";
    }
  };

  const toggleStyleExpanded = (id: number) => {
    setExpandedStyles(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const readyTemplates = styleTemplates?.filter(t => t.status === "ready") || [];

  return (
    <div className="rf-page min-h-screen relative overflow-hidden">
      <div className="rf-bg" style={{ backgroundImage: `url(${bgImage})` }} />

      <div className="relative z-10">
        <header className="flex flex-col items-center pt-12 pb-8 px-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="rf-logo-icon">
              <Clapperboard className="w-7 h-7 text-white" />
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight">
              ReelForge
            </h1>
          </div>
          <p className="text-white/80 text-base md:text-lg italic">
            AI-powered editing — teach your style, sequence your clips.
          </p>
        </header>

        <div className="max-w-4xl mx-auto px-6 pb-16 flex flex-col gap-10">
          <section>
            <div className="flex items-center gap-2 mb-4">
              <Palette className="w-5 h-5 text-white" />
              <h2 className="text-xl font-bold text-white">Editing Styles</h2>
            </div>

            <div className="rf-card p-5 mb-4">
              <p className="text-sm text-white/70 mb-3">Upload a reference video</p>
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <Input
                  placeholder="Style name (e.g., My Vlog Style)"
                  value={styleTitle}
                  onChange={(e) => setStyleTitle(e.target.value)}
                  className="rf-input flex-1"
                  data-testid="input-style-title"
                />
                <label className="flex-shrink-0">
                  <Button
                    asChild
                    disabled={isUploadingStyle}
                    className="rf-btn-primary w-full sm:w-auto"
                    data-testid="button-upload-style"
                  >
                    <span className="cursor-pointer">
                      {isUploadingStyle ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 mr-2" />
                          Upload Video
                        </>
                      )}
                    </span>
                  </Button>
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={handleStyleUpload}
                    disabled={isUploadingStyle}
                    data-testid="input-style-upload"
                  />
                </label>
              </div>
            </div>

            {stylesLoading ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-14 rounded-xl bg-white/5" />
                <Skeleton className="h-14 rounded-xl bg-white/5" />
              </div>
            ) : styleTemplates && styleTemplates.length > 0 ? (
              <div className="flex flex-col gap-3">
                {styleTemplates.map((template) => (
                  <div key={template.id} className="rf-card" data-testid={`card-style-${template.id}`}>
                    <div className="flex items-center justify-between px-5 py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <Palette className="w-4 h-4 text-white/80 flex-shrink-0" />
                        <h3 className="font-semibold text-white truncate">{template.title}</h3>
                        {template.status === "analyzing" && (
                          <Badge className="rf-badge-analyzing">
                            <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                            Analyzing
                          </Badge>
                        )}
                        {template.status === "ready" && (
                          <Badge className="rf-badge-ready">
                            <CheckCircle2 className="w-3 h-3 mr-1" />
                            Ready
                          </Badge>
                        )}
                        {template.status === "error" && (
                          <Badge variant="destructive">
                            <AlertCircle className="w-3 h-3 mr-1" />
                            Error
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-white/40 hover:text-white hover:bg-white/10"
                          onClick={() => deleteStyleMutation.mutate(template.id)}
                          data-testid={`button-delete-style-${template.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                        {template.status === "ready" && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-white/40 hover:text-white hover:bg-white/10"
                            onClick={() => toggleStyleExpanded(template.id)}
                            data-testid={`button-expand-style-${template.id}`}
                          >
                            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${expandedStyles.has(template.id) ? "rotate-180" : ""}`} />
                          </Button>
                        )}
                      </div>
                    </div>

                    {template.status === "ready" && expandedStyles.has(template.id) && (
                      <div className="px-5 pb-4 border-t border-white/10">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 text-sm">
                          {template.tone && (
                            <div>
                              <span className="text-white/90 font-medium">Tone</span>
                              <p className="text-white/60 mt-0.5">{template.tone}</p>
                            </div>
                          )}
                          {template.pacing && (
                            <div>
                              <span className="text-white/90 font-medium">Pacing</span>
                              <p className="text-white/60 mt-0.5">{template.pacing}</p>
                            </div>
                          )}
                          {template.captionFormat && (
                            <div>
                              <span className="text-white/90 font-medium">Captions</span>
                              <p className="text-white/60 mt-0.5">{template.captionFormat}</p>
                            </div>
                          )}
                          {template.transitionStyle && (
                            <div>
                              <span className="text-white/90 font-medium">Transitions</span>
                              <p className="text-white/60 mt-0.5">{template.transitionStyle}</p>
                            </div>
                          )}
                          {template.sequencingStyle && (
                            <div>
                              <span className="text-white/90 font-medium">Sequencing</span>
                              <p className="text-white/60 mt-0.5">{template.sequencingStyle}</p>
                            </div>
                          )}
                          {template.textPlacement && (
                            <div>
                              <span className="text-white/90 font-medium">Text Placement</span>
                              <p className="text-white/60 mt-0.5">{template.textPlacement}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {template.status === "analyzing" && (
                      <div className="px-5 pb-4">
                        <p className="text-sm text-white/40">AI is studying your editing style...</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-white/40">
                No style templates yet. Upload a reference video to get started.
              </p>
            )}
          </section>

          <section>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Film className="w-5 h-5 text-white" />
                <h2 className="text-xl font-bold text-white">Projects</h2>
              </div>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button className="rf-btn-primary" data-testid="button-new-project">
                    <Plus className="w-4 h-4 mr-2" />
                    New Project
                  </Button>
                </DialogTrigger>
                <DialogContent className="rf-dialog">
                  <DialogHeader>
                    <DialogTitle className="text-white">Create New Project</DialogTitle>
                  </DialogHeader>
                  <div className="flex flex-col gap-4 pt-2">
                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-medium text-white/70">Project Title</label>
                      <Input
                        data-testid="input-project-title"
                        placeholder="My Short Film..."
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="rf-input"
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-medium text-white/70">Description</label>
                      <Textarea
                        data-testid="input-project-description"
                        placeholder="e.g., Butler Hall tour at Columbia — showcasing the architecture and student life"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={3}
                        className="rf-input"
                      />
                      <p className="text-xs text-white/40">
                        This guides how the AI sequences your clips and writes captions.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-2">
                        <label className="text-sm font-medium text-white/70">Genre</label>
                        <Select value={genre} onValueChange={setGenre}>
                          <SelectTrigger data-testid="select-genre" className="rf-input">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {genres.map((g) => (
                              <SelectItem key={g} value={g}>
                                {g.charAt(0).toUpperCase() + g.slice(1)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className="text-sm font-medium text-white/70">Mood</label>
                        <Select value={mood} onValueChange={setMood}>
                          <SelectTrigger data-testid="select-mood" className="rf-input">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {moods.map((m) => (
                              <SelectItem key={m} value={m}>
                                {m.charAt(0).toUpperCase() + m.slice(1)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {readyTemplates.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <label className="text-sm font-medium text-white/70">Editing Style</label>
                        <Select value={selectedStyleId} onValueChange={setSelectedStyleId}>
                          <SelectTrigger data-testid="select-style-template" className="rf-input">
                            <SelectValue placeholder="Select a style template..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No style template</SelectItem>
                            {readyTemplates.map((t) => (
                              <SelectItem key={t.id} value={t.id.toString()}>
                                {t.title}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-white/40">
                          The agent will follow this style for sequencing and captions.
                        </p>
                      </div>
                    )}
                    <Button
                      data-testid="button-create-project"
                      onClick={() => createMutation.mutate()}
                      disabled={!title.trim() || createMutation.isPending}
                      className="rf-btn-primary"
                    >
                      {createMutation.isPending ? "Creating..." : "Start Project"}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>

            {projectsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2].map((i) => (
                  <Skeleton key={i} className="h-20 rounded-xl bg-white/5" />
                ))}
              </div>
            ) : projects && projects.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projects.map((project) => (
                  <div
                    key={project.id}
                    className="rf-card px-5 py-4 cursor-pointer transition-all hover:bg-white/[0.08]"
                    onClick={() => navigate(`/editor/${project.id}`)}
                    data-testid={`card-project-${project.id}`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3 min-w-0">
                        <Film className="w-4 h-4 text-white/80 flex-shrink-0" />
                        <h3 className="font-semibold text-white truncate" data-testid={`text-project-title-${project.id}`}>
                          {project.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {project.styleTemplateId && (
                          <Badge className="rf-badge-ready text-xs">
                            <Palette className="w-3 h-3 mr-1" />
                            styled
                          </Badge>
                        )}
                        <Badge className="bg-white/10 text-white/60 text-xs border-0">
                          {statusIcon(project.status)}
                          <span className="ml-1">{project.status}</span>
                        </Badge>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-white/40 hover:text-white hover:bg-white/10"
                          data-testid={`button-delete-project-${project.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteMutation.mutate(project.id);
                          }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rf-card p-12 flex flex-col items-center justify-center text-center">
                <div className="p-4 rounded-full bg-white/5 mb-4">
                  <Clapperboard className="w-8 h-8 text-white/30" />
                </div>
                <h3 className="text-lg font-medium text-white mb-2">No projects yet</h3>
                <p className="text-white/40 mb-4">
                  Create your first project to start recording and editing.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
