export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

type PickerType = { description: string; accept: Record<string, string[]> };

const WORD: PickerType = { description: 'Word document', accept: { [DOCX_MIME]: ['.docx'] } };
const MARKDOWN: PickerType = { description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'] } };
const TEXT: PickerType = { description: 'Plain text', accept: { 'text/plain': ['.txt'] } };

export interface WritableFileHandle extends FileSystemFileHandle {
  requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
}

interface FilePickerWindow extends Window {
  showOpenFilePicker?(options: { types: PickerType[]; excludeAcceptAllOption: boolean }): Promise<WritableFileHandle[]>;
  showSaveFilePicker?(options: { suggestedName: string; types: PickerType[]; excludeAcceptAllOption: boolean }): Promise<WritableFileHandle>;
  launchQueue?: { setConsumer(consumer: (params: { files: FileSystemHandle[] }) => void): void };
  __TAURI_INTERNALS__?: unknown;
}

export function browserFileWindow(): FilePickerWindow {
  return window as FilePickerWindow;
}

export function isDesktop(): boolean {
  return Boolean(browserFileWindow().__TAURI_INTERNALS__);
}

export function isDocumentFile(name: string): boolean {
  return /\.(docx|md|markdown|txt)$/i.test(name);
}

export function supportsFilePicker(kind: 'open' | 'save'): boolean {
  const browser = browserFileWindow();
  const picker = kind === 'open' ? browser.showOpenFilePicker : browser.showSaveFilePicker;
  return !isDesktop() && (!browser.top || browser.top === browser) && typeof picker === 'function';
}

export async function pickDocument(): Promise<WritableFileHandle | undefined> {
  const handles = await browserFileWindow().showOpenFilePicker?.({
    types: [WORD, MARKDOWN, TEXT],
    excludeAcceptAllOption: true,
  });
  return handles?.[0];
}

export function pickSaveDestination(name: string, format: 'docx' | 'text' | 'markdown'): Promise<WritableFileHandle> | undefined {
  const type = format === 'docx' ? WORD : format === 'text' ? TEXT : MARKDOWN;
  const extensions = Object.values(type.accept)[0];
  const suggestedName = extensions.some(ext => name.toLowerCase().endsWith(ext))
    ? name
    : name.replace(/\.[^.]+$/, '') + extensions[0];
  return browserFileWindow().showSaveFilePicker?.({
    suggestedName: suggestedName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_'),
    types: [type],
    excludeAcceptAllOption: true,
  });
}

export async function writeBrowserFile(handle: WritableFileHandle, getData: () => Promise<Blob>): Promise<void> {
  if (handle.requestPermission && await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') {
    throw new DOMException('Write permission was denied', 'NotAllowedError');
  }
  const data = await getData();
  const stream = await handle.createWritable();
  try {
    await stream.write(data);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

export function downloadFile(name: string, data: Blob): void {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export interface ServiceWorkerReloadGuard {
  shouldReload: () => boolean;
  onReload?: () => void;
}

export function attachServiceWorkerAutoReload(guard: ServiceWorkerReloadGuard): () => void {
  if (isDesktop() || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }
  const sw = navigator.serviceWorker;
  const hadController = Boolean(sw.controller);
  let reloading = false;
  const onControllerChange = () => {
    if (!hadController || reloading || !guard.shouldReload()) return;
    reloading = true;
    if (guard.onReload) guard.onReload();
    else window.location.reload();
  };
  sw.addEventListener?.('controllerchange', onControllerChange);
  return () => sw.removeEventListener?.('controllerchange', onControllerChange);
}
