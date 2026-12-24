import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { getUploadUrl } from "../lib/api";
import type { Shot } from "../types";

interface ShotCardProps {
  shot: Shot;
  sequencePosition: number;
  captureIndex: number;
  onDelete: (id: number) => void;
}

function ShotThumbnail({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.muted = true;
    p.loop = false;
  });
  return <VideoView player={player} style={styles.thumbnail} contentFit="cover" />;
}

export function ShotCard({ shot, sequencePosition, captureIndex, onDelete }: ShotCardProps) {
  const [expanded, setExpanded] = useState(false);
  const isAnalyzing = shot.status === "analyzing";
  const isReady = shot.status === "ready";
  const hasError = shot.status === "error";
  const wasReordered = isReady && shot.analysis && captureIndex !== sequencePosition;

  return (
    <View style={styles.card}>
      {shot.analysis?.suggestedTransition && sequencePosition > 0 && (
        <View style={styles.transitionRow}>
          <View style={styles.transitionLine} />
          <View style={styles.transitionBadge}>
            <Text style={styles.transitionText}>{shot.analysis.suggestedTransition}</Text>
          </View>
          <View style={styles.transitionLine} />
        </View>
      )}

      <TouchableOpacity
        style={styles.content}
        onPress={() => setExpanded(!expanded)}
        activeOpacity={0.8}
      >
        <View style={styles.thumbnailContainer}>
          <ShotThumbnail uri={getUploadUrl(shot.fileName)} />
          <View style={styles.orderBadge}>
            <Text style={styles.orderText}>#{sequencePosition + 1}</Text>
          </View>
          {shot.duration && (
            <View style={styles.durationBadge}>
              <Text style={styles.durationText}>{shot.duration.toFixed(1)}s</Text>
            </View>
          )}
          {isReady && shot.analysis?.caption && (
            <View style={styles.captionOverlay}>
              <Text style={styles.captionOverlayText} numberOfLines={2}>
                {shot.analysis.caption}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.info}>
          <View style={styles.headerRow}>
            <Text style={styles.shotTitle}>Shot {sequencePosition + 1}</Text>
            {isAnalyzing && (
              <View style={styles.statusBadge}>
                <Text style={styles.statusText}>Analyzing...</Text>
              </View>
            )}
            {isReady && (
              <View style={[styles.statusBadge, styles.readyBadge]}>
                <Text style={[styles.statusText, styles.readyText]}>Ready</Text>
              </View>
            )}
            {hasError && (
              <View style={[styles.statusBadge, styles.errorBadge]}>
                <Text style={[styles.statusText, styles.errorText]}>Error</Text>
              </View>
            )}
            {wasReordered && (
              <View style={styles.statusBadge}>
                <Text style={styles.statusText}>reordered</Text>
              </View>
            )}
          </View>

          {isReady && shot.analysis && (
            <>
              <Text style={styles.desc} numberOfLines={expanded ? undefined : 3}>
                {shot.analysis.sceneDescription}
              </Text>

              {shot.analysis.caption && (
                <View style={styles.captionBox}>
                  <Text style={styles.captionText}>{shot.analysis.caption}</Text>
                </View>
              )}

              {(shot.analysis.speedFactor != null && shot.analysis.speedFactor !== 1.0) ||
               (shot.analysis.colorGrade && shot.analysis.colorGrade !== "none") ||
               (shot.analysis.trimStart != null && shot.analysis.trimStart > 0) ||
               (shot.analysis.trimEnd != null && shot.analysis.trimEnd > 0) ||
               (shot.analysis.captionStyle && shot.analysis.captionStyle !== "static") ||
               (shot.analysis.captionSize && shot.analysis.captionSize !== "normal") ? (
                <View style={styles.effectsRow}>
                  {shot.analysis.speedFactor != null && shot.analysis.speedFactor !== 1.0 && (
                    <View style={[styles.effectBadge, styles.speedBadge]}>
                      <Text style={styles.speedBadgeText}>
                        {shot.analysis.speedFactor < 1 ? "slow-mo" : "speed"} {shot.analysis.speedFactor}x
                      </Text>
                    </View>
                  )}
                  {shot.analysis.colorGrade && shot.analysis.colorGrade !== "none" && (
                    <View style={[styles.effectBadge, styles.colorBadge]}>
                      <Text style={styles.colorBadgeText}>{shot.analysis.colorGrade}</Text>
                    </View>
                  )}
                  {((shot.analysis.trimStart != null && shot.analysis.trimStart > 0) ||
                    (shot.analysis.trimEnd != null && shot.analysis.trimEnd > 0)) && (
                    <View style={[styles.effectBadge, styles.trimBadge]}>
                      <Text style={styles.trimBadgeText}>
                        trimmed {((shot.analysis.trimStart || 0) + (shot.analysis.trimEnd || 0)).toFixed(1)}s
                      </Text>
                    </View>
                  )}
                  {shot.analysis.captionStyle && shot.analysis.captionStyle !== "static" && (
                    <View style={[styles.effectBadge,
                      shot.analysis.captionStyle === "mixed" ? styles.mixedBadge :
                      shot.analysis.captionStyle === "bold" ? styles.boldBadge :
                      shot.analysis.captionStyle === "highlight" ? styles.highlightBadge :
                      shot.analysis.captionStyle === "glow" ? styles.glowBadge :
                      styles.captionStyleBadge
                    ]}>
                      <Text style={
                        shot.analysis.captionStyle === "mixed" ? styles.mixedBadgeText :
                        shot.analysis.captionStyle === "bold" ? styles.boldBadgeText :
                        shot.analysis.captionStyle === "highlight" ? styles.highlightBadgeText :
                        shot.analysis.captionStyle === "glow" ? styles.glowBadgeText :
                        styles.captionStyleBadgeText
                      }>{shot.analysis.captionStyle}</Text>
                    </View>
                  )}
                  {shot.analysis.captionSize && shot.analysis.captionSize !== "normal" && (
                    <View style={[styles.effectBadge, styles.captionSizeBadge]}>
                      <Text style={styles.captionSizeBadgeText}>{shot.analysis.captionSize} text</Text>
                    </View>
                  )}
                </View>
              ) : null}

              {shot.analysis.sequenceReason && (
                <Text style={styles.reason} numberOfLines={expanded ? undefined : undefined}>
                  {shot.analysis.sequenceReason}
                </Text>
              )}

              {!expanded && (
                <Text style={styles.expandHint}>Tap to see more</Text>
              )}

              {expanded && (
                <>
                  {shot.analysis.tags && shot.analysis.tags.length > 0 && (
                    <View style={styles.tagRow}>
                      {shot.analysis.tags.map((tag, i) => (
                        <View key={i} style={styles.tag}>
                          <Text style={styles.tagText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {shot.analysis.qualityScore != null && (
                    <View style={styles.qualityRow}>
                      <View style={styles.qualityBar}>
                        <View
                          style={[
                            styles.qualityFill,
                            {
                              width: `${shot.analysis.qualityScore * 100}%`,
                              backgroundColor:
                                shot.analysis.qualityScore >= 0.8
                                  ? "#22c55e"
                                  : shot.analysis.qualityScore >= 0.5
                                  ? "#eab308"
                                  : "#ef4444",
                            },
                          ]}
                        />
                      </View>
                      <Text style={styles.qualityText}>
                        {Math.round(shot.analysis.qualityScore * 100)}%
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity style={styles.deleteBtn} onPress={() => onDelete(shot.id)}>
                    <Text style={styles.deleteText}>Delete Shot</Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}

          {isAnalyzing && (
            <View style={styles.skeletons}>
              <View style={styles.skeleton} />
              <View style={[styles.skeleton, { width: "75%" }]} />
              <View style={[styles.skeleton, { width: "50%" }]} />
            </View>
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12 },
  transitionRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  transitionLine: { flex: 1, height: 1, backgroundColor: "#333" },
  transitionBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: "#1c1c1e",
    borderRadius: 10,
    marginHorizontal: 8,
  },
  transitionText: { color: "#999", fontSize: 11 },
  content: {
    flexDirection: "row",
    backgroundColor: "#1c1c1e",
    borderRadius: 12,
    padding: 12,
    gap: 12,
  },
  thumbnailContainer: { width: 80, aspectRatio: 9 / 16, borderRadius: 8, overflow: "hidden" },
  thumbnail: { width: "100%", height: "100%" },
  orderBadge: {
    position: "absolute",
    top: 4,
    left: 4,
    backgroundColor: "#a855f7",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  orderText: { color: "#fff", fontSize: 10, fontWeight: "700", fontFamily: "monospace" },
  durationBadge: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  durationText: { color: "#fff", fontSize: 10, fontFamily: "monospace" },
  captionOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(0,0,0,0.7)",
    padding: 4,
  },
  captionOverlayText: { color: "#fff", fontSize: 8, textAlign: "center" },
  info: { flex: 1, gap: 6 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  shotTitle: { color: "#fff", fontSize: 15, fontWeight: "600" },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: "#2a2a2e",
    borderRadius: 10,
  },
  statusText: { color: "#999", fontSize: 11 },
  readyBadge: { backgroundColor: "rgba(168,85,247,0.2)" },
  readyText: { color: "#a855f7" },
  errorBadge: { backgroundColor: "rgba(239,68,68,0.2)" },
  errorText: { color: "#ef4444" },
  desc: { color: "#aaa", fontSize: 13, lineHeight: 18 },
  captionBox: {
    backgroundColor: "rgba(168,85,247,0.1)",
    borderWidth: 1,
    borderColor: "rgba(168,85,247,0.2)",
    borderRadius: 6,
    padding: 8,
  },
  captionText: { color: "#d8b4fe", fontSize: 12, fontWeight: "500" },
  effectsRow: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  effectBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  speedBadge: { backgroundColor: "rgba(234,179,8,0.15)" },
  speedBadgeText: { color: "#eab308", fontSize: 11, fontWeight: "600" },
  colorBadge: { backgroundColor: "rgba(96,165,250,0.15)" },
  colorBadgeText: { color: "#60a5fa", fontSize: 11, fontWeight: "600" },
  trimBadge: { backgroundColor: "rgba(34,197,94,0.15)" },
  trimBadgeText: { color: "#22c55e", fontSize: 11, fontWeight: "600" },
  captionStyleBadge: { backgroundColor: "rgba(244,114,182,0.15)" },
  captionStyleBadgeText: { color: "#f472b6", fontSize: 11, fontWeight: "600" },
  mixedBadge: { backgroundColor: "rgba(255,215,0,0.15)" },
  mixedBadgeText: { color: "#FFD700", fontSize: 11, fontWeight: "600" },
  boldBadge: { backgroundColor: "rgba(255,255,255,0.12)" },
  boldBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  highlightBadge: { backgroundColor: "rgba(255,215,0,0.2)" },
  highlightBadgeText: { color: "#FFC107", fontSize: 11, fontWeight: "600" },
  glowBadge: { backgroundColor: "rgba(168,85,247,0.15)" },
  glowBadgeText: { color: "#c084fc", fontSize: 11, fontWeight: "600" },
  captionSizeBadge: { backgroundColor: "rgba(251,146,60,0.15)" },
  captionSizeBadgeText: { color: "#fb923c", fontSize: 11, fontWeight: "600" },
  reason: { color: "#777", fontSize: 12, fontStyle: "italic" },
  expandHint: { color: "#a855f7", fontSize: 11, fontWeight: "500" },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  tag: { backgroundColor: "#2a2a2e", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  tagText: { color: "#999", fontSize: 11 },
  qualityRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  qualityBar: {
    flex: 1,
    height: 6,
    backgroundColor: "#2a2a2e",
    borderRadius: 3,
    overflow: "hidden",
  },
  qualityFill: { height: "100%", borderRadius: 3 },
  qualityText: { color: "#999", fontSize: 11, fontFamily: "monospace" },
  skeletons: { gap: 6 },
  skeleton: { height: 14, backgroundColor: "#2a2a2e", borderRadius: 4, width: "100%" },
  deleteBtn: { alignSelf: "flex-start", marginTop: 4 },
  deleteText: { color: "#ef4444", fontSize: 12 },
});
