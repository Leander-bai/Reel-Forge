import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  arrayMove,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ShotWithAnalysis } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  GripVertical, X, Music2, Volume2, VolumeX, ChevronRight,
  Sparkles, Trash2, Loader2, Scissors,
} from "lucide-react";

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

const COLOR_GRADES = [
  { value: "none", label: "None" },
  { value: "warm", label: "Warm" },
  { value: "cool", label: "Cool" },
  { value: "cinematic", label: "Cinematic" },
  { value: "vibrant", label: "Vibrant" },
  { value: "desaturated", label: "Desaturated" },
];

function colorGradeStyle(grade: string): string {
  switch (grade) {
    case "warm": return "sepia(0.3) saturate(1.3)";
    case "cool": return "hue-rotate(20deg) saturate(1.1)";
    case "cinematic": return "contrast(1.15) saturate(0.8)";
    case "vibrant": return "saturate(1.6) contrast(1.05)";
    case "desaturated": return "saturate(0.4) contrast(1.05)";
    default: return "none";
  }
}

interface InspectorPanelProps {
  shot: ShotWithAnalysis;
  onClose: () => void;
  onDelete: (id: number) => void;
  isDeleting: boolean;
  onSwitchToCards: (shotId: number) => void;
}

function InspectorPanel({ shot, onClose, onDelete, isDeleting, onSwitchToCards }: InspectorPanelProps) {
  const { toast } = useToast();
  const [localCaption, setLocalCaption] = useState(shot.analysis?.caption ?? "");
  const [localStyle, setLocalStyle] = useState(shot.analysis?.captionStyle ?? "static");
  const [localSize, setLocalSize] = useState(shot.analysis?.captionSize ?? "normal");
  const [localColorGrade, setLocalColorGrade] = useState(shot.analysis?.colorGrade ?? "none");
  const [localSpeed, setLocalSpeed] = useState(String(shot.analysis?.speedFactor ?? 1.0));
  const [localClipVolume, setLocalClipVolume] = useState(
    Math.round((shot.analysis?.clipVolume ?? 1.0) * 100)
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalCaption(shot.analysis?.caption ?? "");
    setLocalStyle(shot.analysis?.captionStyle ?? "static");
    setLocalSize(shot.analysis?.captionSize ?? "normal");
    setLocalColorGrade(shot.analysis?.colorGrade ?? "none");
    setLocalSpeed(String(shot.analysis?.speedFactor ?? 1.0));
    setLocalClipVolume(Math.round((shot.analysis?.clipVolume ?? 1.0) * 100));
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (volDebounceRef.current) clearTimeout(volDebounceRef.current);
    };
  }, [shot.id]);

  const saveMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("PATCH", `/api/shot-analyses/${shot.id}`, data);
      if (!res.ok) throw new Error("Save failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const debounce = (fn: () => void, ms = 500) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(fn, ms);
  };

  const handleCaptionChange = (v: string) => {
    setLocalCaption(v);
    debounce(() => saveMutation.mutate({ caption: v, captionStyle: localStyle, captionSize: localSize }));
  };

  const handleStyleChange = (v: string) => {
    setLocalStyle(v);
    debounce(() => saveMutation.mutate({ caption: localCaption, captionStyle: v, captionSize: localSize }));
  };

  const handleSizeChange = (v: string) => {
    setLocalSize(v);
    debounce(() => saveMutation.mutate({ caption: localCaption, captionStyle: localStyle, captionSize: v }));
  };

  const handleColorGradeChange = (v: string) => {
    setLocalColorGrade(v);
    debounce(() => saveMutation.mutate({ colorGrade: v }));
  };

  const handleSpeedChange = (vals: number[]) => {
    const v = vals[0];
    setLocalSpeed(String(v));
    if (volDebounceRef.current) clearTimeout(volDebounceRef.current);
    volDebounceRef.current = setTimeout(() => {
      saveMutation.mutate({ speedFactor: v });
    }, 400);
  };

  const handleVolumeChange = (vals: number[]) => {
    setLocalClipVolume(vals[0]);
    if (volDebounceRef.current) clearTimeout(volDebounceRef.current);
    volDebounceRef.current = setTimeout(() => {
      saveMutation.mutate({ clipVolume: vals[0] / 100 });
    }, 400);
  };

  return (
    <div
      className="fixed right-0 top-0 h-full w-72 bg-card border-l shadow-xl z-50 flex flex-col"
      data-testid={`inspector-panel-${shot.id}`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="font-semibold text-sm">Shot Inspector</span>
        </div>
        <button
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground transition-colors"
          data-testid="button-close-inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="rounded-md overflow-hidden bg-black" style={{ aspectRatio: "9/16" }}>
          <video
            src={`/api/uploads/${shot.fileName}`}
            className="w-full h-full object-cover"
            style={{ filter: colorGradeStyle(localColorGrade) }}
            preload="metadata"
            muted
            controls
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Caption</label>
          <Input
            value={localCaption}
            onChange={(e) => handleCaptionChange(e.target.value)}
            placeholder="Enter caption…"
            className="text-sm h-8"
            maxLength={60}
            data-testid={`input-inspector-caption-${shot.id}`}
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Caption Style</label>
          <Select value={localStyle} onValueChange={handleStyleChange}>
            <SelectTrigger className="h-8 text-sm" data-testid={`select-inspector-style-${shot.id}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CAPTION_STYLES.map((s) => (
                <SelectItem key={s.value} value={s.value} className="text-sm">{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Caption Size</label>
          <div className="flex gap-2">
            {["small", "normal", "large"].map((sz) => (
              <button
                key={sz}
                onClick={() => handleSizeChange(sz)}
                className={`flex-1 rounded-md border text-xs py-1.5 transition-colors ${
                  localSize === sz
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border hover:bg-muted"
                }`}
                data-testid={`button-inspector-size-${sz}-${shot.id}`}
              >
                {sz.charAt(0).toUpperCase() + sz.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Color Grade</label>
          <Select value={localColorGrade} onValueChange={handleColorGradeChange}>
            <SelectTrigger className="h-8 text-sm" data-testid={`select-inspector-colorgrade-${shot.id}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COLOR_GRADES.map((g) => (
                <SelectItem key={g.value} value={g.value} className="text-sm">{g.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Playback Speed</label>
            <span className="text-xs font-mono text-muted-foreground" data-testid={`text-inspector-speed-${shot.id}`}>
              {parseFloat(localSpeed).toFixed(2)}x
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] text-muted-foreground">0.25x</span>
            <Slider
              min={25}
              max={200}
              step={5}
              value={[Math.round(parseFloat(localSpeed) * 100)]}
              onValueChange={(vals) => handleSpeedChange([vals[0] / 100])}
              className="flex-1"
              data-testid={`slider-inspector-speed-${shot.id}`}
            />
            <span className="text-[10px] text-muted-foreground">2x</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Clip Volume</label>
            <span className="text-xs font-mono text-muted-foreground" data-testid={`text-inspector-volume-${shot.id}`}>
              {localClipVolume}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            {localClipVolume === 0
              ? <VolumeX className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              : <Volume2 className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            }
            <Slider
              value={[localClipVolume]}
              min={0}
              max={100}
              step={1}
              onValueChange={handleVolumeChange}
              className="flex-1"
              data-testid={`slider-inspector-volume-${shot.id}`}
            />
          </div>
        </div>

        {shot.analysis?.sceneDescription && (
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">AI Description</label>
            <p className="text-xs text-muted-foreground leading-relaxed">{shot.analysis.sceneDescription}</p>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Sub-clip Editor</label>
          <Button
            variant="outline"
            size="sm"
            className="w-full text-xs"
            onClick={() => onSwitchToCards(shot.id)}
            data-testid={`button-inspector-subclip-${shot.id}`}
          >
            <Scissors className="w-3 h-3 mr-2" />
            Edit Sub-clips in Cards View
          </Button>
        </div>
      </div>

      <div className="border-t p-4">
        <Button
          variant="destructive"
          size="sm"
          className="w-full"
          onClick={() => onDelete(shot.id)}
          disabled={isDeleting}
          data-testid={`button-inspector-delete-${shot.id}`}
        >
          {isDeleting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
          Remove Shot
        </Button>
      </div>
    </div>
  );
}

interface SortableClipProps {
  shot: ShotWithAnalysis;
  index: number;
  isSelected: boolean;
  totalDuration: number;
  onSelect: (id: number) => void;
}

function SortableClip({ shot, index, isSelected, totalDuration, onSelect }: SortableClipProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: shot.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const dur = shot.duration || 3;
  const minW = 72;
  const proportion = totalDuration > 0 ? dur / totalDuration : 1 / 10;
  const clipW = Math.max(minW, proportion * 800);

  const colorGrade = shot.analysis?.colorGrade ?? "none";

  return (
    <div
      ref={setNodeRef}
      style={{ ...style, width: `${clipW}px`, flexShrink: 0 }}
      className="relative"
      data-testid={`timeline-clip-${shot.id}`}
    >
      <div
        onClick={() => onSelect(shot.id)}
        className={`relative rounded-md overflow-hidden cursor-pointer border-2 transition-all ${
          isSelected
            ? "border-primary shadow-lg shadow-primary/30"
            : "border-transparent hover:border-primary/40"
        }`}
        style={{ height: "80px" }}
      >
        {shot.thumbnailUrl ? (
          <img
            src={shot.thumbnailUrl}
            alt={`Shot ${index + 1}`}
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: colorGradeStyle(colorGrade) }}
          />
        ) : (
          <video
            src={`/api/uploads/${shot.fileName}`}
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: colorGradeStyle(colorGrade) }}
            preload="metadata"
            muted
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />

        <div className="absolute top-1 left-1 flex gap-1 items-center">
          <Badge
            variant="default"
            className="text-[9px] font-mono px-1 py-0 h-4"
          >
            #{index + 1}
          </Badge>
        </div>

        {shot.duration && (
          <div className="absolute bottom-1 right-1">
            <span className="text-[9px] text-white/80 font-mono">{shot.duration.toFixed(1)}s</span>
          </div>
        )}

        {shot.analysis?.caption && (
          <div className="absolute bottom-1 left-1 right-8 truncate">
            <span className="text-[9px] text-white/90 leading-none">{shot.analysis.caption}</span>
          </div>
        )}

        {shot.status === "analyzing" && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <Loader2 className="w-4 h-4 text-white animate-spin" />
          </div>
        )}
      </div>

      <div
        {...attributes}
        {...listeners}
        className="absolute top-1/2 -translate-y-1/2 -left-3 cursor-grab active:cursor-grabbing text-muted-foreground/60 hover:text-muted-foreground z-10"
        data-testid={`drag-handle-${shot.id}`}
      >
        <GripVertical className="w-3 h-3" />
      </div>

      {isSelected && (
        <div className="absolute -bottom-1 left-1/2 -translate-x-1/2">
          <ChevronRight className="w-3 h-3 text-primary rotate-90" />
        </div>
      )}
    </div>
  );
}

interface TimelineEditorProps {
  shots: ShotWithAnalysis[];
  projectId: number;
  musicFileName?: string | null;
  musicVolume?: number | null;
  onDeleteShot: (id: number) => void;
  isDeletingShot: boolean;
  onSwitchToCards: (shotId: number) => void;
}

export function TimelineEditor({
  shots,
  projectId,
  musicFileName,
  musicVolume,
  onDeleteShot,
  isDeletingShot,
  onSwitchToCards,
}: TimelineEditorProps) {
  const { toast } = useToast();
  const [selectedShotId, setSelectedShotId] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const sortedIds = useMemo(() => {
    return [...shots]
      .sort((a, b) => {
        if (a.analysis?.suggestedOrder != null && b.analysis?.suggestedOrder != null) {
          return a.analysis.suggestedOrder - b.analysis.suggestedOrder;
        }
        return a.orderIndex - b.orderIndex;
      })
      .map((s) => s.id);
  }, [shots]);

  const [orderedIds, setOrderedIds] = useState<number[]>(sortedIds);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (!isDraggingRef.current) {
      setOrderedIds(sortedIds);
    }
  }, [sortedIds]);

  const shotsById = useMemo(() => {
    const map = new Map<number, ShotWithAnalysis>();
    for (const s of shots) map.set(s.id, s);
    return map;
  }, [shots]);

  const orderedShots = useMemo(
    () => orderedIds.map((id) => shotsById.get(id)).filter((s): s is ShotWithAnalysis => s !== undefined),
    [orderedIds, shotsById]
  );

  const totalDuration = useMemo(
    () => orderedShots.reduce((sum, s) => sum + (s.duration || 3), 0),
    [orderedShots]
  );

  const reorderMutation = useMutation({
    mutationFn: async (order: { shotId: number; suggestedOrder: number }[]) => {
      const res = await apiRequest("PATCH", `/api/projects/${projectId}/shots/reorder`, { order });
      if (!res.ok) throw new Error("Reorder failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
    },
    onError: (err: Error) => {
      toast({ title: "Reorder failed", description: err.message, variant: "destructive" });
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const handleDragStart = useCallback(() => {
    isDraggingRef.current = true;
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      isDraggingRef.current = false;
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      setOrderedIds((prev) => {
        const oldIndex = prev.indexOf(active.id as number);
        const newIndex = prev.indexOf(over.id as number);
        const reordered = arrayMove(prev, oldIndex, newIndex);
        const order = reordered.map((id, i) => ({ shotId: id, suggestedOrder: i + 1 }));
        reorderMutation.mutate(order);
        return reordered;
      });
    },
    [reorderMutation]
  );

  const handleSelectShot = useCallback((id: number) => {
    setSelectedShotId((prev) => (prev === id ? null : id));
  }, []);

  const handleDeleteShot = useCallback(
    (id: number) => {
      onDeleteShot(id);
      setSelectedShotId(null);
    },
    [onDeleteShot]
  );

  const selectedShot = orderedShots.find((s) => s.id === selectedShotId) ?? null;

  const displayVolume = Math.round((musicVolume ?? 0.8) * 100);

  return (
    <div className="relative flex flex-col gap-2" data-testid="timeline-editor">
      <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
        <span className="font-medium">{orderedShots.length} clips · {totalDuration.toFixed(1)}s total</span>
        <span className="text-[10px]">Drag clips to reorder</span>
      </div>

      <div
        ref={scrollRef}
        className="overflow-x-auto pb-2 rounded-lg bg-muted/30 border"
        style={{ minHeight: "120px" }}
      >
        <div className="min-w-max">
          <div className="p-3 flex gap-1">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={orderedShots.map((s) => s.id)}
                strategy={horizontalListSortingStrategy}
              >
                {orderedShots.map((shot, index) => (
                  <SortableClip
                    key={shot.id}
                    shot={shot}
                    index={index}
                    isSelected={selectedShotId === shot.id}
                    totalDuration={totalDuration}
                    onSelect={handleSelectShot}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </div>

          {musicFileName && (
            <div className="mx-3 mb-2 h-5 rounded-sm bg-primary/20 border border-primary/30 flex items-center gap-2 px-2 overflow-hidden">
              <Music2 className="w-3 h-3 text-primary flex-shrink-0" />
              <span className="text-[10px] text-primary truncate flex-1">
                {musicFileName.replace(/^\d+-\d+-/, "").slice(0, 40)}
              </span>
              <span className="text-[10px] text-primary font-mono flex-shrink-0">{displayVolume}%</span>
            </div>
          )}
        </div>
      </div>

      {selectedShot && (
        <InspectorPanel
          key={selectedShot.id}
          shot={selectedShot}
          onClose={() => setSelectedShotId(null)}
          onDelete={handleDeleteShot}
          isDeleting={isDeletingShot}
          onSwitchToCards={onSwitchToCards}
        />
      )}
    </div>
  );
}
