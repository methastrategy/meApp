/**
 * @file main.ts
 * meDocs Studio — Application Entrypoint
 */

import 'katex/dist/katex.min.css';
import '@mecraft/ui-tokens/tokens.css';
import './styles/medocs-design-system.css';

import { WriterApp } from './components/WriterApp.js';
import {
  attachServiceWorkerAutoReload,
  browserFileWindow,
  isDesktop,
  type WritableFileHandle,
} from './engines/BrowserFiles.js';

function init() {
  const root = document.getElementById('app');
  if (root && !root.hasChildNodes()) {
    const writer = new WriterApp(root);
    if (!isDesktop()) {
      const bootDoc = writer.getActiveDocument();
      const bootDocId = bootDoc.id;
      const bootLastModified = bootDoc.lastModified;
      let launchedWithFile = false;
      let editedInSession = false;
      root.addEventListener?.('input', () => {
        editedInSession = true;
      }, { once: true });

      browserFileWindow().launchQueue?.setConsumer(({ files }) => {
        const handle = files.find(file => file.kind === 'file') as WritableFileHandle | undefined;
        if (handle) {
          launchedWithFile = true;
          void writer.openDocumentFile(async () => ({ file: await handle.getFile(), handle }));
        }
      });

      attachServiceWorkerAutoReload({
        shouldReload: () => {
          const activeDoc = writer.getActiveDocument();
          return (
            !launchedWithFile &&
            !editedInSession &&
            activeDoc.id === bootDocId &&
            activeDoc.lastModified === bootLastModified &&
            !writer.getVaultManager().getBrowserFile(activeDoc.id)
          );
        },
      });
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
