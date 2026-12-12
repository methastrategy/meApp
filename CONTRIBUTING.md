# Contributing to meApps

Thank you for your interest in contributing to **meApps**! We welcome contributions to improve our 100% client-side, private-by-design document and photo engineering suite.

---

## 🔒 Non-Negotiable Invariants

Before contributing, please review our core engineering invariants:

1. **100% In-Browser / Client-Side Privacy (Zero Server Upload):**
   All file processing (PDF parsing, compression, rendering, encryption, OCR, image deskew, binarization) MUST execute entirely on the user's device (CPU/GPU sandbox, Web Workers, Canvas, WebAssembly). Never introduce remote server processing, cloud uploads, or external analytics transmitting document bytes or user data.

2. **Repository Ownership:**
   This repository owns the website, catalog, and shared packages. The Launcher and studios maintain their source and Windows workflows in the standalone repositories listed in the [README](README.md).

3. **Strict Quality Gates:**
   - **Unit & Integration Tests:** Run the full suite in the repository that owns the change.
   - **TypeScript Typecheck:** Run `npm run typecheck` in the repository that owns the change.
   - **Clean Builds:** `npm run build` must succeed without warnings or errors.

4. **Typography & Design Tokens:**
   - Latin fonts MUST come BEFORE Thai fonts in font stacks (`'Plus Jakarta Sans', 'Inter', 'IBM Plex Sans Thai'`) to eliminate diacritic clipping and maintain optical vertical alignment.
   - Design tokens must be imported from `@mecraft/ui-tokens` as the single source of truth.

5. **Architectural References:**
   - Review the [meApps Blueprint](docs/meApps-architecture.md) before altering cross-package interfaces or planning milestones.
   - Review [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) before styling new UI surfaces.

---

## 🚀 Quick Setup

### Prerequisites
- **Node.js** `>= 20.x`
- **npm** `>= 10.x`
- **Rust Toolchain** `>= 1.78` (optional, only needed when compiling native Windows desktop binaries via Tauri)

### Installation
```bash
# Clone the repository
git clone https://github.com/methastrategy/meApps.git
cd meApps

# Install and link all workspace packages
npm ci

# Verify the portal and shared packages
npm test
npm run typecheck
```

### Running Applications Locally

Clone the desired application repository from the [repository list](README.md).
Install dependencies there with `npm ci`, then run its `npm run dev` command.
For the assembled portal, run `npm run build:web` from this repository and serve `dist/`.

---

## 🌿 Branching & Workflow Strategy

- **`main`**: Production branch. Must always be deployable and passing all tests.
- **`feature/<feature-name>`**: New features and capabilities.
- **`fix/<issue-name>`**: Bug fixes and patches.
- **`refactor/<scope>`**: Code refactoring with zero functional regression.

### Commit Conventions
Follow the [Conventional Commits](https://www.conventionalcommits.org/) format:
- `feat(scope): ...` — New features
- `fix(scope): ...` — Bug fixes
- `refactor(scope): ...` — Code improvements without behavior changes
- `docs(scope): ...` — Documentation updates
- `test(scope): ...` — Adding or updating tests
- `chore(scope): ...` — Maintenance and dependencies

---

## 🧪 Verification & Testing Checklist

Before opening a Pull Request, run the full verification gate locally:

```bash
# 1. Run portal and shared package tests
npm test

# 2. Typecheck shared packages
npm run typecheck

# 3. Verify living documentation integrity (0 warnings)
npm run check:docs

# 4. Build multi-app web bundle
npm run build
```

---

## 📁 Repository Structure

```text
meCraft/
├── catalog/               # Product registry and pinned web artifact manifest
├── public/                # Portal pages, branding and published stable update files
├── packages/
│   ├── core-bridge/          # Universal IPC, ClipBus & Catalog Engine
│   ├── photo-core/           # 4-Point Homography, Otsu Binarizer & OCR
│   └── ui-tokens/            # Shared Design Tokens (OKLCH) & Typography
├── scripts/
│   └── build-web.js          # Unified Multi-App Web Assembler for Vercel
├── .github/
│   ├── ISSUE_TEMPLATE/       # Bug report & feature request forms
│   ├── workflows/            # GitHub Actions CI/CD workflows
│   └── PULL_REQUEST_TEMPLATE.md
├── CHANGELOG.md              # Keep a Changelog release history
├── CONTRIBUTING.md           # This contributor guide
└── README.md                 # Suite overview and documentation
```

---

## 💬 Community & Support

- Report bugs or propose features using the [GitHub Issues](https://github.com/methastrategy/meApps/issues) templates.
- Pull Requests should adhere to the [Pull Request Template](.github/PULL_REQUEST_TEMPLATE.md).
