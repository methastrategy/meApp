# SignPath Foundation application

Submit through the [SignPath Foundation free OSS application](https://signpath.org/apply). The maintainer should supply their own contact details and review the [Foundation conditions](https://signpath.org/terms) before submitting.

| Field | Information |
| --- | --- |
| Project | meApps Launcher |
| GitHub maintainer | [methastrategy](https://github.com/methastrategy) |
| Public source | https://github.com/methastrategy/meApps/tree/main/launcher |
| Project website | https://meapps.vercel.app/ |
| Download page | https://meapps.vercel.app/downloads/ |
| License | [MIT for the Launcher source](../LICENSE). The repository also contains upstream dependencies governed by their own licenses. |
| Existing Windows installer | [meApps Launcher 1.14.2](https://github.com/methastrategy/meApps/releases/tag/1.14.2), distributed as a Windows x64 NSIS EXE from the former monorepo. |
| Signing policy | [Code signing policy](./signpath.md) |
| Build evidence | [Windows runner installation and upgrade test](https://github.com/methastrategy/meApp-Launcher/actions/runs/47223505371) |
| Requested subscription | Free open-source subscription and Foundation-backed Windows Authenticode signing. |

## Project and signing request

meApps Launcher is the public Windows x64 desktop companion to the meApps suite. It lists, installs and opens the suite's creative and document applications. Users can uninstall it through Windows. The Launcher retrieves release metadata and downloads from meApps services and GitHub Releases. Optional account sign-in uses Supabase Auth.

The Windows installer was previously released from the meApps monorepo. Its Windows build and signing workflow now run from the launcher directory of the meApps repository above. We request Foundation-backed Authenticode signing for the Launcher NSIS executable built by GitHub Actions from that public repository. The request covers the Launcher installer; the other applications are released independently.

Our planned workflow submits the unsigned installer built on a standard GitHub-hosted Windows runner and requests maintainer approval for each release. It verifies the returned Authenticode signature and uses our existing Tauri updater key in a separate job to sign the final installer and preview manifest. The Tauri key remains with the project. We are applying for the free program.

Before a public signed release, show the code signing policy on the project website and download page, and confirm the Foundation's review, licensing and privacy requirements for the shipped installer.
