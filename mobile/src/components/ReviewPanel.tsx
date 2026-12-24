import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import type { EditReview } from "../types";

interface ReviewPanelProps {
  review: EditReview;
  totalRounds: number;
}

function ScoreBar({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = score >= 0.8 ? "#22c55e" : score >= 0.6 ? "#eab308" : score >= 0.4 ? "#f97316" : "#ef4444";
  return (
    <View style={scoreStyles.container}>
      <View style={scoreStyles.track}>
        <View style={[scoreStyles.fill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      <Text style={[scoreStyles.label, { color }]}>{pct}%</Text>
    </View>
  );
}

const scoreStyles = StyleSheet.create({
  container: { flexDirection: "row", alignItems: "center", gap: 8 },
  track: { flex: 1, height: 6, backgroundColor: "#2a2a2e", borderRadius: 3, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  label: { fontSize: 14, fontWeight: "700", width: 40, textAlign: "right" },
});

function ReviewSection({ title, content, color }: { title: string; content: string; color: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = content.length > 120;
  const displayText = !isLong || expanded ? content : content.slice(0, 120) + "...";

  return (
    <TouchableOpacity
      style={sectionStyles.container}
      onPress={() => isLong && setExpanded(!expanded)}
      activeOpacity={isLong ? 0.7 : 1}
    >
      <Text style={[sectionStyles.title, { color }]}>{title}</Text>
      <Text style={sectionStyles.content}>{displayText}</Text>
      {isLong && (
        <Text style={sectionStyles.toggle}>{expanded ? "Show less" : "Tap to read more"}</Text>
      )}
    </TouchableOpacity>
  );
}

const sectionStyles = StyleSheet.create({
  container: { gap: 4 },
  title: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  content: { color: "#ccc", fontSize: 13, lineHeight: 19 },
  toggle: { color: "#666", fontSize: 11, marginTop: 2 },
});

export function ReviewPanel({ review, totalRounds }: ReviewPanelProps) {
  const [expanded, setExpanded] = useState(false);

  const fixes = (review.shotFixes as any[]) || [];
  const fixCount = fixes.length;

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setExpanded(!expanded)}
        activeOpacity={0.7}
        data-testid="button-toggle-review"
      >
        <View style={styles.headerLeft}>
          <Text style={styles.headerIcon}>{'🔍'}</Text>
          <View>
            <Text style={styles.headerTitle}>Edit Quality Review</Text>
            <Text style={styles.headerSub}>
              Round {review.round} of {totalRounds}
              {fixCount > 0 ? ` · ${fixCount} fix${fixCount > 1 ? "es" : ""} applied` : ""}
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          {review.overallScore != null && <ScoreBar score={review.overallScore} />}
          <Text style={styles.chevron}>{expanded ? "▲" : "▼"}</Text>
        </View>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.body}>
          {review.captionQuality && (
            <ReviewSection title="Captions" content={review.captionQuality} color="#a78bfa" />
          )}
          {review.sequenceQuality && (
            <ReviewSection title="Sequence" content={review.sequenceQuality} color="#60a5fa" />
          )}
          {review.transitionQuality && (
            <ReviewSection title="Transitions" content={review.transitionQuality} color="#34d399" />
          )}
          {review.styleConsistency && (
            <ReviewSection title="Style Match" content={review.styleConsistency} color="#fbbf24" />
          )}
          {review.pacingNotes && (
            <ReviewSection title="Pacing" content={review.pacingNotes} color="#f87171" />
          )}

          {review.improvements && (
            <View style={styles.improvementsSection}>
              <Text style={styles.improvementsTitle}>Top Improvements</Text>
              <Text style={styles.improvementsText}>{review.improvements}</Text>
            </View>
          )}

          {fixCount > 0 && (
            <View style={styles.fixesSection}>
              <Text style={styles.fixesTitle}>Auto-Applied Fixes</Text>
              {fixes.map((fix: any, i: number) => (
                <View key={i} style={styles.fixItem}>
                  <Text style={styles.fixIssue}>Shot #{fix.shotId}: {fix.issue}</Text>
                  {fix.fixedCaption && (
                    <Text style={styles.fixDetail}>New caption: "{fix.fixedCaption}"</Text>
                  )}
                  {fix.fixedTransition && (
                    <Text style={styles.fixDetail}>New transition: {fix.fixedTransition}</Text>
                  )}
                  {fix.fixedOrder !== undefined && (
                    <Text style={styles.fixDetail}>Moved to position #{fix.fixedOrder}</Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "rgba(96,165,250,0.08)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.2)",
    marginTop: 12,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 14,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  headerIcon: { fontSize: 20 },
  headerTitle: { color: "#fff", fontSize: 14, fontWeight: "700" },
  headerSub: { color: "#888", fontSize: 11, marginTop: 1 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8, width: 100 },
  chevron: { color: "#666", fontSize: 10 },
  body: {
    padding: 14,
    paddingTop: 0,
    gap: 14,
  },
  improvementsSection: {
    backgroundColor: "rgba(251,191,36,0.08)",
    borderRadius: 8,
    padding: 12,
    gap: 6,
  },
  improvementsTitle: { color: "#fbbf24", fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  improvementsText: { color: "#ccc", fontSize: 13, lineHeight: 19 },
  fixesSection: {
    backgroundColor: "rgba(34,197,94,0.08)",
    borderRadius: 8,
    padding: 12,
    gap: 8,
  },
  fixesTitle: { color: "#22c55e", fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  fixItem: {
    borderLeftWidth: 2,
    borderLeftColor: "#22c55e",
    paddingLeft: 10,
    gap: 2,
  },
  fixIssue: { color: "#ccc", fontSize: 12 },
  fixDetail: { color: "#86efac", fontSize: 11 },
});
