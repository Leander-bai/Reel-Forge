import { useState, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Video, Square, Upload, Camera, RotateCcw } from "lucide-react";

interface CameraCaptureProps {
  onCaptureComplete: (blob: Blob, duration: number) => void;
  isUploading: boolean;
}

const ZOOM_LEVELS = [0.5, 1, 2, 3, 5] as const;

export function CameraCapture({ onCaptureComplete, isUploading }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"camera" | "upload">("camera");
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [supportsZoom, setSupportsZoom] = useState(false);

  const applyZoom = useCallback(async (level: number, currentStream?: MediaStream | null) => {
    const s = currentStream || stream;
    if (!s) return;
    const videoTrack = s.getVideoTracks()[0];
    if (!videoTrack) return;

    const capabilities = videoTrack.getCapabilities?.();
    if (capabilities && "zoom" in capabilities) {
      const zoomCap = capabilities.zoom as { min: number; max: number };
      const clampedZoom = Math.max(zoomCap.min, Math.min(zoomCap.max, level));
      try {
        await videoTrack.applyConstraints({ advanced: [{ zoom: clampedZoom } as any] });
        setSupportsZoom(true);
      } catch {
        setSupportsZoom(false);
      }
    }
  }, [stream]);

  const startCamera = useCallback(async () => {
    try {
      setError(null);
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1080 },
          height: { ideal: 1920 },
          facingMode: "environment",
          videoStabilization: true,
        } as any,
        audio: true,
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      setCameraReady(true);

      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        const capabilities = videoTrack.getCapabilities?.();
        if (capabilities && "zoom" in capabilities) {
          setSupportsZoom(true);
          applyZoom(zoomLevel, mediaStream);
        }
      }
    } catch (err) {
      console.error("Camera access error:", err);
      setError("Camera access denied. Try uploading a file instead.");
      setMode("upload");
    }
  }, [zoomLevel, applyZoom]);

  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
    setCameraReady(false);
    setSupportsZoom(false);
  }, [stream]);

  useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [stream]);

  const handleZoomChange = useCallback((level: number) => {
    setZoomLevel(level);
    applyZoom(level);
  }, [applyZoom]);

  const startRecording = useCallback(() => {
    if (!stream) return;
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";

    const mediaRecorder = new MediaRecorder(stream, { mimeType });

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    mediaRecorder.onstop = () => {
      const duration = (Date.now() - startTimeRef.current) / 1000;
      const blob = new Blob(chunksRef.current, { type: "video/webm" });
      onCaptureComplete(blob, duration);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecordingTime(0);
    };

    mediaRecorderRef.current = mediaRecorder;
    startTimeRef.current = Date.now();
    mediaRecorder.start(1000);
    setIsRecording(true);

    timerRef.current = setInterval(() => {
      setRecordingTime((prev) => prev + 1);
    }, 1000);
  }, [stream, onCaptureComplete]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, [isRecording]);

  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const video = document.createElement("video");
      video.preload = "metadata";
      video.onloadedmetadata = () => {
        window.URL.revokeObjectURL(video.src);
        onCaptureComplete(file, video.duration);
      };
      video.src = URL.createObjectURL(file);
    },
    [onCaptureComplete]
  );

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Button
          variant={mode === "camera" ? "default" : "secondary"}
          size="sm"
          onClick={() => setMode("camera")}
          data-testid="button-mode-camera"
        >
          <Camera className="w-4 h-4 mr-1" />
          Camera
        </Button>
        <Button
          variant={mode === "upload" ? "default" : "secondary"}
          size="sm"
          onClick={() => {
            setMode("upload");
            stopCamera();
          }}
          data-testid="button-mode-upload"
        >
          <Upload className="w-4 h-4 mr-1" />
          Upload
        </Button>
      </div>

      {mode === "camera" ? (
        <div className="flex flex-col gap-3 items-center">
          <div className="relative bg-black rounded-2xl overflow-hidden border border-white/10 w-full max-w-sm" style={{ aspectRatio: "9 / 16" }}>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
            />
            {!cameraReady && !error && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/90">
                <div className="text-center text-white/60">
                  <Camera className="w-10 h-10 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Start camera to begin</p>
                </div>
              </div>
            )}
            {cameraReady && !isRecording && (
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-3 left-3 w-6 h-6 border-l-2 border-t-2 border-white/40" />
                <div className="absolute top-3 right-3 w-6 h-6 border-r-2 border-t-2 border-white/40" />
                <div className="absolute bottom-3 left-3 w-6 h-6 border-l-2 border-b-2 border-white/40" />
                <div className="absolute bottom-3 right-3 w-6 h-6 border-r-2 border-b-2 border-white/40" />
              </div>
            )}
            {isRecording && (
              <>
                <div className="absolute inset-0 pointer-events-none border-2 border-red-500/60 rounded-lg" />
                <div className="absolute top-3 left-3 flex items-center gap-2 bg-black/70 backdrop-blur-sm rounded-md px-3 py-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-white text-sm font-mono font-medium">
                    REC {formatTime(recordingTime)}
                  </span>
                </div>
              </>
            )}
            {cameraReady && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-black/60 backdrop-blur-sm rounded-full px-2 py-1">
                {ZOOM_LEVELS.map((level) => (
                  <button
                    key={level}
                    onClick={() => handleZoomChange(level)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                      zoomLevel === level
                        ? "bg-yellow-500 text-black"
                        : "text-white/70 hover:text-white"
                    }`}
                    data-testid={`button-zoom-${level}`}
                  >
                    {level === 0.5 ? ".5" : level}x
                  </button>
                ))}
              </div>
            )}
            {error && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/80">
                <p className="text-red-400 text-sm px-4 text-center">{error}</p>
              </div>
            )}
          </div>

          <div className="flex gap-2 justify-center">
            {!cameraReady ? (
              <Button onClick={startCamera} data-testid="button-start-camera">
                <Camera className="w-4 h-4 mr-2" />
                Start Camera
              </Button>
            ) : !isRecording ? (
              <>
                <Button
                  onClick={startRecording}
                  disabled={isUploading}
                  data-testid="button-start-recording"
                >
                  <Video className="w-4 h-4 mr-2" />
                  Record Shot
                </Button>
                <Button variant="secondary" onClick={stopCamera} data-testid="button-stop-camera">
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Reset
                </Button>
              </>
            ) : (
              <Button
                variant="destructive"
                onClick={stopRecording}
                data-testid="button-stop-recording"
              >
                <Square className="w-4 h-4 mr-2" />
                Stop Recording
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 items-center">
          <label
            className="flex flex-col items-center justify-center gap-3 p-8 border-2 border-dashed rounded-2xl cursor-pointer transition-colors hover:border-primary/50 hover:bg-muted/30 w-full max-w-sm"
            style={{ aspectRatio: "9 / 16" }}
            data-testid="label-upload-area"
          >
            <Upload className="w-10 h-10 text-muted-foreground" />
            <div className="text-center">
              <p className="font-medium">Drop a video file or click to browse</p>
              <p className="text-sm text-muted-foreground mt-1">
                MP4, WebM, MOV up to 100MB
              </p>
            </div>
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={handleFileUpload}
              disabled={isUploading}
              data-testid="input-file-upload"
            />
          </label>
        </div>
      )}
    </div>
  );
}
