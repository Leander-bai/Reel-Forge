const API_BASE = "https://a5e8423e-f6d3-4802-a9d9-831ed7494dd4-00-3d2pszeay5bbp.janeway.replit.dev";

export function setApiBase(url: string) {
  (globalThis as any).__API_BASE = url;
}

function getBase(): string {
  return (globalThis as any).__API_BASE || API_BASE;
}

export async function apiFetch(path: string, options?: RequestInit) {
  const res = await fetch(`${getBase()}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown error");
    throw new Error(`API error ${res.status}: ${text}`);
  }
  return res;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await apiFetch(path);
  return res.json();
}

export async function apiPost<T>(path: string, body?: any): Promise<T> {
  const res = await apiFetch(path, {
    method: "POST",
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

export async function apiDelete(path: string): Promise<void> {
  await apiFetch(path, { method: "DELETE" });
}

export async function uploadVideo(
  projectId: number,
  fileUri: string,
  duration: number
): Promise<any> {
  const base = getBase();
  const formData = new FormData();
  formData.append("video", {
    uri: fileUri,
    name: `shot-${Date.now()}.mp4`,
    type: "video/mp4",
  } as any);
  formData.append("duration", duration.toString());

  const res = await fetch(`${base}/api/projects/${projectId}/shots`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) throw new Error("Upload failed");
  return res.json();
}

export function getUploadUrl(fileName: string): string {
  return `${getBase()}/api/uploads/${fileName}`;
}

export async function uploadStyleVideo(
  title: string,
  fileUri: string
): Promise<any> {
  const base = getBase();
  const formData = new FormData();
  formData.append("video", {
    uri: fileUri,
    name: `style-${Date.now()}.mp4`,
    type: "video/mp4",
  } as any);
  formData.append("title", title);

  const res = await fetch(`${base}/api/style-templates`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) throw new Error("Upload failed");
  return res.json();
}
