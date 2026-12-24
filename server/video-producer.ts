import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

interface SubClip {
  start: number;
  end: number;
  speedFactor: number;
}

interface ShotForMerge {
  filePath: string;
  caption: string;
  suggestedOrder: number;
  suggestedTransition: string;
  speedFactor: number;
  colorGrade: string;
  trimStart: number;
  trimEnd: number;
  duration: number;
  captionStyle?: string;
  captionSize?: string;
  subClips?: SubClip[] | null;
  clipVolume?: number;
}

const uploadDir = path.join(process.cwd(), "uploads");

const targetW = 1080;
const targetH = 1920;
const captionY = "(h*3/4)-th";

const MAX_CAPTION_CHARS = 40;

const CAPTION_SIZE_MAP: Record<string, number> = {
  small: 32,
  normal: 42,
  large: 52,
};

function getCaptionFontSize(captionSize?: string): number {
  return CAPTION_SIZE_MAP[captionSize || "normal"] || 42;
}

function findFont(name: string): string {
  try {
    const result = execSync(`fc-match "${name}" --format="%{file}"`, { timeout: 5000 }).toString().trim();
    if (result && require("fs").existsSync(result)) return result;
  } catch {}
  return "";
}

const FONT_BOLD = findFont("Liberation Sans:style=Bold") || findFont("DejaVu Sans:style=Bold");
const FONT_BOLD_ITALIC = findFont("Liberation Sans:style=Bold Italic") || findFont("DejaVu Sans:style=Bold");
const FONT_SERIF_ITALIC = findFont("Liberation Serif:style=Italic") || findFont("DejaVu Serif:style=Book");
const FONT_SERIF_BOLD_ITALIC = findFont("Liberation Serif:style=Bold Italic") || findFont("DejaVu Serif:style=Bold");

function fontParam(fontPath: string): string {
  if (!fontPath) return "";
  return `fontfile=${fontPath.replace(/:/g, "\\:")}:`;
}

function clampFontSize(requestedFs: number, textLength: number): number {
  const maxWidth = targetW - 120;
  const avgCharWidth = requestedFs * 0.6;
  const estimatedWidth = textLength * avgCharWidth;
  if (estimatedWidth > maxWidth) {
    return Math.max(24, Math.floor(maxWidth / (textLength * 0.6)));
  }
  return requestedFs;
}

function buildCaptionFilter(caption: string, style: string, fs: number, segmentDuration: number): string {
  const safeCaption = sanitizeCaption(caption);
  if (!safeCaption) return "";

  const cfs = clampFontSize(fs, safeCaption.length);
  const shadow = `:shadowx=4:shadowy=4:shadowcolor=black@0.6`;
  const boldFont = fontParam(FONT_BOLD);
  const xCenter = `x=max(60\\,(w-text_w)/2)`;
  const baseDrawtext = `${boldFont}fontsize=${cfs}:fontcolor=white:borderw=2:bordercolor=black@0.5:${xCenter}:y=${captionY}${shadow}`;

  switch (style) {
    case "fade": {
      const dur = segmentDuration > 0 ? segmentDuration : 5;
      if (dur < 1.5) {
        return `,drawtext=text='${safeCaption}':${baseDrawtext}`;
      }
      const fadeOut = Math.max(dur - 0.5, 0.5);
      const alphaExpr = `if(lt(t\\,0.5)\\,t/0.5\\,if(gt(t\\,${fadeOut.toFixed(2)})\\,(${dur.toFixed(2)}-t)/0.5\\,1))`;
      return `,drawtext=text='${safeCaption}':${baseDrawtext}:alpha='${alphaExpr}'`;
    }
    case "typewriter": {
      const charDelay = 0.06;
      let filters = "";
      for (let i = 1; i <= safeCaption.length; i++) {
        const partialText = safeCaption.slice(0, i);
        const startTime = ((i - 1) * charDelay).toFixed(3);
        const endTime = i < safeCaption.length ? (i * charDelay).toFixed(3) : "9999";
        filters += `,drawtext=text='${partialText}':${baseDrawtext}:enable='between(t\\,${startTime}\\,${endTime})'`;
      }
      return filters;
    }
    case "pop": {
      const popFs = clampFontSize(fs, safeCaption.length);
      const fsExpr = `if(lt(t\\,0.15)\\,${Math.round(popFs * 1.3)}-${Math.round(popFs * 0.3)}*(t/0.15)\\,${popFs})`;
      return `,drawtext=text='${safeCaption}':${boldFont}fontsize='${fsExpr}':fontcolor=white:borderw=2:bordercolor=black@0.5:${xCenter}:y=${captionY}${shadow}`;
    }
    case "bold": {
      const upperText = safeCaption.toUpperCase();
      const bigFs = clampFontSize(Math.round(fs * 1.3), upperText.length);
      const boldBase = `${boldFont}fontsize=${bigFs}:fontcolor=white:borderw=4:bordercolor=black@0.7:${xCenter}:y=${captionY}:shadowx=6:shadowy=6:shadowcolor=black@0.8`;
      return `,drawtext=text='${upperText}':${boldBase}`;
    }
    case "highlight": {
      const hlFont = fontParam(FONT_BOLD);
      const hlFs = clampFontSize(Math.round(fs * 1.15), safeCaption.length);
      const hlBase = `${hlFont}fontsize=${hlFs}:fontcolor=#FFD700:borderw=3:bordercolor=#8B6914@0.6:${xCenter}:y=${captionY}:shadowx=5:shadowy=5:shadowcolor=black@0.8`;
      return `,drawtext=text='${safeCaption}':${hlBase}`;
    }
    case "mixed": {
      const words = safeCaption.split(" ");
      let line1: string, line2: string;
      if (words.length <= 1) {
        line1 = safeCaption.toUpperCase();
        line2 = "";
      } else {
        const mid = Math.ceil(words.length / 2);
        line1 = words.slice(0, mid).join(" ").toUpperCase();
        line2 = words.slice(mid).join(" ");
      }
      const line1Fs = clampFontSize(Math.round(fs * 1.3), line1.length);
      const line2Fs = clampFontSize(Math.round(fs * 1.15), line2.length);
      const l1Font = fontParam(FONT_BOLD);
      const l2Font = fontParam(FONT_SERIF_BOLD_ITALIC);
      const yLine1 = `(h*3/4)-th*2-10`;
      const yLine2 = `(h*3/4)-th+10`;
      let filter = `,drawtext=text='${line1}':${l1Font}fontsize=${line1Fs}:fontcolor=white:borderw=3:bordercolor=black@0.5:x=max(60\\,(w-text_w)/2):y=${yLine1}:shadowx=5:shadowy=5:shadowcolor=black@0.7`;
      if (line2) {
        filter += `,drawtext=text='${line2}':${l2Font}fontsize=${line2Fs}:fontcolor=#FFD700:borderw=2:bordercolor=#8B6914@0.4:x=max(60\\,(w-text_w)/2):y=${yLine2}:shadowx=4:shadowy=4:shadowcolor=black@0.6`;
      }
      return filter;
    }
    case "glow": {
      const glowFs = clampFontSize(Math.round(fs * 1.1), safeCaption.length);
      const glowFont = fontParam(FONT_BOLD);
      let filter = `,drawtext=text='${safeCaption}':${glowFont}fontsize=${glowFs + 4}:fontcolor=white@0.15:borderw=8:bordercolor=white@0.1:${xCenter}:y=${captionY}:shadowx=0:shadowy=0`;
      filter += `,drawtext=text='${safeCaption}':${glowFont}fontsize=${glowFs + 2}:fontcolor=white@0.3:borderw=5:bordercolor=white@0.15:${xCenter}:y=${captionY}:shadowx=0:shadowy=0`;
      filter += `,drawtext=text='${safeCaption}':${glowFont}fontsize=${glowFs}:fontcolor=white:borderw=2:bordercolor=white@0.3:${xCenter}:y=${captionY}:shadowx=3:shadowy=3:shadowcolor=black@0.5`;
      return filter;
    }
    case "none":
      return "";
    case "static":
    default:
      return `,drawtext=text='${safeCaption}':${baseDrawtext}`;
  }
}

function sanitizeCaption(text: string): string {
  let cleaned = text
    .replace(/'/g, "\u2019")
    .replace(/"/g, "\u201C")
    .replace(/\\/g, "")
    .replace(/:/g, "\\:")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/%/g, "%%")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, " ")
    .trim();

  if (cleaned.length > MAX_CAPTION_CHARS) {
    cleaned = cleaned.slice(0, MAX_CAPTION_CHARS - 3) + "...";
  }

  return cleaned;
}

function getVideoInfo(filePath: string): { width: number; height: number; rotation: number } {
  let width = 1920, height = 1080, rotation = 0;
  try {
    const probeJson = execSync(
      `ffprobe -v quiet -select_streams v:0 -show_entries stream=width,height -show_entries stream_side_data=rotation -of json "${filePath}"`,
      { timeout: 10000 }
    ).toString();
    const parsed = JSON.parse(probeJson);
    if (parsed.streams?.[0]) {
      width = parsed.streams[0].width;
      height = parsed.streams[0].height;
      const sideData = parsed.streams[0].side_data_list;
      if (sideData) {
        for (const sd of sideData) {
          if (sd.rotation !== undefined) {
            rotation = Math.abs(parseInt(sd.rotation));
          }
        }
      }
    }
  } catch {}

  if (rotation === 0) {
    try {
      const probeFormat = execSync(
        `ffprobe -v quiet -show_entries format_tags=rotate -of default=noprint_wrappers=1:nokey=1 "${filePath}"`,
        { timeout: 10000 }
      ).toString().trim();
      if (probeFormat) {
        rotation = Math.abs(parseInt(probeFormat));
      }
    } catch {}
  }

  return { width, height, rotation };
}

function buildColorGradeFilter(colorGrade: string): string {
  switch (colorGrade) {
    case "warm":
      return ",eq=saturation=1.15,colorbalance=rs=0.08:gs=0.02:bs=-0.06:rm=0.06:gm=0.02:bm=-0.04";
    case "cool":
      return ",eq=saturation=1.05,colorbalance=rs=-0.06:gs=-0.02:bs=0.1:rm=-0.04:gm=0.0:bm=0.08";
    case "cinematic":
      return ",eq=saturation=0.8:contrast=1.15:brightness=-0.02,colorbalance=rs=0.03:gs=-0.01:bs=-0.02";
    case "vibrant":
      return ",eq=saturation=1.4:contrast=1.08";
    case "desaturated":
      return ",eq=saturation=0.6:contrast=1.05";
    default:
      return "";
  }
}

function buildSpeedFilter(speed: number): { videoFilter: string; audioFilter: string } {
  if (speed === 1.0) return { videoFilter: "", audioFilter: "" };
  const pts = (1.0 / speed).toFixed(4);
  const videoFilter = `,setpts=${pts}*PTS`;
  let audioFilter = "";
  if (speed >= 0.5 && speed <= 2.0) {
    audioFilter = `,atempo=${speed.toFixed(2)}`;
  } else if (speed < 0.5) {
    audioFilter = `,atempo=0.5,atempo=${(speed / 0.5).toFixed(2)}`;
  }
  return { videoFilter, audioFilter };
}

export async function produceVideo(
  shots: ShotForMerge[],
  projectTitle: string,
  musicOptions?: { musicFilePath: string; musicVolume: number; muteOriginalAudio: boolean }
): Promise<string> {
  const tmpDir = path.join(uploadDir, ".produce_" + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    const sorted = [...shots].sort((a, b) => a.suggestedOrder - b.suggestedOrder);

    const processedFiles: string[] = [];

    for (let i = 0; i < sorted.length; i++) {
      const shot = sorted[i];
      const outputFile = path.join(tmpDir, `segment_${i}.mp4`);

      if (!fs.existsSync(shot.filePath)) {
        console.error(`[Producer] File not found: ${shot.filePath}`);
        continue;
      }

      const { width: srcWidth, height: srcHeight, rotation } = getVideoInfo(shot.filePath);
      console.log(`[Producer] Shot ${i}: ${srcWidth}x${srcHeight}, rotation=${rotation}, speed=${shot.speedFactor}x, color=${shot.colorGrade}, trim=${shot.trimStart}s-${shot.trimEnd}s, subClips=${shot.subClips?.length ?? 0}`);

      const isRotated90or270 = rotation === 90 || rotation === 270;
      const effectiveWidth = isRotated90or270 ? srcHeight : srcWidth;
      const effectiveHeight = isRotated90or270 ? srcWidth : srcHeight;
      const isLandscape = effectiveWidth > effectiveHeight;

      // Base filter: layout + color grade (no speed, no caption — added separately per path)
      let baseVideoFilter = "";
      if (isLandscape && !isRotated90or270) {
        baseVideoFilter = `transpose=1,scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`;
      } else {
        baseVideoFilter = `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`;
      }
      baseVideoFilter += buildColorGradeFilter(shot.colorGrade);

      const baseEncode = `-r 30 -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -g 30 -bf 2 -c:a aac -b:a 128k -ar 44100 -ac 2 -shortest`;

      const hasSubClips = Array.isArray(shot.subClips) && shot.subClips.length > 0;

      if (hasSubClips) {
        // Sub-clip path: extract each sub-clip with its own speed, concatenate, then caption
        const sortedSC = [...shot.subClips!].sort((a, b) => a.start - b.start);
        const subFiles: string[] = [];

        const clipVol = Math.min(1.0, Math.max(0.0, shot.clipVolume ?? 1.0));
        const volumeFilter = clipVol !== 1.0 ? `,volume=${clipVol.toFixed(3)}` : "";

        for (let j = 0; j < sortedSC.length; j++) {
          const sc = sortedSC[j];
          const scStart = Math.max(0, sc.start);
          const scEnd = Math.max(scStart + 0.1, sc.end);
          const scDur = scEnd - scStart;
          const scSpeed = Math.min(2.0, Math.max(0.25, sc.speedFactor || 1.0));
          const scSpeedFilters = buildSpeedFilter(scSpeed);
          const scVF = baseVideoFilter + scSpeedFilters.videoFilter;
          const scAudioChain = (scSpeedFilters.audioFilter || "") + volumeFilter;
          const scAudio = scAudioChain
            ? `-af "${scAudioChain.slice(1)}"`
            : "";
          const scFile = path.join(tmpDir, `sc_${i}_${j}.mp4`);

          try {
            execSync(
              `ffmpeg -y -ss ${scStart.toFixed(3)} -t ${scDur.toFixed(3)} -i "${shot.filePath}" -vf "${scVF}" ${scAudio} ${baseEncode} "${scFile}"`,
              { timeout: 120000, stdio: "pipe" }
            );
            subFiles.push(scFile);
            console.log(`[Producer] Sub-clip ${j} of shot ${i}: ${scStart.toFixed(2)}s-${scEnd.toFixed(2)}s @${scSpeed}x`);
          } catch (scErr) {
            console.error(`[Producer] Sub-clip ${j} of shot ${i} failed:`, scErr);
          }
        }

        if (subFiles.length > 0) {
          // Concatenate sub-clips into a combined file
          const combinedFile = path.join(tmpDir, `sc_combined_${i}.mp4`);
          if (subFiles.length === 1) {
            fs.copyFileSync(subFiles[0], combinedFile);
          } else {
            const scListFile = path.join(tmpDir, `sc_list_${i}.txt`);
            fs.writeFileSync(scListFile, subFiles.map(f => `file '${f}'`).join("\n"));
            execSync(
              `ffmpeg -y -f concat -safe 0 -i "${scListFile}" -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -r 30 -c:a aac -b:a 128k -ar 44100 -ac 2 -movflags +faststart "${combinedFile}"`,
              { timeout: 180000, stdio: "pipe" }
            );
          }

          // Apply caption overlay to combined file (video-only re-encode, copy audio)
          if (shot.caption && shot.caption.trim() && shot.captionStyle !== "none") {
            let combinedDuration = 0;
            try {
              const probe = execSync(
                `ffprobe -v error -show_entries format=duration -of csv=p=0 "${combinedFile}"`,
                { timeout: 10000 }
              ).toString().trim();
              const pd = parseFloat(probe);
              if (!isNaN(pd) && pd > 0) combinedDuration = pd;
            } catch {}

            const captionFs = getCaptionFontSize(shot.captionSize);
            const captionFilter = buildCaptionFilter(shot.caption.trim(), shot.captionStyle || "static", captionFs, combinedDuration);
            if (captionFilter) {
              execSync(
                `ffmpeg -y -i "${combinedFile}" -vf "${captionFilter.slice(1)}" -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -r 30 -c:a copy "${outputFile}"`,
                { timeout: 120000, stdio: "pipe" }
              );
            } else {
              fs.copyFileSync(combinedFile, outputFile);
            }
          } else {
            fs.copyFileSync(combinedFile, outputFile);
          }

          processedFiles.push(outputFile);
          console.log(`[Producer] Processed segment ${i + 1}/${sorted.length} via ${sortedSC.length} sub-clip(s)`);
          continue;
        }

        console.warn(`[Producer] All sub-clips failed for shot ${i}, falling back to full-clip processing`);
      }

      // Normal path (no sub-clips or sub-clips all failed): apply speed + caption on top of baseVideoFilter
      let videoFilterChain = baseVideoFilter;

      const speedFilters = buildSpeedFilter(shot.speedFactor);
      videoFilterChain += speedFilters.videoFilter;

      let inputArgs = "";
      let probedDuration = shot.duration;
      if (!probedDuration || probedDuration <= 0) {
        try {
          const probe = execSync(
            `ffprobe -v error -show_entries format=duration -of csv=p=0 "${shot.filePath}"`,
            { timeout: 10000 }
          ).toString().trim();
          const parsed = parseFloat(probe);
          if (!isNaN(parsed) && parsed > 0) probedDuration = parsed;
          else probedDuration = 0;
        } catch { probedDuration = 0; }
      }
      const safeTrimStart = Math.max(0, Math.min(shot.trimStart || 0, probedDuration > 0 ? probedDuration - 0.5 : 0));
      const safeTrimEnd = Math.max(0, shot.trimEnd || 0);
      if (safeTrimStart > 0) {
        inputArgs += ` -ss ${safeTrimStart.toFixed(2)}`;
      }
      const effectiveDuration = probedDuration > 0 ? probedDuration - safeTrimStart - safeTrimEnd : 0;
      if (safeTrimEnd > 0 && effectiveDuration > 0.5) {
        inputArgs += ` -t ${effectiveDuration.toFixed(2)}`;
      }

      if (shot.caption && shot.caption.trim() && shot.captionStyle !== "none") {
        const captionFs = getCaptionFontSize(shot.captionSize);
        const captionStyle = shot.captionStyle || "static";
        const segDur = effectiveDuration > 0 ? effectiveDuration : probedDuration;
        const captionFilter = buildCaptionFilter(shot.caption.trim(), captionStyle, captionFs, segDur);
        if (captionFilter) videoFilterChain += captionFilter;
      }

      const clipVolNormal = Math.min(1.0, Math.max(0.0, shot.clipVolume ?? 1.0));
      const volFilterNormal = clipVolNormal !== 1.0 ? `,volume=${clipVolNormal.toFixed(3)}` : "";
      const audioChainNormal = (speedFilters.audioFilter || "") + volFilterNormal;
      let audioFilter = "";
      if (audioChainNormal) {
        audioFilter = `-af "${audioChainNormal.slice(1)}"`;
      }

      try {
        execSync(
          `ffmpeg -y${inputArgs} -i "${shot.filePath}" -vf "${videoFilterChain}" ${audioFilter} ${baseEncode} "${outputFile}"`,
          { timeout: 180000, stdio: "pipe" }
        );
        processedFiles.push(outputFile);
        console.log(`[Producer] Processed segment ${i + 1}/${sorted.length} (${targetW}x${targetH}, ${shot.speedFactor}x, ${shot.colorGrade})`);
      } catch (err) {
        console.error(`[Producer] Error processing segment ${i}:`, err);
        try {
          execSync(
            `ffmpeg -y${inputArgs} -i "${shot.filePath}" -vf "scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1" ${baseEncode} "${outputFile}"`,
            { timeout: 180000, stdio: "pipe" }
          );
          processedFiles.push(outputFile);
          console.log(`[Producer] Processed segment ${i + 1}/${sorted.length} (fallback without effects)`);
        } catch (err2) {
          console.error(`[Producer] Fallback also failed for segment ${i}:`, err2);
        }
      }
    }

    if (processedFiles.length === 0) {
      throw new Error("No segments could be processed");
    }

    const outputFileName = `final_${Date.now()}.mp4`;
    const outputPath = path.join(uploadDir, outputFileName);

    if (processedFiles.length === 1) {
      fs.copyFileSync(processedFiles[0], outputPath);
    } else {
      const hasTransitions = sorted.some(s => s.suggestedTransition === "dissolve" || s.suggestedTransition === "fade");

      if (hasTransitions && processedFiles.length >= 2) {
        let currentFile = processedFiles[0];

        for (let i = 1; i < processedFiles.length; i++) {
          const transType = sorted[i].suggestedTransition;
          const outFile = path.join(tmpDir, `xfade_${i}.mp4`);

          if (transType === "dissolve" || transType === "fade") {
            const xfadeType = transType === "dissolve" ? "dissolve" : "fade";
            const duration = 0.5;

            let prevDuration = 5;
            try {
              const probe = execSync(
                `ffprobe -v error -show_entries format=duration -of csv=p=0 "${currentFile}"`,
                { timeout: 10000 }
              ).toString().trim();
              const parsed = parseFloat(probe);
              if (!isNaN(parsed) && parsed > 0) prevDuration = parsed;
            } catch {}

            const offset = Math.max(0, prevDuration - duration);

            try {
              let hasAudio0 = false, hasAudio1 = false;
              try {
                const a0 = execSync(`ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "${currentFile}"`, { timeout: 10000 }).toString().trim();
                hasAudio0 = a0.includes("audio");
              } catch {}
              try {
                const a1 = execSync(`ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "${processedFiles[i]}"`, { timeout: 10000 }).toString().trim();
                hasAudio1 = a1.includes("audio");
              } catch {}

              let filterComplex: string;
              let mapArgs: string;
              if (hasAudio0 && hasAudio1) {
                filterComplex = `[0:v][1:v]xfade=transition=${xfadeType}:duration=${duration}:offset=${offset.toFixed(2)},format=yuv420p[v];[0:a][1:a]acrossfade=d=${duration}[a]`;
                mapArgs = `-map "[v]" -map "[a]"`;
              } else {
                filterComplex = `[0:v][1:v]xfade=transition=${xfadeType}:duration=${duration}:offset=${offset.toFixed(2)},format=yuv420p[v]`;
                mapArgs = `-map "[v]"`;
              }

              execSync(
                `ffmpeg -y -i "${currentFile}" -i "${processedFiles[i]}" -filter_complex "${filterComplex}" ${mapArgs} -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -r 30 -c:a aac -b:a 128k -ar 44100 -ac 2 -movflags +faststart "${outFile}"`,
                { timeout: 300000, stdio: "pipe" }
              );
              currentFile = outFile;
              console.log(`[Producer] Applied ${xfadeType} transition between segments ${i} and ${i + 1}`);
              continue;
            } catch (xfadeErr) {
              console.error(`[Producer] xfade failed for segment ${i}, falling back to concat:`, xfadeErr);
            }
          }

          const concatTmpFile = path.join(tmpDir, `concat_tmp_${i}.txt`);
          fs.writeFileSync(concatTmpFile, `file '${currentFile}'\nfile '${processedFiles[i]}'`);
          try {
            execSync(
              `ffmpeg -y -f concat -safe 0 -i "${concatTmpFile}" -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -r 30 -c:a aac -b:a 128k -ar 44100 -ac 2 -movflags +faststart "${outFile}"`,
              { timeout: 300000, stdio: "pipe" }
            );
            currentFile = outFile;
          } catch (concatErr) {
            console.error(`[Producer] Concat failed at segment ${i}:`, concatErr);
          }
        }

        fs.copyFileSync(currentFile, outputPath);
      } else {
        const concatFile = path.join(tmpDir, "concat.txt");
        const concatContent = processedFiles.map(f => `file '${f}'`).join("\n");
        fs.writeFileSync(concatFile, concatContent);

        execSync(
          `ffmpeg -y -f concat -safe 0 -i "${concatFile}" -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -r 30 -c:a aac -b:a 128k -ar 44100 -ac 2 -movflags +faststart "${outputPath}"`,
          { timeout: 300000, stdio: "pipe" }
        );
      }
    }

    console.log(`[Producer] Final video created: ${outputFileName}`);

    if (musicOptions && fs.existsSync(musicOptions.musicFilePath)) {
      const { musicFilePath, musicVolume, muteOriginalAudio } = musicOptions;
      const clampedMusicVol = Math.max(0, Math.min(1, musicVolume));
      const mixedFileName = `final_music_${Date.now()}.mp4`;
      const mixedPath = path.join(uploadDir, mixedFileName);

      let probedDuration = 0;
      try {
        const probe = execSync(
          `ffprobe -v error -show_entries format=duration -of csv=p=0 "${outputPath}"`,
          { timeout: 10000 }
        ).toString().trim();
        const parsed = parseFloat(probe);
        if (!isNaN(parsed) && parsed > 0) probedDuration = parsed;
      } catch {}

      // Detect whether the compiled video has an audio stream
      let hasOriginalAudio = false;
      try {
        const audioStreamCheck = execSync(
          `ffprobe -v error -select_streams a:0 -show_entries stream=codec_type -of csv=p=0 "${outputPath}"`,
          { timeout: 10000 }
        ).toString().trim();
        hasOriginalAudio = audioStreamCheck.length > 0;
      } catch {}

      try {
        const musicArgs = probedDuration > 0 ? `-stream_loop -1 -t ${probedDuration.toFixed(2)}` : `-stream_loop -1`;
        if (muteOriginalAudio || !hasOriginalAudio) {
          // Music-only path: replace or add audio with the music track
          execSync(
            `ffmpeg -y -i "${outputPath}" ${musicArgs} -i "${musicFilePath}" -filter_complex "[1:a]volume=${clampedMusicVol.toFixed(3)}[music];[music]apad[aout]" -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -ar 44100 -ac 2 -shortest -movflags +faststart "${mixedPath}"`,
            { timeout: 300000, stdio: "pipe" }
          );
        } else {
          // Blend path: mix original audio with music track
          const origVol = (1 - clampedMusicVol * 0.5).toFixed(3);
          execSync(
            `ffmpeg -y -i "${outputPath}" ${musicArgs} -i "${musicFilePath}" -filter_complex "[0:a]volume=${origVol}[orig];[1:a]volume=${clampedMusicVol.toFixed(3)}[music];[orig][music]amix=inputs=2:duration=first:dropout_transition=2[aout]" -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -ar 44100 -ac 2 -movflags +faststart "${mixedPath}"`,
            { timeout: 300000, stdio: "pipe" }
          );
        }

        fs.unlinkSync(outputPath);
        console.log(`[Producer] Music mixed into final video: ${mixedFileName}`);
        return mixedFileName;
      } catch (err) {
        console.error("[Producer] Music mixing failed, returning video without music:", err);
      }
    }

    return outputFileName;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}
