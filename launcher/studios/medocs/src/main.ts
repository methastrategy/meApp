/**
 * @file main.ts
 * meDocs Studio — Application Entrypoint
 */

import 'katex/dist/katex.min.css';
import '@mecraft/ui-tokens/tokens.css';
import './styles/medocs-design-system.css';

import { WriterApp } from './components/WriterApp.js';
import { browserFileWindow, isDesktop, type WritableFileHandle } from './engines/BrowserFiles.js';

function init() {
  const root = document.getElementById('app');
  if (root && !root.hasChildNodes()) {
    const writer = new WriterApp(root);
    if (!isDesktop()) {
      browserFileWindow().launchQueue?.setConsumer(({ files }) => {
        const handle = files.find(file => file.kind === 'file') as WritableFileHandle | undefined;
        if (handle) void writer.openDocumentFile(async () => ({ file: await handle.getFile(), handle }));
      });
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
