import { useState, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Share,
} from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost, apiDelete, getUploadUrl } from "../lib/api";
import { CameraCapture } from "../components/CameraCapture";
import { ShotCard } from "../components/ShotCard";
import { ReviewPanel } from "../components/ReviewPanel";
import { uploadVideo } from "../lib/api";
import type { ProjectWithShots, EditReview } from "../types";

function FinalVideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  return (
    <VideoView
      player={player}
      style={styles.finalVideo}
      contentFit="contain"
      allowsFullscreen
      nativeControls
    />
  );
}

export function EditorScreen({ route, navigation }: any) {
  const { projectId } = route.params;
  const queryClient = useQueryClient();
  const [isUploading, setIsUploading] = useState(false);

  const { data: project, isLoading } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => apiGet<ProjectWithShots>(`/api/projects/${projectId}`),
    refetchInterval: 3000,
  });

  const { data: reviews } = useQuery({
    queryKey: ["reviews", projectId],
    queryFn: () => apiGet<EditReview[]>(`/api/projects/${projectId}/reviews`),
    refetchInterval: 5000,
  });

  const finalizeMutation = useMutation({
    mutationFn: () => apiPost(`/api/projects/${projectId}/finalize`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      Alert.alert("Producing Video", "Your final video is being rendered...");
    },
  });

  const reviewMutation = useMutation({
    mutationFn: () => apiPost(`/api/projects/${projectId}/review`, { applyFixes: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reviews", projectId] });
      queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      Alert.alert("Review Started", "The Edit Reviewer is deliberating on your edit...");
    },
  });

  const deleteShotMutation = useMutation({
    mutationFn: (shotId: number) => apiDelete(`/api/shots/${shotId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    },
  });

  const handleCapture = useCallback(
    async (uri: string, duration: number) => {
      setIsUploading(true);
      try {
        await uploadVideo(projectId, uri, duration);
        queryClient.invalidateQueries({ queryKey: ["project", projectId] });
        Alert.alert("Shot Captured", "AI is analyzing and sequencing your shots...");
      } catch (err) {
        Alert.alert("Error", "Failed to upload shot. Please try again.");
      } finally {
        setIsUploading(false);
      }
    },
    [projectId, queryClient]
  );

  const handleDeleteShot = useCallback(
    (shotId: number) => {
      Alert.alert("Delete Shot", "Remove this shot?", [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => deleteShotMutation.mutate(shotId) },
      ]);
    },
    [deleteShotMutation]
  );

  const handleShare = useCallback(async () => {
    if (!project?.finalVideoFileName) return;
    try {
      await Share.share({
        url: getUploadUrl(project.finalVideoFileName),
        message: `Check out my CutFlow edit: ${project.title}`,
      });
    } catch {}
  }, [project]);

  if (isLoading || !project) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#a855f7" />
      </View>
    );
  }

  const totalShots = project.shots.length;
  const readyShots = project.shots.filter((s) => s.status === "ready").length;
  const analyzingShots = project.shots.filter((s) => s.status === "analyzing").length;
  const allReady = totalShots > 0 && readyShots === totalShots;

  const sortedShots = [...project.shots].sort((a, b) => {
    const orderA = a.analysis?.suggestedOrder ?? a.orderIndex + 1;
    const orderB = b.analysis?.suggestedOrder ?? b.orderIndex + 1;
    if (orderA !== orderB) return orderA - orderB;
    return a.id - b.id;
  });

  const latestReview = reviews && reviews.length > 0
    ? reviews[reviews.length - 1]
    : null;

  const isReviewing = latestReview?.status === "reviewing";

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.projectTitle} data-testid="text-project-title">{project.title}</Text>
          {project.description && (
            <Text style={styles.projectDesc} numberOfLines={1}>
              {project.description}
            </Text>
          )}
          <View style={styles.metaRow}>
            <View style={styles.metaBadge}>
              <Text style={styles.metaBadgeText}>{project.genre}</Text>
            </View>
            <View style={styles.metaBadge}>
              <Text style={styles.metaBadgeText}>{project.mood}</Text>
            </View>
            {analyzingShots > 0 && (
              <View style={[styles.metaBadge, styles.analyzingBadge]}>
                <Text style={styles.analyzingBadgeText}>{analyzingShots} analyzing</Text>
              </View>
            )}
            {isReviewing && (
              <View style={[styles.metaBadge, styles.reviewingBadge]}>
                <Text style={styles.reviewingBadgeText}>reviewing</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      <CameraCapture onCaptureComplete={handleCapture} isUploading={isUploading} />

      {totalShots > 0 && (
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{totalShots}</Text>
            <Text style={styles.statLabel}>Shots</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>
              {project.shots.reduce((s, sh) => s + (sh.duration || 0), 0).toFixed(1)}s
            </Text>
            <Text style={styles.statLabel}>Duration</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{readyShots}/{totalShots}</Text>
            <Text style={styles.statLabel}>Ready</Text>
          </View>
          {latestReview?.overallScore != null && (
            <View style={styles.stat}>
              <Text style={[styles.statValue, { color: latestReview.overallScore >= 0.7 ? "#22c55e" : latestReview.overallScore >= 0.5 ? "#eab308" : "#ef4444" }]}>
                {Math.round(latestReview.overallScore * 100)}
              </Text>
              <Text style={styles.statLabel}>Score</Text>
            </View>
          )}
        </View>
      )}

      {readyShots >= 2 && project.status !== "producing" && project.status !== "complete" && (
        <TouchableOpacity
          style={[styles.reviewBtn, (reviewMutation.isPending || isReviewing) && styles.reviewBtnDisabled]}
          onPress={() => reviewMutation.mutate()}
          disabled={reviewMutation.isPending || isReviewing}
          data-testid="button-review"
        >
          {reviewMutation.isPending || isReviewing ? (
            <View style={styles.reviewBtnInner}>
              <ActivityIndicator color="#c084fc" size="small" />
              <Text style={styles.reviewBtnTextActive}>Reviewer is deliberating...</Text>
            </View>
          ) : (
            <Text style={styles.reviewBtnText}>
              {reviews && reviews.length > 0 ? `Re-Review Edit (Round ${reviews.length + 1})` : "Review Edit Quality"}
            </Text>
          )}
        </TouchableOpacity>
      )}

      {latestReview && latestReview.status === "complete" && (
        <ReviewPanel review={latestReview} totalRounds={reviews?.length || 1} />
      )}

      {project.status === "complete" || project.status === "producing" || project.status === "error" ? (
        <View style={styles.actionSection}>
          {project.status === "producing" && (
            <View style={styles.producingCard}>
              <ActivityIndicator color="#eab308" />
              <Text style={styles.producingText}>Producing final video...</Text>
            </View>
          )}

          {project.status === "error" && (
            <View style={styles.errorCard}>
              <Text style={styles.errorCardText}>Production failed</Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => finalizeMutation.mutate()}
                data-testid="button-retry"
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {project.status === "complete" && project.finalVideoFileName && (
            <View style={styles.finalVideoCard}>
              <Text style={styles.finalVideoTitle}>Final Video</Text>
              <FinalVideoPlayer uri={getUploadUrl(project.finalVideoFileName)} />
              <View style={styles.finalVideoActions}>
                <TouchableOpacity style={styles.downloadBtn} onPress={handleShare} data-testid="button-share">
                  <Text style={styles.downloadBtnText}>Share / Save</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.redoBtn}
                  onPress={() => finalizeMutation.mutate()}
                  disabled={finalizeMutation.isPending}
                  data-testid="button-redo"
                >
                  <Text style={styles.redoBtnText}>Redo</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {project.editSummary && (
            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>AI Edit Summary</Text>
              <Text style={styles.summaryText}>{project.editSummary}</Text>
            </View>
          )}
        </View>
      ) : (
        totalShots > 0 && (
          <TouchableOpacity
            style={[styles.finalizeBtn, (!allReady || totalShots === 0) && styles.finalizeBtnDisabled]}
            onPress={() => finalizeMutation.mutate()}
            disabled={!allReady || finalizeMutation.isPending || totalShots === 0}
            data-testid="button-finalize"
          >
            {finalizeMutation.isPending ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.finalizeBtnText}>Finalize Edit</Text>
            )}
          </TouchableOpacity>
        )
      )}

      {sortedShots.length > 0 && (
        <View style={styles.timelineSection}>
          <Text style={styles.timelineTitle}>AI Sequence</Text>
          {sortedShots.map((shot, idx) => (
            <ShotCard
              key={shot.id}
              shot={shot}
              sequencePosition={idx}
              captureIndex={shot.orderIndex}
              onDelete={handleDeleteShot}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  content: { padding: 16, paddingTop: 60, paddingBottom: 40 },
  loadingContainer: { flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" },
  header: { marginBottom: 20 },
  headerLeft: { gap: 4 },
  projectTitle: { fontSize: 24, fontWeight: "800", color: "#fff" },
  projectDesc: { fontSize: 14, color: "#888" },
  metaRow: { flexDirection: "row", gap: 6, marginTop: 6, flexWrap: "wrap" },
  metaBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#1c1c1e",
    borderRadius: 10,
  },
  metaBadgeText: { color: "#999", fontSize: 12 },
  analyzingBadge: { backgroundColor: "rgba(234,179,8,0.15)" },
  analyzingBadgeText: { color: "#eab308", fontSize: 12 },
  reviewingBadge: { backgroundColor: "rgba(96,165,250,0.15)" },
  reviewingBadgeText: { color: "#60a5fa", fontSize: 12 },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
  },
  stat: {
    flex: 1,
    backgroundColor: "#1c1c1e",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  statValue: { color: "#fff", fontSize: 18, fontWeight: "700" },
  statLabel: { color: "#666", fontSize: 11, marginTop: 2 },
  reviewBtn: {
    backgroundColor: "rgba(96,165,250,0.12)",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
    marginTop: 12,
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.3)",
  },
  reviewBtnDisabled: { opacity: 0.6 },
  reviewBtnInner: { flexDirection: "row", alignItems: "center", gap: 8 },
  reviewBtnText: { color: "#60a5fa", fontSize: 14, fontWeight: "700" },
  reviewBtnTextActive: { color: "#93c5fd", fontSize: 13, fontWeight: "500" },
  actionSection: { marginTop: 16, gap: 12 },
  producingCard: {
    backgroundColor: "rgba(234,179,8,0.1)",
    borderRadius: 12,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  producingText: { color: "#eab308", fontSize: 14, fontWeight: "500" },
  errorCard: {
    backgroundColor: "rgba(239,68,68,0.1)",
    borderRadius: 12,
    padding: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  errorCardText: { color: "#ef4444", fontWeight: "600" },
  retryBtn: {
    backgroundColor: "#ef4444",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryBtnText: { color: "#fff", fontWeight: "600" },
  finalVideoCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  finalVideoTitle: { color: "#fff", fontSize: 16, fontWeight: "700" },
  finalVideo: {
    width: "100%",
    aspectRatio: 9 / 16,
    borderRadius: 8,
    backgroundColor: "#000",
  },
  finalVideoActions: { flexDirection: "row", gap: 8 },
  downloadBtn: {
    flex: 1,
    backgroundColor: "#a855f7",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  downloadBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  redoBtn: {
    backgroundColor: "#2a2a2e",
    borderRadius: 10,
    padding: 12,
    paddingHorizontal: 20,
    alignItems: "center",
  },
  redoBtnText: { color: "#fff", fontWeight: "600" },
  summaryCard: {
    backgroundColor: "rgba(168,85,247,0.1)",
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  summaryTitle: { color: "#a855f7", fontSize: 14, fontWeight: "700" },
  summaryText: { color: "#ccc", fontSize: 13, lineHeight: 20 },
  finalizeBtn: {
    backgroundColor: "#a855f7",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
    marginTop: 16,
  },
  finalizeBtnDisabled: { opacity: 0.4 },
  finalizeBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  timelineSection: { marginTop: 24 },
  timelineTitle: { color: "#fff", fontSize: 18, fontWeight: "700", marginBottom: 12 },
});
