import { useState, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { apiGet, apiPost, apiDelete, uploadStyleVideo } from "../lib/api";
import type { Project, StyleTemplate } from "../types";

function ExpandableTemplateCard({
  template: t,
  onDelete,
}: {
  template: StyleTemplate;
  onDelete: (id: number, title: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <TouchableOpacity
      style={styles.templateCard}
      onPress={() => setExpanded(!expanded)}
      onLongPress={() => onDelete(t.id, t.title)}
      activeOpacity={0.8}
      data-testid={`card-template-${t.id}`}
    >
      <View style={styles.templateHeader}>
        <View style={styles.templateTitleRow}>
          <Text style={styles.templateTitle}>{t.title}</Text>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: t.status === "ready" ? "#22c55e" : "#eab308" },
            ]}
          />
        </View>
        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={() => onDelete(t.id, t.title)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          data-testid={`button-delete-template-${t.id}`}
        >
          <Text style={styles.deleteBtnText}>✕</Text>
        </TouchableOpacity>
      </View>
      {t.status === "ready" && (
        <>
          {t.pacing && (
            <View style={styles.templateField}>
              <Text style={styles.templateFieldLabel}>Pacing</Text>
              <Text style={styles.templateDetail} numberOfLines={expanded ? undefined : 2}>
                {t.pacing}
              </Text>
            </View>
          )}
          {expanded && (
            <>
              {t.captionFormat && (
                <View style={styles.templateField}>
                  <Text style={styles.templateFieldLabel}>Caption Format</Text>
                  <Text style={styles.templateDetail}>{t.captionFormat}</Text>
                </View>
              )}
              {t.transitionStyle && (
                <View style={styles.templateField}>
                  <Text style={styles.templateFieldLabel}>Transitions</Text>
                  <Text style={styles.templateDetail}>{t.transitionStyle}</Text>
                </View>
              )}
              {t.textPlacement && (
                <View style={styles.templateField}>
                  <Text style={styles.templateFieldLabel}>Text Placement</Text>
                  <Text style={styles.templateDetail}>{t.textPlacement}</Text>
                </View>
              )}
              {t.tone && (
                <View style={styles.templateField}>
                  <Text style={styles.templateFieldLabel}>Tone</Text>
                  <Text style={styles.templateDetail}>{t.tone}</Text>
                </View>
              )}
              {t.sequencingStyle && (
                <View style={styles.templateField}>
                  <Text style={styles.templateFieldLabel}>Sequencing</Text>
                  <Text style={styles.templateDetail}>{t.sequencingStyle}</Text>
                </View>
              )}
            </>
          )}
          <Text style={styles.expandHint}>{expanded ? "Tap to collapse" : "Tap to see full analysis"}</Text>
        </>
      )}
      {t.status === "analyzing" && (
        <Text style={styles.analyzingText}>AI is analyzing...</Text>
      )}
    </TouchableOpacity>
  );
}

export function HomeScreen({ navigation }: any) {
  const queryClient = useQueryClient();
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [styleModalVisible, setStyleModalVisible] = useState(false);
  const [styleTitle, setStyleTitle] = useState("My Editing Style");
  const [pendingStyleUri, setPendingStyleUri] = useState<string | null>(null);
  const [isUploadingStyle, setIsUploadingStyle] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [genre, setGenre] = useState("vlog");
  const [mood, setMood] = useState("casual");
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(null);

  const { data: projects = [], isLoading: loadingProjects, refetch: refetchProjects } = useQuery({
    queryKey: ["projects"],
    queryFn: () => apiGet<Project[]>("/api/projects"),
  });

  const { data: templates = [], isLoading: loadingTemplates, refetch: refetchTemplates } = useQuery({
    queryKey: ["templates"],
    queryFn: () => apiGet<StyleTemplate[]>("/api/style-templates"),
  });

  const createProjectMutation = useMutation({
    mutationFn: (data: any) => apiPost<Project>("/api/projects", data),
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setShowCreateProject(false);
      setTitle("");
      setDescription("");
      navigation.navigate("Editor", { projectId: project.id, projectTitle: project.title });
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: (id: number) => apiDelete(`/api/projects/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: (id: number) => apiDelete(`/api/style-templates/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["templates"] }),
  });

  const handleUploadStyle = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      quality: 1,
    });

    if (result.canceled || !result.assets[0]) return;

    setPendingStyleUri(result.assets[0].uri);
    setStyleTitle("My Editing Style");
    setStyleModalVisible(true);
  }, []);

  const handleConfirmStyleUpload = useCallback(async () => {
    if (!pendingStyleUri || !styleTitle.trim()) return;
    setIsUploadingStyle(true);
    try {
      await uploadStyleVideo(styleTitle.trim(), pendingStyleUri);
      queryClient.invalidateQueries({ queryKey: ["templates"] });
      setStyleModalVisible(false);
      setPendingStyleUri(null);
      Alert.alert("Uploaded", "AI is analyzing the editing style...");
    } catch {
      Alert.alert("Error", "Failed to upload style video");
    } finally {
      setIsUploadingStyle(false);
    }
  }, [pendingStyleUri, styleTitle, queryClient]);

  const handleDeleteProject = useCallback(
    (id: number, title: string) => {
      Alert.alert("Delete Project", `Delete "${title}"?`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteProjectMutation.mutate(id),
        },
      ]);
    },
    [deleteProjectMutation]
  );

  const handleDeleteTemplate = useCallback(
    (id: number, title: string) => {
      Alert.alert("Delete Style", `Delete "${title}" editing style?`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteTemplateMutation.mutate(id),
        },
      ]);
    },
    [deleteTemplateMutation]
  );

  const refreshing = loadingProjects || loadingTemplates;

  return (
    <>
    <Modal
      visible={styleModalVisible}
      transparent
      animationType="fade"
      onRequestClose={() => setStyleModalVisible(false)}
    >
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Style Template Title</Text>
          <Text style={styles.modalSub}>Give this editing style a name</Text>
          <TextInput
            style={styles.input}
            value={styleTitle}
            onChangeText={setStyleTitle}
            placeholder="My Editing Style"
            placeholderTextColor="#666"
            autoFocus
          />
          <View style={styles.modalActions}>
            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => {
                setStyleModalVisible(false);
                setPendingStyleUri(null);
              }}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.createBtn, (!styleTitle.trim() || isUploadingStyle) && styles.createBtnDisabled]}
              onPress={handleConfirmStyleUpload}
              disabled={!styleTitle.trim() || isUploadingStyle}
            >
              {isUploadingStyle ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.createBtnText}>Create</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            refetchProjects();
            refetchTemplates();
          }}
          tintColor="#a855f7"
        />
      }
    >
      <Text style={styles.title}>CutFlow</Text>
      <Text style={styles.subtitle}>AI Film Editor</Text>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Style Templates</Text>
          <TouchableOpacity style={styles.addBtn} onPress={handleUploadStyle}>
            <Text style={styles.addBtnText}>+ Upload Reference</Text>
          </TouchableOpacity>
        </View>

        {templates.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              Upload a reference video to teach the AI your editing style
            </Text>
          </View>
        ) : (
          templates.map((t) => (
            <ExpandableTemplateCard key={t.id} template={t} onDelete={handleDeleteTemplate} />
          ))
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Projects</Text>
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setShowCreateProject(!showCreateProject)}
          >
            <Text style={styles.addBtnText}>+ New Project</Text>
          </TouchableOpacity>
        </View>

        {showCreateProject && (
          <View style={styles.createCard}>
            <TextInput
              style={styles.input}
              placeholder="Project title"
              placeholderTextColor="#666"
              value={title}
              onChangeText={setTitle}
            />
            <TextInput
              style={[styles.input, styles.inputMulti]}
              placeholder="Description (optional)"
              placeholderTextColor="#666"
              value={description}
              onChangeText={setDescription}
              multiline
            />
            <View style={styles.pickerRow}>
              {["vlog", "drama", "documentary", "comedy"].map((g) => (
                <TouchableOpacity
                  key={g}
                  style={[styles.chip, genre === g && styles.chipActive]}
                  onPress={() => setGenre(g)}
                >
                  <Text style={[styles.chipText, genre === g && styles.chipTextActive]}>
                    {g}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.pickerRow}>
              {["casual", "dramatic", "upbeat", "neutral"].map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, mood === m && styles.chipActive]}
                  onPress={() => setMood(m)}
                >
                  <Text style={[styles.chipText, mood === m && styles.chipTextActive]}>
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {templates.filter((t) => t.status === "ready").length > 0 && (
              <View>
                <Text style={styles.fieldLabel}>Style Template</Text>
                <View style={styles.pickerRow}>
                  <TouchableOpacity
                    style={[styles.chip, selectedTemplateId === null && styles.chipActive]}
                    onPress={() => setSelectedTemplateId(null)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selectedTemplateId === null && styles.chipTextActive,
                      ]}
                    >
                      None
                    </Text>
                  </TouchableOpacity>
                  {templates
                    .filter((t) => t.status === "ready")
                    .map((t) => (
                      <TouchableOpacity
                        key={t.id}
                        style={[styles.chip, selectedTemplateId === t.id && styles.chipActive]}
                        onPress={() => setSelectedTemplateId(t.id)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            selectedTemplateId === t.id && styles.chipTextActive,
                          ]}
                        >
                          {t.title}
                        </Text>
                      </TouchableOpacity>
                    ))}
                </View>
              </View>
            )}

            <TouchableOpacity
              style={[styles.createBtn, !title && styles.createBtnDisabled]}
              onPress={() =>
                createProjectMutation.mutate({
                  title,
                  description: description || undefined,
                  genre,
                  mood,
                  styleTemplateId: selectedTemplateId,
                })
              }
              disabled={!title || createProjectMutation.isPending}
            >
              {createProjectMutation.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.createBtnText}>Create Project</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {projects.length === 0 && !showCreateProject ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No projects yet. Create one to start editing!</Text>
          </View>
        ) : (
          projects.map((p) => (
            <TouchableOpacity
              key={p.id}
              style={styles.projectCard}
              onPress={() =>
                navigation.navigate("Editor", { projectId: p.id, projectTitle: p.title })
              }
              onLongPress={() => handleDeleteProject(p.id, p.title)}
            >
              <View style={styles.projectHeader}>
                <Text style={styles.projectTitle}>{p.title}</Text>
                <View
                  style={[
                    styles.projectStatus,
                    p.status === "complete" && styles.projectComplete,
                    p.status === "producing" && styles.projectProducing,
                  ]}
                >
                  <Text style={styles.projectStatusText}>{p.status}</Text>
                </View>
              </View>
              {p.description && (
                <Text style={styles.projectDesc} numberOfLines={1}>
                  {p.description}
                </Text>
              )}
              <View style={styles.projectMeta}>
                <Text style={styles.metaText}>{p.genre}</Text>
                <Text style={styles.metaDot}>·</Text>
                <Text style={styles.metaText}>{p.mood}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </View>
    </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  content: { padding: 20, paddingTop: 60 },
  title: { fontSize: 32, fontWeight: "800", color: "#fff" },
  subtitle: { fontSize: 15, color: "#a855f7", fontWeight: "600", marginBottom: 24 },
  section: { marginBottom: 32 },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: "700", color: "#fff" },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#a855f7",
    borderRadius: 8,
  },
  addBtnText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  emptyCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: 12,
    padding: 24,
    alignItems: "center",
  },
  emptyText: { color: "#666", fontSize: 14, textAlign: "center" },
  templateCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  templateHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  templateTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  templateTitle: { color: "#fff", fontSize: 15, fontWeight: "600" },
  deleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(239,68,68,0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  deleteBtnText: { color: "#ef4444", fontSize: 14, fontWeight: "700" },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  templateDetail: { color: "#888", fontSize: 12, marginTop: 2, lineHeight: 17 },
  templateField: { marginTop: 8 },
  templateFieldLabel: { color: "#a855f7", fontSize: 11, fontWeight: "600", marginBottom: 2 },
  expandHint: { color: "#a855f7", fontSize: 11, fontWeight: "500", marginTop: 8 },
  analyzingText: { color: "#eab308", fontSize: 12, marginTop: 4 },
  createCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: 12,
    padding: 16,
    gap: 12,
    marginBottom: 12,
  },
  input: {
    backgroundColor: "#2a2a2e",
    borderRadius: 8,
    padding: 12,
    color: "#fff",
    fontSize: 15,
  },
  inputMulti: { minHeight: 60, textAlignVertical: "top" },
  pickerRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#2a2a2e",
    borderRadius: 16,
  },
  chipActive: { backgroundColor: "#a855f7" },
  chipText: { color: "#999", fontSize: 13, fontWeight: "500" },
  chipTextActive: { color: "#fff" },
  fieldLabel: { color: "#888", fontSize: 12, marginBottom: 6 },
  createBtn: {
    backgroundColor: "#a855f7",
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
  },
  createBtnDisabled: { opacity: 0.5 },
  createBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  projectCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  projectHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  projectTitle: { color: "#fff", fontSize: 16, fontWeight: "600", flex: 1 },
  projectStatus: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: "#2a2a2e",
    borderRadius: 10,
  },
  projectComplete: { backgroundColor: "rgba(34,197,94,0.2)" },
  projectProducing: { backgroundColor: "rgba(234,179,8,0.2)" },
  projectStatusText: { color: "#999", fontSize: 11, fontWeight: "500" },
  projectDesc: { color: "#888", fontSize: 13, marginBottom: 4 },
  projectMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { color: "#666", fontSize: 12 },
  metaDot: { color: "#444" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: 16,
    padding: 24,
    width: "100%",
    maxWidth: 360,
    gap: 12,
  },
  modalTitle: { color: "#fff", fontSize: 18, fontWeight: "700" },
  modalSub: { color: "#888", fontSize: 14 },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: "#2a2a2e",
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
  },
  modalCancelText: { color: "#999", fontWeight: "600", fontSize: 15 },
});
