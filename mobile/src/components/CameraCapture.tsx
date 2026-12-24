import { useState, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import * as ImagePicker from "expo-image-picker";

interface CameraCaptureProps {
  onCaptureComplete: (uri: string, duration: number) => void;
  isUploading: boolean;
}

export function CameraCapture({
  onCaptureComplete,
  isUploading,
}: CameraCaptureProps) {
  const [isLaunching, setIsLaunching] = useState(false);

  const recordVideo = useCallback(async () => {
    setIsLaunching(true);
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Required", "Camera access is needed to record video shots.");
        setIsLaunching(false);
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos"],
        quality: 1,
        videoMaxDuration: 60,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const duration = asset.duration ? asset.duration / 1000 : 5;
        onCaptureComplete(asset.uri, duration);
      }
    } catch (err) {
      console.error("Camera launch error:", err);
      Alert.alert("Error", "Could not open camera. Please try again.");
    } finally {
      setIsLaunching(false);
    }
  }, [onCaptureComplete]);

  const pickVideo = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        quality: 1,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        onCaptureComplete(asset.uri, (asset.duration || 5000) / 1000);
      }
    } catch (err) {
      console.error("Picker error:", err);
      Alert.alert("Error", "Could not open photo library.");
    }
  }, [onCaptureComplete]);

  return (
    <View style={styles.container}>
      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={[styles.recordBtn, (isUploading || isLaunching) && styles.btnDisabled]}
          onPress={recordVideo}
          disabled={isUploading || isLaunching}
          activeOpacity={0.7}
          data-testid="button-record"
        >
          {isLaunching ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <>
              <View style={styles.recordDot} />
              <Text style={styles.recordBtnText}>Record Shot</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.uploadBtn, isUploading && styles.btnDisabled]}
          onPress={pickVideo}
          disabled={isUploading || isLaunching}
          activeOpacity={0.7}
          data-testid="button-upload"
        >
          <Text style={styles.uploadIcon}>+</Text>
          <Text style={styles.uploadBtnText}>Upload</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.hint}>
        Record opens your native camera with all modes
      </Text>

      {isUploading && (
        <View style={styles.uploadingRow}>
          <ActivityIndicator size="small" color="#a855f7" />
          <Text style={styles.uploadingText}>Uploading & analyzing shot...</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  buttonRow: { flexDirection: "row", gap: 10 },
  recordBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#a855f7",
    borderRadius: 14,
    paddingVertical: 18,
  },
  recordDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#ef4444",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.5)",
  },
  recordBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  uploadBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#1c1c1e",
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: "#333",
  },
  uploadIcon: {
    fontSize: 20,
    color: "#999",
    fontWeight: "600",
  },
  uploadBtnText: {
    color: "#999",
    fontSize: 14,
    fontWeight: "600",
  },
  btnDisabled: { opacity: 0.5 },
  hint: {
    color: "#555",
    fontSize: 11,
    textAlign: "center",
  },
  uploadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 8,
    backgroundColor: "rgba(168,85,247,0.08)",
    borderRadius: 10,
  },
  uploadingText: { color: "#a855f7", fontSize: 13, fontWeight: "500" },
});
