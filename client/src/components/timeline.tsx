import type { ShotWithAnalysis } from "@shared/schema";
import { ShotCard } from "./shot-card";
import { Card } from "@/components/ui/card";
import { Film, BrainCircuit } from "lucide-react";

interface TimelineProps {
  shots: ShotWithAnalysis[];
  onDeleteShot: (id: number) => void;
  isDeletingShot: boolean;
}

export function Timeline({ shots, onDeleteShot, isDeletingShot }: TimelineProps) {
  if (shots.length === 0) {
    return (
      <Card className="p-10 flex flex-col items-center justify-center text-center">
        <div className="p-4 rounded-full bg-muted mb-4">
          <Film className="w-8 h-8 text-muted-foreground" />
        </div>
        <h3 className="text-lg font-medium mb-1">No shots yet</h3>
        <p className="text-sm text-muted-foreground max-w-sm">
          Record or upload your first shot. The AI agent will analyze each clip and
          continuously re-sequence all shots as new ones arrive.
        </p>
      </Card>
    );
  }

  const captureOrderMap = new Map<number, number>();
  [...shots].sort((a, b) => a.orderIndex - b.orderIndex).forEach((s, i) => {
    captureOrderMap.set(s.id, i);
  });

  const sortedShots = [...shots].sort((a, b) => {
    if (a.analysis?.suggestedOrder != null && b.analysis?.suggestedOrder != null) {
      return a.analysis.suggestedOrder - b.analysis.suggestedOrder;
    }
    return a.orderIndex - b.orderIndex;
  });

  const readyCount = shots.filter((s) => s.status === "ready").length;
  const analyzingCount = shots.filter((s) => s.status === "analyzing").length;
  const hasReordering = sortedShots.some((s, i) => {
    const captureIdx = captureOrderMap.get(s.id) ?? i;
    return captureIdx !== i;
  });

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold">AI Sequence</h3>
          {hasReordering && (
            <div className="flex items-center gap-1 text-xs text-primary">
              <BrainCircuit className="w-3.5 h-3.5" />
              <span>agent reordered</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{shots.length} shot{shots.length !== 1 ? "s" : ""}</span>
          {readyCount > 0 && <span className="text-green-600 dark:text-green-400">{readyCount} analyzed</span>}
          {analyzingCount > 0 && <span className="text-yellow-600 dark:text-yellow-400">{analyzingCount} analyzing</span>}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        {sortedShots.map((shot, index) => (
          <ShotCard
            key={shot.id}
            shot={shot}
            sequencePosition={index}
            captureIndex={captureOrderMap.get(shot.id) ?? index}
            onDelete={onDeleteShot}
            isDeleting={isDeletingShot}
            showTransition={index > 0}
          />
        ))}
      </div>
    </div>
  );
}
