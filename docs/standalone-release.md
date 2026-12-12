# Standalone release migration

The portal, catalog, Windows Launcher, and its web shell are developed in this repository. Launcher source lives in launcher/. Studio repositories publish web builds independently. The production catalog and stable updater are served at https://meapps.vercel.app. Existing Launcher versions with the old hostname require that alias to reach the catalog and update feed.

## Rollback baseline

- Portal and catalog commit: `81719ed9337b7fa18698e73125ce729e6514e15c`.
- [Portal deployment at baseline](https://vercel.com/metha-treepraphankijs-projects/mecraft/EW1sZpNP6HazGCsVCGwNebvwRKR2).
- [Manual Launcher 1.14.2 release](https://github.com/methastrategy/meApps/releases/tag/1.14.2). Installer SHA-256: `f1e7def91c437194877df9882153d880ee82fac741fced4731833954b7c13161`.
- Stable updater baseline: `1.0.13`, with the original `public/updates/launcher/stable.json` and `.sig` pair. Keep these two files byte-identical during the web rollout.

## Portal and studio releases

1. Run the application tests and build from its standalone repository. Publish a new `web-v*` tag for a changed web distribution. Keep the existing ZIP and provenance immutable.
2. For the Launcher, use a launcher-web-v* tag in this repo. Open a portal PR that updates `catalog/web-artifacts.lock.json`. The lock binds each app to a public repository, tag, commit, ZIP name, size and SHA-256. Run `npm run build:web` and verify the Vercel Preview before merging. Check the public aliases, authentication and installer metadata after deployment.
3. The standalone Vercel meDocs project builds from `methastrategy/meDocs`. Verify it independently of the portal, including opening, exporting and reopening a real DOCX.
4. Use each application's own Windows workflow for candidate verification. The Launcher's `unsigned-qa` job tests a private candidate on a disposable Windows runner. Windows `1.14.2` remains the public manual installer. Public signing and switching the stable updater require trusted signing and a verified upgrade from existing installations.
5. Roll back a website deployment to the previous known-good Vercel deployment and revert the portal lock PR if needed. Switch the stable manifest and signature only as a verified pair. Keep existing installer releases available.

The last portal commit that retained the legacy source tree was `20451d7789252286a812107f5bcfc6d8040c35d1`. Use launcher/ for Launcher changes and the standalone repositories for Studio changes. Working branches and releases remain in Git history.
