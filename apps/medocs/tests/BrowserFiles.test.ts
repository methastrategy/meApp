import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setupMockDom } from '../../../packages/studio-shell/tests/mock-dom.js';
import {
  attachServiceWorkerAutoReload,
  isDocumentFile,
  supportsFilePicker,
  pickDocument,
  pickSaveDestination,
  writeBrowserFile,
  type WritableFileHandle,
} from '../src/engines/BrowserFiles.js';
import { WriterApp } from '../src/components/WriterApp.js';

function createMemoryStorage(): Storage {
  const store: Record<string, string> = {};
  return {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => { store[key] = String(value); },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    key: (index: number) => Object.keys(store)[index] ?? null,
    get length() { return Object.keys(store).length; },
  };
}

function createFakeWritableHandle(options: {
  name?: string;
  permission?: PermissionState;
  failWrite?: boolean;
  fileContent?: string | Uint8Array<ArrayBuffer>;
  fileType?: string;
} = {}) {
  const writtenChunks: Array<Blob | Uint8Array | string> = [];
  let closed = false;
  let aborted = false;

  const handle: WritableFileHandle = {
    kind: 'file',
    name: options.name ?? 'report.docx',
    isSameEntry: async () => false,
    getFile: async () => new File(
      [options.fileContent ?? '# Draft'],
      options.name ?? 'report.docx',
      { type: options.fileType ?? 'text/markdown' },
    ),
    requestPermission: vi.fn(async () => options.permission ?? 'granted'),
    createWritable: vi.fn(async () => ({
      write: async (data: any) => {
        if (options.failWrite) throw new Error('Disk write failure');
        writtenChunks.push(data);
      },
      close: async () => { closed = true; },
      abort: async () => { aborted = true; },
    })) as any,
  };

  return { handle, writtenChunks, isClosed: () => closed, isAborted: () => aborted };
}

describe('meDocs Studio — BrowserFiles & File System Access Workflows', () => {
  let originalDoc: any;
  let originalWin: any;
  let originalUrl: any;
  let container: any;
  let currentApp: WriterApp | null = null;

  beforeEach(() => {
    originalDoc = (globalThis as any).document;
    originalWin = (globalThis as any).window;
    originalUrl = (globalThis as any).URL;
    setupMockDom();
    const mockElement = (globalThis as any).document.createElement('button');
    Object.getPrototypeOf(mockElement).focus = () => {};
    Object.getPrototypeOf(mockElement).remove = function () {
      this.parentNode?.removeChild?.(this);
    };
    (globalThis as any).window.localStorage = createMemoryStorage();
    (globalThis as any).window.top = (globalThis as any).window;
    container = (globalThis as any).document.createElement('div');
    container.id = 'app';
    (globalThis as any).document.body.appendChild(container);
    currentApp = null;
  });

  afterEach(() => {
    if (currentApp) {
      currentApp.destroy();
      currentApp = null;
    }
    (globalThis as any).document = originalDoc;
    (globalThis as any).window = originalWin;
    (globalThis as any).URL = originalUrl;
  });

  it('validates supported document extensions accurately', () => {
    expect(isDocumentFile('memo.docx')).toBe(true);
    expect(isDocumentFile('NOTES.DOCX')).toBe(true);
    expect(isDocumentFile('draft.md')).toBe(true);
    expect(isDocumentFile('article.markdown')).toBe(true);
    expect(isDocumentFile('plain.txt')).toBe(true);
    expect(isDocumentFile('report.pdf')).toBe(false);
    expect(isDocumentFile('photo.png')).toBe(false);
    expect(isDocumentFile('')).toBe(false);
  });

  it('detects File System Access availability only in top-level non-Tauri browser windows', () => {
    const win = (globalThis as any).window;
    expect(supportsFilePicker('open')).toBe(false);
    expect(supportsFilePicker('save')).toBe(false);

    win.showOpenFilePicker = vi.fn();
    win.showSaveFilePicker = vi.fn();
    expect(supportsFilePicker('open')).toBe(true);
    expect(supportsFilePicker('save')).toBe(true);

    win.top = {};
    expect(supportsFilePicker('open')).toBe(false);
    expect(supportsFilePicker('save')).toBe(false);

    win.top = win;
    win.__TAURI_INTERNALS__ = {};
    expect(supportsFilePicker('open')).toBe(false);
    expect(supportsFilePicker('save')).toBe(false);
  });

  it('sanitizes suggested filenames and enforces target extensions in pickSaveDestination', async () => {
    const picker = vi.fn(async () => createFakeWritableHandle().handle);
    (globalThis as any).window.showSaveFilePicker = picker;

    await pickSaveDestination('รายงาน:2569/Q4?.md', 'docx');
    expect(picker).toHaveBeenLastCalledWith(expect.objectContaining({
      suggestedName: 'รายงาน_2569_Q4_.docx',
      excludeAcceptAllOption: true,
    }));

    await pickSaveDestination('clean.docx', 'docx');
    expect(picker).toHaveBeenLastCalledWith(expect.objectContaining({
      suggestedName: 'clean.docx',
    }));

    await pickSaveDestination('notes.markdown', 'markdown');
    expect(picker).toHaveBeenLastCalledWith(expect.objectContaining({
      suggestedName: 'notes.markdown',
    }));
  });

  it('writes blobs through WritableFileHandle and aborts or rejects on denial/failure', async () => {
    const denied = createFakeWritableHandle({ permission: 'denied' });
    const getData = vi.fn(async () => new Blob(['hello']));
    await expect(writeBrowserFile(denied.handle, getData)).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(getData).not.toHaveBeenCalled();

    const failing = createFakeWritableHandle({ failWrite: true });
    await expect(writeBrowserFile(failing.handle, async () => new Blob(['data']))).rejects.toThrow('Disk write failure');
    expect(failing.isAborted()).toBe(true);
    expect(failing.isClosed()).toBe(false);

    const ok = createFakeWritableHandle();
    await writeBrowserFile(ok.handle, async () => new Blob(['ok-bytes']));
    expect(ok.writtenChunks).toHaveLength(1);
    expect(ok.isClosed()).toBe(true);
  });

  it('picks a file via showOpenFilePicker, imports it, and overwrites in place on Ctrl+S without reopening Save picker', async () => {
    const opened = createFakeWritableHandle({
      name: 'thai-memo.md',
      fileContent: '# บันทึกข้อความ\n\nทดสอบเนื้อหา',
      fileType: 'text/markdown',
    });
    const saveAsHandle = createFakeWritableHandle({ name: 'thai-memo-copy.md' });

    const openPicker = vi.fn(async () => [opened.handle]);
    const savePicker = vi.fn(async () => saveAsHandle.handle);
    (globalThis as any).window.showOpenFilePicker = openPicker;
    (globalThis as any).window.showSaveFilePicker = savePicker;

    const picked = await pickDocument();
    expect(picked).toBe(opened.handle);

    const app = new WriterApp(container);
    currentApp = app;

    await app.triggerFilePicker();
    const safeImportModal = container.querySelector('#safe-import-modal');
    expect(safeImportModal.hidden).toBe(false);
    expect(container.querySelector('#import-file-name').textContent).toBe('thai-memo.md');

    container.querySelector('#btn-import-confirm').click();
    await new Promise(resolve => setTimeout(resolve, 20));

    const importedDoc = app.getActiveDocument();
    expect(importedDoc.name).toBe('thai-memo.md');
    expect(app.getVaultManager().getBrowserFile(importedDoc.id)).toBe(opened.handle);

    // FileSystemFileHandle stays strictly in RAM, never serialized to localStorage
    const storedDocs = (globalThis as any).window.localStorage.getItem('medocs_vault_documents') || '';
    expect(storedDocs).not.toContain('createWritable');
    expect(storedDocs).not.toContain('requestPermission');

    // Edit content and trigger Ctrl+S
    const paper = container.querySelector('#medoc-paper-page');
    paper.innerHTML = '<p>แก้ไขเอกสารในเครื่องแล้ว</p>';
    await app.saveCurrentDocument(false);

    expect(savePicker).not.toHaveBeenCalled();
    expect(opened.writtenChunks).toHaveLength(1);
    expect(opened.isClosed()).toBe(true);
    expect(container.querySelector('#status-save-state').textContent).toBe('บันทึกแล้ว');

    // Ctrl+Shift+S (saveAs = true) opens Save picker and updates handle
    await app.saveCurrentDocument(true);
    expect(savePicker).toHaveBeenCalledTimes(1);
    expect(saveAsHandle.writtenChunks).toHaveLength(1);
    expect(app.getVaultManager().getBrowserFile(importedDoc.id)).toBe(saveAsHandle.handle);
  });

  it('falls back to browser blob download with status & toast when File System Access is unavailable', async () => {
    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    (globalThis as any).URL = {
      createObjectURL: vi.fn(() => {
        const url = `blob:medocs-${createdUrls.length + 1}`;
        createdUrls.push(url);
        return url;
      }),
      revokeObjectURL: vi.fn((url: string) => revokedUrls.push(url)),
    };

    const app = new WriterApp(container);
    currentApp = app;
    app.createNewDocument();
    const paper = container.querySelector('#medoc-paper-page');
    paper.innerHTML = '<p>ดาวน์โหลดสำเนา DOCX</p>';

    await app.saveCurrentDocument(false);

    expect(createdUrls).toHaveLength(1);
    expect(container.querySelector('#status-save-state').textContent).toBe('ส่งไฟล์ให้เบราว์เซอร์ดาวน์โหลดแล้ว');
    expect(container.querySelector('#medoc-toast-stack').textContent).toContain('ส่งไฟล์ให้เบราว์เซอร์ดาวน์โหลดแล้ว');
  });

  it('handles permission denied during browser save without losing dirty state', async () => {
    const denied = createFakeWritableHandle({ permission: 'denied', name: 'locked.md' });
    (globalThis as any).window.showSaveFilePicker = vi.fn(async () => denied.handle);

    const app = new WriterApp(container);
    currentApp = app;
    const doc = app.getActiveDocument();
    app.getVaultManager().updateDocumentContent(doc.id, '# Edited');
    app.getVaultManager().setBrowserFile(doc.id, denied.handle);

    await app.saveCurrentDocument(false);

    expect(doc.isDirty).toBe(true);
    expect(container.querySelector('#status-save-state').textContent).toBe('บันทึกไม่สำเร็จ');
    expect(container.querySelector('#medoc-toast-stack').textContent).toContain('บันทึกไฟล์ไม่สำเร็จ');
  });

  it('supports drag-and-drop for documents, images, multi-file guard, and plain-text image guard', async () => {
    const app = new WriterApp(container);
    currentApp = app;
    app.closeStartHub();
    const paper = container.querySelector('#medoc-paper-page');

    // 1. Multiple files rejected cleanly
    paper.dispatchEvent({
      type: 'drop',
      preventDefault: vi.fn(),
      dataTransfer: {
        types: ['Files'],
        files: [new File(['a'], 'a.md'), new File(['b'], 'b.md')],
      },
    });
    expect(container.querySelector('#medoc-toast-stack').textContent).toContain('วางไฟล์ทีละหนึ่งไฟล์');

    // 2. Unsupported file extension rejected cleanly
    paper.dispatchEvent({
      type: 'drop',
      preventDefault: vi.fn(),
      dataTransfer: {
        types: ['Files'],
        files: [new File(['zip'], 'archive.zip', { type: 'application/zip' })],
      },
    });
    expect(container.querySelector('#medoc-toast-stack').textContent).toContain('ใช้ไฟล์ DOCX, Markdown, TXT หรือรูป PNG, JPEG, WebP');

    // 3. Dropping a Markdown file opens Safe Import modal
    paper.dispatchEvent({
      type: 'drop',
      preventDefault: vi.fn(),
      dataTransfer: {
        types: ['Files'],
        files: [new File(['# Dropped Note'], 'dropped.md', { type: 'text/markdown' })],
      },
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(container.querySelector('#safe-import-modal').hidden).toBe(false);
    expect(container.querySelector('#import-file-name').textContent).toBe('dropped.md');
    app.closeSafeImport();

    // 4. Dropping an image when active doc is .txt is blocked with toast
    const txtDoc = await app.getVaultManager().importFile(new File(['plain'], 'notes.txt', { type: 'text/plain' }));
    (app as any).switchDocument(txtDoc);
    paper.dispatchEvent({
      type: 'drop',
      preventDefault: vi.fn(),
      dataTransfer: {
        types: ['Files'],
        files: [new File(['png'], 'pic.png', { type: 'image/png' })],
      },
    });
    expect(container.querySelector('#medoc-toast-stack').textContent).toContain('ไฟล์ TXT เก็บได้เฉพาะข้อความ');

    // 5. Dropping a PNG image onto a .docx doc embeds sanitized data URL
    const origFileReader = (globalThis as any).FileReader;
    const tinyPngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    (globalThis as any).FileReader = class {
      public result: string | null = null;
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public readAsDataURL() {
        this.result = tinyPngDataUrl;
        setTimeout(() => this.onload?.(), 0);
      }
    };
    try {
      app.createNewDocument();
      paper.dispatchEvent({
        type: 'drop',
        clientX: 100,
        clientY: 100,
        preventDefault: vi.fn(),
        dataTransfer: {
          types: ['Files'],
          files: [new File(['png'], 'diagram.png', { type: 'image/png' })],
        },
      });
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(paper.innerHTML).toContain(tinyPngDataUrl);
    } finally {
      (globalThis as any).FileReader = origFileReader;
    }
  });

  it('reloads once on Service Worker controllerchange only for returning clean web sessions', () => {
    const origNav = (globalThis as any).navigator;
    const listeners = new Map<string, Set<() => void>>();
    const mockSw: any = {
      controller: null,
      addEventListener: vi.fn((type: string, fn: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      }),
      removeEventListener: vi.fn((type: string, fn: () => void) => {
        listeners.get(type)?.delete(fn);
      }),
    };
    const dispatchControllerChange = () => {
      for (const fn of listeners.get('controllerchange') ?? []) fn();
    };

    try {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { serviceWorker: mockSw },
      });

      // 1. Initial install (no prior controller): must NOT reload
      const reloadInitial = vi.fn();
      const detachInitial = attachServiceWorkerAutoReload({ shouldReload: () => true, onReload: reloadInitial });
      dispatchControllerChange();
      expect(reloadInitial).not.toHaveBeenCalled();
      detachInitial();

      // 2. Returning session with prior controller + guard false: must NOT reload
      mockSw.controller = { scriptURL: '/sw.js' };
      let allowReload = false;
      const reloadReturning = vi.fn();
      const detachReturning = attachServiceWorkerAutoReload({
        shouldReload: () => allowReload,
        onReload: reloadReturning,
      });
      dispatchControllerChange();
      expect(reloadReturning).not.toHaveBeenCalled();

      // 3. Returning session with guard true: reloads once even if controllerchange fires twice
      allowReload = true;
      dispatchControllerChange();
      dispatchControllerChange();
      expect(reloadReturning).toHaveBeenCalledTimes(1);
      detachReturning();

      // 4. Desktop (Tauri): never attaches controllerchange listener
      (globalThis as any).window.__TAURI_INTERNALS__ = {};
      const callsBeforeDesktop = mockSw.addEventListener.mock.calls.length;
      const detachDesktop = attachServiceWorkerAutoReload({ shouldReload: () => true, onReload: vi.fn() });
      expect(mockSw.addEventListener.mock.calls.length).toBe(callsBeforeDesktop);
      detachDesktop();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: origNav,
      });
    }
  });
});
