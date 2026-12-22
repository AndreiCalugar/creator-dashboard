// Files of one piece (voiceover, footage, cuts), kept in data/projects/<idea id>/.
import { useCallback, useEffect, useState } from 'react';

export type FileKind = 'voiceover' | 'footage' | 'exports';

export interface ProjectFile {
  kind: FileKind;
  name: string;
  size: number;
  modified: string;
}

const listeners = new Set<(id: string) => void>();

if (import.meta.hot) {
  import.meta.hot.on('files:changed', (payload: { id: string }) => {
    listeners.forEach((listener) => listener(payload.id));
  });
}

export const fileUrl = (id: string, kind: FileKind, name: string) =>
  `/api/files/${encodeURIComponent(id)}/${kind}/${encodeURIComponent(name)}`;

export function fmtSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

export function useFiles(id: string) {
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [folder, setFolder] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/files/${encodeURIComponent(id)}`);
      if (!response.ok) return;
      const data = (await response.json()) as { folder: string; files: ProjectFile[] };
      setFiles(data.files);
      setFolder(data.folder);
    } catch {
      // The list stays as it was; the next change event loads it again.
    }
  }, [id]);

  useEffect(() => {
    setFiles([]);
    void load();
    const listener = (changed: string) => {
      if (changed === id) void load();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [id, load]);

  /** Streams one file to disk. XMLHttpRequest, because fetch cannot report upload progress. */
  const upload = useCallback(
    (kind: FileKind, file: File, onProgress: (share: number) => void) =>
      new Promise<void>((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('PUT', fileUrl(id, kind, file.name));
        request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
        request.onload = () => (request.status === 200 ? resolve() : reject(new Error(`HTTP ${request.status}`)));
        request.onerror = () => reject(new Error('The upload was interrupted'));
        request.send(file);
      }).then(load),
    [id, load],
  );

  const remove = useCallback(
    async (kind: FileKind, name: string) => {
      await fetch(fileUrl(id, kind, name), { method: 'DELETE' });
      await load();
    },
    [id, load],
  );

  return { files, folder, upload, remove };
}
