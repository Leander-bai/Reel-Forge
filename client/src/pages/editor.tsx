import { useState, useCallback, useRef, useEffect, type ChangeEvent } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { ProjectWithShots } from "@shared/schema";
import { CameraCapture } from "@/components/camera-capture";
import { Timeline } from "@/components/timeline";
import { TimelineEditor } from "@/components/timeline-editor";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Clapperboard, CheckCircle2, Loader2,
  Sparkles, Film, BarChart3, Clock, Target, Download, RefreshCw,
  Music2, Upload, X, ChevronDown, ChevronRight, Volume2, LayoutList, Rows3
} from "lucide-react";

const VIEW_PREF_KEY = "reelforge_timeline_view";

export default function Editor() {
  const params = useParams<{ id: string }>();
  const projectId = parseInt(params.id);
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [isUploading, setIsUploading] = useState(false);
  const [musicOpen, setMusicOpen] = useState(false);
  const [isUploadingMusic, setIsUploadingMusic] = useState(false);
  const [localMusicVolume, setLocalMusicVolume] = useState<number | null>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const volumeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScrollShotIdRef = useRef<number | null>(null);
  const [viewMode, setViewMode] = useState<"timeline" | "cards">(() => {
    try {
      const saved = localStorage.getItem(VIEW_PREF_KEY);
      return saved === "cards" ? "cards" : "timeline";
    } catch {
      return "timeline";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_PREF_KEY, viewMode);
    } catch {}
  }, [viewMode]);

  useEffect(() => {
    if (viewMode === "cards" && pendingScrollShotIdRef.current !== null) {
      const shotId = pendingScrollShotIdRef.current;
      pendingScrollShotIdRef.current = null;
      requestAnimationFrame(() => {
        const el = document.querySelector(`[data-testid="shot-card-${shotId}"]`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }, [viewMode]);

  const handleSwitchToCards = (shotId: number) => {
    pendingScrollShotIdRef.current = shotId;
    setViewMode("cards");
  };

  const { data: project, isLoading } = useQuery<ProjectWithShots>({
    queryKey: ["/api/projects", projectId],
    refetchInterval: 3000,
  });

  const editSummary = project?.editSummary || null;

  const deleteShotMutation = useMutation({
    mutationFn: async (shotId: number) => {
      await apiRequest("DELETE", `/api/shots/${shotId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      toast({ title: "Shot removed", description: "The shot has been deleted." });
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/finalize`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      toast({ title: "Producing video", description: "Your final video is being rendered..." });
    },
  });

  const uploadMusicMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("audio", file);
      const res = await fetch(`/api/projects/${projectId}/music`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(err || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      toast({ title: "Music uploaded", description: "Track will be mixed into the final video." });
    },
    onError: (err: Error) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const removeMusicMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/projects/${projectId}/music`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      toast({ title: "Music removed" });
    },
  });

  const updateMusicSettingsMutation = useMutation({
    mutationFn: async (data: { musicVolume?: number; muteOriginalAudio?: boolean }) => {
      const res = await apiRequest("PATCH", `/api/projects/${projectId}/music`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
    },
  });

  const handleMusicFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingMusic(true);
    try {
      await uploadMusicMutation.mutateAsync(file);
    } finally {
      setIsUploadingMusic(false);
      if (musicInputRef.current) musicInputRef.current.value = "";
    }
  };

  const handleVolumeChange = (value: number[]) => {
    const pct = value[0];
    setLocalMusicVolume(pct);
    if (volumeDebounceRef.current) clearTimeout(volumeDebounceRef.current);
    volumeDebounceRef.current = setTimeout(() => {
      updateMusicSettingsMutation.mutate({ musicVolume: pct / 100 });
    }, 400);
  };

  const handleCapture = useCallback(
    async (blob: Blob, duration: number) => {
      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append("video", blob, `shot-${Date.now()}.webm`);
        formData.append("duration", duration.toString());

        const res = await fetch(`/api/projects/${projectId}/shots`, {
          method: "POST",
          body: formData,
          credentials: "include",
        });

        if (!res.ok) throw new Error("Upload failed");

        toast({
          title: "Shot captured",
          description: "AI is analyzing and sequencing your shots...",
        });

        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
        }, 1000);

        const pollInterval = setInterval(() => {
          queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
        }, 2000);

        setTimeout(() => clearInterval(pollInterval), 60000);
      } catch (error) {
        console.error("Upload error:", error);
        toast({
          title: "Upload failed",
          description: "Could not upload the shot. Please try again.",
          variant: "destructive",
        });
      } finally {
        setIsUploading(false);
      }
    },
    [projectId, toast]
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-6">
        <div className="max-w-5xl mx-auto">
          <Skeleton className="h-8 w-48 mb-6" />
          <Skeleton className="h-48 w-full rounded-lg mb-6" />
          <Skeleton className="h-96 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="p-8 text-center">
          <h2 className="text-xl font-semibold mb-2">Project not found</h2>
          <p className="text-muted-foreground mb-4">This project may have been deleted.</p>
          <Button onClick={() => navigate("/")}>Go Home</Button>
        </Card>
      </div>
    );
  }

  const totalShots = project.shots.length;
  const readyShots = project.shots.filter((s) => s.status === "ready").length;
  const analyzingShots = project.shots.filter((s) => s.status === "analyzing").length;
  const allReady = totalShots > 0 && readyShots === totalShots;
  const totalDuration = project.shots.reduce((sum, s) => sum + (s.duration || 0), 0);
  const avgQuality =
    readyShots > 0
      ? project.shots
          .filter((s) => s.analysis?.qualityScore != null)
          .reduce((sum, s) => sum + (s.analysis!.qualityScore || 0), 0) / readyShots
      : 0;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/")}
              data-testid="button-back"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <Clapperboard className="w-5 h-5 text-primary flex-shrink-0" />
            <div className="min-w-0">
              <h1 className="font-semibold truncate" data-testid="text-project-title">
                {project.title}
              </h1>
              {project.description && (
                <p className="text-xs text-muted-foreground truncate max-w-xs" data-testid="text-project-description">
                  {project.description}
                </p>
              )}
            </div>
            <Badge variant="secondary">{project.genre}</Badge>
            <Badge variant="secondary">{project.mood}</Badge>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {analyzingShots > 0 && (
              <Badge variant="secondary">
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                {analyzingShots} analyzing
              </Badge>
            )}
            {project.status === "complete" ? (
              <div className="flex items-center gap-2">
                <Badge variant="default">
                  <CheckCircle2 className="w-3 h-3 mr-1" />
                  Complete
                </Badge>
                {project.finalVideoFileName && (
                  <Button
                    size="sm"
                    asChild
                    data-testid="button-download-video"
                  >
                    <a href={`/api/uploads/${project.finalVideoFileName}`} download>
                      <Download className="w-4 h-4 mr-1" />
                      Download Video
                    </a>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => finalizeMutation.mutate()}
                  disabled={finalizeMutation.isPending}
                  data-testid="button-redo-video"
                >
                  <RefreshCw className="w-4 h-4 mr-1" />
                  Redo
                </Button>
              </div>
            ) : project.status === "producing" ? (
              <Badge variant="secondary">
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                Producing Video...
              </Badge>
            ) : project.status === "error" ? (
              <div className="flex items-center gap-2">
                <Badge variant="destructive">
                  Production Failed
                </Badge>
                <Button
                  size="sm"
                  onClick={() => finalizeMutation.mutate()}
                  disabled={finalizeMutation.isPending}
                  data-testid="button-retry-finalize"
                >
                  Retry
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                onClick={() => finalizeMutation.mutate()}
                disabled={!allReady || finalizeMutation.isPending || totalShots === 0}
                data-testid="button-finalize"
              >
                {finalizeMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                    Finalizing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-1" />
                    Finalize Edit
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-6 py-6 flex flex-col gap-6">
        <div>
          <CameraCapture
            onCaptureComplete={handleCapture}
            isUploading={isUploading}
          />
          {isUploading && (
            <div className="flex items-center gap-2 mt-3 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              Uploading shot...
            </div>
          )}
        </div>

        {totalShots > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card className="p-3 flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10">
                <Film className="w-4 h-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Shots</p>
                <p className="font-semibold" data-testid="text-shot-count">{totalShots}</p>
              </div>
            </Card>
            <Card className="p-3 flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10">
                <Clock className="w-4 h-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Duration</p>
                <p className="font-semibold">{totalDuration.toFixed(1)}s</p>
              </div>
            </Card>
            <Card className="p-3 flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10">
                <BarChart3 className="w-4 h-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Avg Quality</p>
                <p className="font-semibold">{readyShots > 0 ? `${(avgQuality * 100).toFixed(0)}%` : "--"}</p>
              </div>
            </Card>
            <Card className="p-3 flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10">
                <Target className="w-4 h-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Progress</p>
                <p className="font-semibold">{readyShots}/{totalShots} ready</p>
              </div>
            </Card>
          </div>
        )}

        {project.status === "producing" && (
          <Card className="p-5 border-yellow-500/20 bg-yellow-500/5">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-yellow-500 animate-spin flex-shrink-0" />
              <div>
                <h3 className="font-semibold mb-1">Producing Final Video</h3>
                <p className="text-sm text-muted-foreground">
                  Merging shots in optimal sequence and burning captions. This may take a minute...
                </p>
              </div>
            </div>
          </Card>
        )}

        {project.status === "complete" && project.finalVideoFileName && (
          <Card className="p-5 border-primary/20 bg-primary/5">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Film className="w-5 h-5 text-primary flex-shrink-0" />
                  <h3 className="font-semibold">Final Video</h3>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" asChild data-testid="button-download-final">
                    <a href={`/api/uploads/${project.finalVideoFileName}`} download>
                      <Download className="w-4 h-4 mr-1" />
                      Download
                    </a>
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => finalizeMutation.mutate()}
                    disabled={finalizeMutation.isPending}
                    data-testid="button-redo-final"
                  >
                    <RefreshCw className="w-4 h-4 mr-1" />
                    Redo
                  </Button>
                </div>
              </div>
              <div className="flex justify-center">
                <video
                  src={`/api/uploads/${project.finalVideoFileName}`}
                  controls
                  className="rounded-lg w-full max-w-2xl"
                  data-testid="video-final-preview"
                />
              </div>
            </div>
          </Card>
        )}

        {editSummary && (
          <Card className="p-5 border-primary/20 bg-primary/5">
            <div className="flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold mb-2">AI Edit Summary</h3>
                <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap" data-testid="text-edit-summary">
                  {editSummary}
                </p>
              </div>
            </div>
          </Card>
        )}

        <Collapsible open={musicOpen} onOpenChange={setMusicOpen}>
          <Card className="overflow-hidden">
            <CollapsibleTrigger asChild>
              <button
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors"
                data-testid="button-toggle-music-panel"
              >
                <div className="flex items-center gap-2">
                  <Music2 className="w-4 h-4 text-primary" />
                  <span className="font-medium text-sm">Background Music</span>
                  {project.musicFileName && (
                    <Badge variant="secondary" className="text-xs">Track loaded</Badge>
                  )}
                </div>
                {musicOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="px-4 pb-4 space-y-4 border-t">
                <input
                  ref={musicInputRef}
                  type="file"
                  accept="audio/mpeg,audio/aac,audio/m4a,audio/x-m4a,audio/mp4,.mp3,.aac,.m4a"
                  className="hidden"
                  onChange={handleMusicFileSelect}
                  data-testid="input-music-file"
                />

                {project.musicFileName ? (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-muted/40 border">
                      <div className="flex items-center gap-2 min-w-0">
                        <Music2 className="w-4 h-4 text-primary flex-shrink-0" />
                        <span className="text-sm truncate" data-testid="text-music-filename">
                          {project.musicFileName.replace(/^\d+-\d+-/, "").slice(0, 40)}
                        </span>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 flex-shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => removeMusicMutation.mutate()}
                        disabled={removeMusicMutation.isPending}
                        data-testid="button-remove-music"
                      >
                        {removeMusicMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                      </Button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Music volume</span>
                        </div>
                        <span className="text-xs font-mono text-muted-foreground" data-testid="text-music-volume">
                          {localMusicVolume !== null ? localMusicVolume : Math.round((project.musicVolume ?? 0.8) * 100)}%
                        </span>
                      </div>
                      <Slider
                        value={[localMusicVolume !== null ? localMusicVolume : Math.round((project.musicVolume ?? 0.8) * 100)]}
                        min={0}
                        max={100}
                        step={1}
                        onValueChange={handleVolumeChange}
                        className="w-full"
                        data-testid="slider-music-volume"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">Mute original audio</p>
                        <p className="text-xs text-muted-foreground">Play only the music track</p>
                      </div>
                      <Switch
                        checked={project.muteOriginalAudio ?? false}
                        onCheckedChange={(checked) => updateMusicSettingsMutation.mutate({ muteOriginalAudio: checked })}
                        data-testid="switch-mute-original"
                      />
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => musicInputRef.current?.click()}
                      disabled={isUploadingMusic}
                      data-testid="button-replace-music"
                    >
                      {isUploadingMusic ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Upload className="w-4 h-4 mr-1.5" />}
                      Replace track
                    </Button>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    <p className="text-xs text-muted-foreground">
                      Upload an MP3, AAC, or M4A track. It will be looped and mixed into your final video.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => musicInputRef.current?.click()}
                      disabled={isUploadingMusic}
                      data-testid="button-upload-music"
                    >
                      {isUploadingMusic ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Upload className="w-4 h-4 mr-1.5" />}
                      {isUploadingMusic ? "Uploading…" : "Upload music track"}
                    </Button>
                  </div>
                )}
              </div>
            </CollapsibleContent>
          </Card>
        </Collapsible>

        {project.shots.length > 0 && (
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-sm">Sequence</h3>
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-muted border">
              <button
                onClick={() => setViewMode("timeline")}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  viewMode === "timeline"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                data-testid="button-view-timeline"
              >
                <Rows3 className="w-3.5 h-3.5" />
                Timeline
              </button>
              <button
                onClick={() => setViewMode("cards")}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  viewMode === "cards"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                data-testid="button-view-cards"
              >
                <LayoutList className="w-3.5 h-3.5" />
                Cards
              </button>
            </div>
          </div>
        )}

        {viewMode === "timeline" ? (
          <TimelineEditor
            shots={project.shots}
            projectId={projectId}
            musicFileName={project.musicFileName}
            musicVolume={project.musicVolume}
            onDeleteShot={(id) => deleteShotMutation.mutate(id)}
            isDeletingShot={deleteShotMutation.isPending}
            onSwitchToCards={handleSwitchToCards}
          />
        ) : (
          <Timeline
            shots={project.shots}
            onDeleteShot={(id) => deleteShotMutation.mutate(id)}
            isDeletingShot={deleteShotMutation.isPending}
          />
        )}
      </div>
    </div>
  );
}
