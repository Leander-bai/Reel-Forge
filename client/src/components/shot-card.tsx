import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import type { ShotWithAnalysis, SubClip } from "@shared/schema";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Trash2, Sparkles, ArrowRight, Star, Loader2, AlertCircle,
  BrainCircuit, MessageSquare, Check, X, Pencil, Scissors, PlusCircle,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface ShotCardProps {
  shot: ShotWithAnalysis;
  sequencePosition: number;
  captureIndex: number;
  onDelete: (id: number) => void;
  isDeleting: boolean;
  showTransition?: boolean;
}

function QualityBar({ score }: { score: number }) {
  const percent = Math.round(score * 100);
  const color = percent >= 80 ? "bg-green-500" : percent >= 50 ? "bg-yellow-500" : "bg-red-500";

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-xs text-muted-foreground font-mono">{percent}%</span>
    </div>
  );
}

const CAPTION_STYLES = [
  { value: "static", label: "Static" },
  { value: "fade", label: "Fade" },
  { value: "typewriter", label: "Typewriter" },
  { value: "pop", label: "Pop" },
  { value: "bold", label: "Bold" },
  { value: "highlight", label: "Highlight" },
  { value: "mixed", label: "Mixed" },
  { value: "glow", label: "Glow" },
];

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

function SubClipEditor({
  shotId,
  duration,
  serverSubClips,
}: {
  shotId: number;
  duration: number;
  serverSubClips: SubClip[];
}) {
  const [clips, setClips] = useState<SubClip[]>(serverSubClips);
  const isDragging = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!isDragging.current) {
      setClips(serverSubClips);
    }
  }, [serverSubClips]);

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  const saveSubClips = useMutation({
    mutationFn: async (sc: SubClip[] | null) => {
      const res = await apiRequest("PATCH", `/api/shot-analyses/${shotId}/subclips`, { subClips: sc });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to save sub-clips");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
    },
    onError: (err: Error) => {
      toast({ title: "Sub-clip save failed", description: err.message, variant: "destructive" });
      setClips(serverSubClips);
    },
  });

  const hasOverlap = (sc: SubClip[]): boolean => {
    const sorted = [...sc].sort((a, b) => a.start - b.start);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].start < sorted[i - 1].end) return true;
    }
    return false;
  };

  const scheduleSave = (sc: SubClip[]) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (hasOverlap(sc)) {
        toast({ title: "Overlapping ranges", description: "Sub-clip ranges must not overlap. Adjust the handles so they don't cross.", variant: "destructive" });
        setClips(serverSubClips);
        return;
      }
      saveSubClips.mutate(sc.length > 0 ? sc : null);
    }, 600);
  };

  const updateClips = (newClips: SubClip[]) => {
    setClips(newClips);
    scheduleSave(newClips);
  };

  const getTimeFromClientX = (clientX: number): number => {
    const bar = barRef.current;
    if (!bar || duration <= 0) return 0;
    const rect = bar.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    return Math.max(0, Math.min(Math.round((x / rect.width) * duration * 10) / 10, duration));
  };

  const makeHandlePointerMove = (segIndex: number, side: "start" | "end") =>
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!(e.buttons & 1)) return;
      const t = getTimeFromClientX(e.clientX);
      setClips((prev) =>
        prev.map((sc, i) => {
          if (i !== segIndex) return sc;
          if (side === "start") return { ...sc, start: Math.min(t, sc.end - 0.2) };
          return { ...sc, end: Math.max(t, sc.start + 0.2) };
        })
      );
    };

  const makeHandlePointerUp = (segIndex: number) =>
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.releasePointerCapture(e.pointerId);
      isDragging.current = false;
      setClips((prev) => {
        scheduleSave(prev);
        return prev;
      });
    };

  const addSegment = () => {
    const sorted = [...clips].sort((a, b) => a.start - b.start);
    let newStart = 0;
    let newEnd = Math.min(duration, Math.max(1, duration));

    if (sorted.length === 0) {
      newStart = 0;
      newEnd = duration;
    } else {
      const last = sorted[sorted.length - 1];
      if (last.end < duration - 0.5) {
        newStart = parseFloat((last.end + 0.1).toFixed(1));
        newEnd = Math.min(duration, parseFloat((newStart + Math.max(1, (duration - newStart) * 0.5)).toFixed(1)));
      } else if (sorted[0].start > 1) {
        newStart = 0;
        newEnd = parseFloat((sorted[0].start - 0.1).toFixed(1));
      } else {
        return;
      }
    }

    if (newEnd <= newStart + 0.1) return;

    updateClips([...clips, { start: newStart, end: newEnd, speedFactor: 1.0 }]);
  };

  const removeSegment = (i: number) => {
    updateClips(clips.filter((_, idx) => idx !== i));
  };

  const updateSpeed = (i: number, speed: number) => {
    updateClips(clips.map((sc, idx) => (idx === i ? { ...sc, speedFactor: speed } : sc)));
  };

  const clearAll = () => {
    setClips([]);
    saveSubClips.mutate(null);
  };

  const fmtTime = (t: number) => `${t.toFixed(1)}s`;

  const safeDuration = duration > 0 ? duration : 1;

  return (
    <div className="space-y-2 pt-2 border-t mt-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
          <Scissors className="w-3 h-3" />
          Clip Segments
        </span>
        {clips.length > 0 && (
          <button
            onClick={clearAll}
            className="text-xs text-muted-foreground hover:text-destructive transition-colors"
            data-testid={`button-use-full-clip-${shotId}`}
          >
            Use full clip
          </button>
        )}
      </div>

      {/* Timeline bar */}
      <div
        ref={barRef}
        className="relative rounded-full bg-muted"
        style={{ height: "12px", userSelect: "none", overflow: "visible" }}
        data-testid={`timeline-bar-${shotId}`}
      >
        {clips.length === 0 && (
          <div className="absolute inset-0 rounded-full bg-primary/20 flex items-center justify-center">
            <span className="text-[9px] text-primary/50 leading-none">full clip</span>
          </div>
        )}
        {clips.map((sc, i) => {
          const left = (sc.start / safeDuration) * 100;
          const width = ((sc.end - sc.start) / safeDuration) * 100;
          return (
            <div
              key={i}
              className="absolute inset-y-0 bg-primary/70 rounded-sm"
              style={{ left: `${left}%`, width: `${Math.max(width, 0.5)}%` }}
            >
              {/* Left drag handle */}
              <div
                className="absolute inset-y-[-2px] left-0 w-2.5 -translate-x-1/2 rounded-sm bg-primary cursor-ew-resize z-10"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  isDragging.current = true;
                }}
                onPointerMove={makeHandlePointerMove(i, "start")}
                onPointerUp={makeHandlePointerUp(i)}
                data-testid={`handle-start-${shotId}-${i}`}
              />
              {/* Right drag handle */}
              <div
                className="absolute inset-y-[-2px] right-0 w-2.5 translate-x-1/2 rounded-sm bg-primary cursor-ew-resize z-10"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  isDragging.current = true;
                }}
                onPointerMove={makeHandlePointerMove(i, "end")}
                onPointerUp={makeHandlePointerUp(i)}
                data-testid={`handle-end-${shotId}-${i}`}
              />
            </div>
          );
        })}
      </div>

      {/* Time axis labels */}
      <div className="flex justify-between text-[10px] text-muted-foreground px-0.5 -mt-1">
        <span>0s</span>
        {duration > 0 && <span>{fmtTime(duration)}</span>}
      </div>

      {/* Segment list */}
      {clips.map((sc, i) => (
        <div key={i} className="flex items-center gap-1.5 text-xs" data-testid={`segment-row-${shotId}-${i}`}>
          <span className="text-muted-foreground font-mono text-[10px] min-w-[80px]">
            {fmtTime(sc.start)} → {fmtTime(sc.end)}
          </span>
          <Select
            value={String(sc.speedFactor)}
            onValueChange={(v) => updateSpeed(i, parseFloat(v))}
          >
            <SelectTrigger
              className="h-5 text-[10px] w-16 flex-shrink-0"
              data-testid={`select-speed-${shotId}-${i}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SPEED_OPTIONS.map((s) => (
                <SelectItem key={s} value={String(s)} className="text-xs">
                  {s}x
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            onClick={() => removeSegment(i)}
            className="ml-auto text-muted-foreground hover:text-destructive transition-colors"
            data-testid={`button-remove-segment-${shotId}-${i}`}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      ))}

      <Button
        size="sm"
        variant="ghost"
        className="h-6 text-xs px-2 text-muted-foreground w-full"
        onClick={addSegment}
        data-testid={`button-add-segment-${shotId}`}
      >
        <PlusCircle className="w-3 h-3 mr-1" />
        Add segment
      </Button>
    </div>
  );
}

export function ShotCard({ shot, sequencePosition, captureIndex, onDelete, isDeleting, showTransition }: ShotCardProps) {
  const isAnalyzing = shot.status === "analyzing";
  const hasError = shot.status === "error";
  const isReady = shot.status === "ready";
  const wasReordered = isReady && shot.analysis && captureIndex !== sequencePosition;

  const [localCaption, setLocalCaption] = useState(shot.analysis?.caption ?? "");
  const [localStyle, setLocalStyle] = useState(shot.analysis?.captionStyle ?? "static");
  const [localSize, setLocalSize] = useState(shot.analysis?.captionSize ?? "normal");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalCaption(shot.analysis?.caption ?? "");
    setLocalStyle(shot.analysis?.captionStyle ?? "static");
    setLocalSize(shot.analysis?.captionSize ?? "normal");
  }, [shot.analysis?.caption, shot.analysis?.captionStyle, shot.analysis?.captionSize]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const saveMutation = useMutation({
    mutationFn: async (data: { caption: string; captionStyle: string; captionSize: string }) => {
      const res = await apiRequest("PATCH", `/api/shot-analyses/${shot.id}`, data);
      return res.json();
    },
    onMutate: () => {
      setSaveStatus("saving");
    },
    onSuccess: () => {
      setSaveStatus("saved");
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => setSaveStatus("idle"), 2000);
    },
    onError: () => {
      setSaveStatus("idle");
    },
  });

  const scheduleUpdate = (caption: string, style: string, size: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      saveMutation.mutate({ caption, captionStyle: style, captionSize: size });
    }, 500);
  };

  const flushUpdate = (caption: string, style: string, size: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    saveMutation.mutate({ caption, captionStyle: style, captionSize: size });
  };

  const handleCaptionChange = (value: string) => {
    setLocalCaption(value);
    scheduleUpdate(value, localStyle, localSize);
  };

  const handleCaptionBlur = () => {
    flushUpdate(localCaption, localStyle, localSize);
  };

  const handleClearCaption = () => {
    setLocalCaption("");
    flushUpdate("", localStyle, localSize);
  };

  const handleStyleChange = (value: string) => {
    setLocalStyle(value);
    flushUpdate(localCaption, value, localSize);
  };

  const handleSizeChange = (size: string) => {
    setLocalSize(size);
    flushUpdate(localCaption, localStyle, size);
  };

  const serverSubClips: SubClip[] = Array.isArray(shot.analysis?.subClips)
    ? (shot.analysis!.subClips as SubClip[])
    : [];

  return (
    <div className="flex flex-col gap-2" data-testid={`shot-card-${shot.id}`}>
      {showTransition && shot.analysis?.suggestedTransition && (
        <div className="flex items-center justify-center gap-2 py-1">
          <div className="h-px flex-1 bg-border" />
          <Badge variant="secondary" className="text-xs">
            <ArrowRight className="w-3 h-3 mr-1" />
            {shot.analysis.suggestedTransition}
          </Badge>
          <div className="h-px flex-1 bg-border" />
        </div>
      )}

      <Card className="p-4">
        <div className="flex gap-4">
          <div className="relative w-24 flex-shrink-0">
            <div className="bg-black rounded-md overflow-hidden" style={{ aspectRatio: "9 / 16" }}>
              <video
                src={`/api/uploads/${shot.fileName}`}
                className="w-full h-full object-cover"
                preload="metadata"
                muted
                onMouseEnter={(e) => (e.target as HTMLVideoElement).play()}
                onMouseLeave={(e) => {
                  const v = e.target as HTMLVideoElement;
                  v.pause();
                  v.currentTime = 0;
                }}
              />
              {isReady && localCaption && (
                <div className="absolute bottom-0 inset-x-0 bg-black/70 px-2 py-1">
                  <p className="text-white text-[10px] leading-tight text-center truncate" data-testid={`text-caption-overlay-${shot.id}`}>
                    {localCaption}
                  </p>
                </div>
              )}
            </div>
            <div className="absolute top-1 left-1 flex gap-1">
              <Badge variant="default" className="text-[10px] font-mono px-1.5 py-0">
                #{sequencePosition + 1}
              </Badge>
              {wasReordered && (
                <Badge variant="secondary" className="text-[10px] font-mono px-1.5 py-0 opacity-70">
                  was #{captureIndex + 1}
                </Badge>
              )}
            </div>
            {shot.duration && (
              <div className="absolute top-1 right-1">
                <Badge variant="secondary" className="text-[10px] font-mono px-1.5 py-0">
                  {shot.duration.toFixed(1)}s
                </Badge>
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <h4 className="font-medium">Shot {sequencePosition + 1}</h4>
                {isAnalyzing && (
                  <Badge variant="secondary">
                    <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    Analyzing
                  </Badge>
                )}
                {hasError && (
                  <Badge variant="destructive">
                    <AlertCircle className="w-3 h-3 mr-1" />
                    Error
                  </Badge>
                )}
                {isReady && shot.analysis && (
                  <Badge variant="default">
                    <Sparkles className="w-3 h-3 mr-1" />
                    Ready
                  </Badge>
                )}
                {wasReordered && (
                  <Badge variant="secondary" className="text-xs">
                    reordered
                  </Badge>
                )}
              </div>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => onDelete(shot.id)}
                disabled={isDeleting}
                data-testid={`button-delete-shot-${shot.id}`}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>

            {isAnalyzing && (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            )}

            {isReady && shot.analysis && (
              <div className="space-y-2.5">
                <p className="text-sm text-muted-foreground leading-relaxed" data-testid={`text-scene-desc-${shot.id}`}>
                  {shot.analysis.sceneDescription}
                </p>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MessageSquare className="w-3 h-3" />
                    <span className="font-medium">Caption</span>
                    {saveStatus === "saving" && (
                      <span className="flex items-center gap-1 text-muted-foreground ml-auto">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Saving…</span>
                      </span>
                    )}
                    {saveStatus === "saved" && (
                      <span className="flex items-center gap-1 text-green-600 ml-auto">
                        <Check className="w-3 h-3" />
                        <span>Saved</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Pencil className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground pointer-events-none" />
                      <Input
                        value={localCaption}
                        onChange={(e) => handleCaptionChange(e.target.value)}
                        onBlur={handleCaptionBlur}
                        placeholder="Add a caption…"
                        maxLength={40}
                        className="h-7 text-xs pl-6 pr-2"
                        data-testid={`input-caption-${shot.id}`}
                      />
                    </div>
                    {localCaption && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 flex-shrink-0"
                        onClick={handleClearCaption}
                        data-testid={`button-clear-caption-${shot.id}`}
                        title="Clear caption"
                      >
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>

                  {localCaption && (
                    <div className="flex items-center gap-2">
                      <Select value={localStyle} onValueChange={handleStyleChange}>
                        <SelectTrigger className="h-6 text-xs w-32 flex-shrink-0" data-testid={`select-caption-style-${shot.id}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CAPTION_STYLES.map((s) => (
                            <SelectItem key={s.value} value={s.value} className="text-xs">
                              {s.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <div className="flex items-center gap-1">
                        {(["small", "normal", "large"] as const).map((size) => (
                          <button
                            key={size}
                            onClick={() => handleSizeChange(size)}
                            data-testid={`button-size-${size}-${shot.id}`}
                            className={`h-6 px-2 text-[10px] rounded border transition-colors ${
                              localSize === size
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-transparent text-muted-foreground border-border hover:border-primary/50"
                            }`}
                          >
                            {size === "small" ? "S" : size === "normal" ? "M" : "L"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {shot.analysis.sequenceReason && (
                  <div className="flex items-start gap-1.5 text-xs bg-muted/50 rounded-md px-2.5 py-1.5" data-testid={`text-sequence-reason-${shot.id}`}>
                    <BrainCircuit className="w-3.5 h-3.5 text-primary flex-shrink-0 mt-0.5" />
                    <span className="text-muted-foreground">{shot.analysis.sequenceReason}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {shot.analysis.detectedMood && (
                    <Badge variant="secondary" className="text-xs">
                      {shot.analysis.detectedMood}
                    </Badge>
                  )}
                  {shot.analysis.tags?.map((tag, idx) => (
                    <Badge key={idx} variant="secondary" className="text-xs">
                      {tag}
                    </Badge>
                  ))}
                </div>

                {shot.analysis.qualityScore != null && (
                  <div>
                    <div className="flex items-center gap-1 mb-1">
                      <Star className="w-3 h-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">Quality</span>
                    </div>
                    <QualityBar score={shot.analysis.qualityScore} />
                  </div>
                )}

                {shot.analysis.editNotes && (
                  <p className="text-xs text-muted-foreground italic border-l-2 border-primary/20 pl-2">
                    {shot.analysis.editNotes}
                  </p>
                )}
              </div>
            )}

            {hasError && (
              <p className="text-sm text-muted-foreground">
                Analysis failed. The shot is still saved — you can try re-uploading.
              </p>
            )}
          </div>
        </div>

        {/* Sub-clip editor: shown for ready shots with a known duration */}
        {isReady && shot.analysis && shot.duration != null && shot.duration > 0 && (
          <SubClipEditor
            shotId={shot.id}
            duration={shot.duration}
            serverSubClips={serverSubClips}
          />
        )}
      </Card>
    </div>
  );
}
