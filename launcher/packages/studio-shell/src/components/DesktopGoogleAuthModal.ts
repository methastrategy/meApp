/**
 * @file DesktopGoogleAuthModal.ts
 * Optional Sign-In Modal for Standalone Studios (redirects registration to meApps Web)
 */

import {
  saveAuthSession,
  createMockAuthSession,
  importAuthSyncCode,
  type AuthSession,
} from '@mecraft/core-bridge';

export interface DesktopAuthModalOptions {
  appName: string;
  lang?: 'en' | 'th';
  onSuccess?: (session: AuthSession) => void;
  onClose?: () => void;
}

export class DesktopGoogleAuthModal {
  private overlay: HTMLElement;
  private options: DesktopAuthModalOptions;
  public isOpen = false;
  public loading = false;
  public error = '';
  public showSyncImport = false;

  constructor(options: DesktopAuthModalOptions) {
    this.options = {
      lang: 'en',
      ...options,
    };
    this.overlay = document.createElement('div');
    this.overlay.className = 'auth-modal-overlay studio-auth-modal-overlay';
    this.overlay.id = 'studio-auth-modal-overlay';
  }

  public getElement(): HTMLElement {
    return this.overlay;
  }

  public open(): void {
    this.isOpen = true;
    this.error = '';
    this.render();
    this.overlay.classList.add('active');
    if (typeof document !== 'undefined' && !document.body.contains(this.overlay)) {
      document.body.appendChild(this.overlay);
    }
  }

  public close(): void {
    this.isOpen = false;
    this.overlay.classList.remove('active');
    if (this.options.onClose) {
      this.options.onClose();
    }
  }

  private render(): void {
    const isTh = this.options.lang === 'th';
    this.overlay.innerHTML = `
      <div class="auth-modal-backdrop" id="studio-auth-backdrop"></div>
      <div class="auth-gate-card auth-modal-card desktop-google-auth-card">
        <button type="button" class="auth-modal-close" id="btn-studio-auth-close" aria-label="Close dialog">✕</button>
        <div class="auth-brand">
          <div class="auth-brand-emblem" aria-hidden="true">
            <span style="font-size:24px;">🔑</span>
          </div>
          <h2 class="auth-title" id="studio-auth-title">${isTh ? `เข้าสู่ระบบ ${this.options.appName}` : `${this.options.appName} Account`}</h2>
          <p class="auth-subtitle">${isTh ? 'ไม่บังคับเข้าสู่ระบบ — ใช้โปรแกรมได้ทันที หรือเข้าสู่ระบบด้วยบัญชี meApps' : 'Sign-in is optional — use this app freely, or sign in with your meApps account.'}</p>
        </div>

        ${this.error ? `
          <div class="auth-alert error" role="alert" style="margin-bottom:12px; color:#ef4444; font-size:12px;">
            <span>⚠️ ${this.error}</span>
          </div>
        ` : ''}

        <form id="studio-auth-form" style="display:flex; flex-direction:column; gap:10px;">
          <input type="email" id="studio-auth-email" required placeholder="you@gmail.com" autocomplete="email" style="background:rgba(0,0,0,0.45); border:1px solid #334155; color:#fff; padding:10px 12px; border-radius:8px; font-size:13px;" />
          <input type="password" id="studio-auth-password" required minlength="6" placeholder="••••••••" autocomplete="current-password" style="background:rgba(0,0,0,0.45); border:1px solid #334155; color:#fff; padding:10px 12px; border-radius:8px; font-size:13px;" />
          <button type="submit" class="btn-auth-submit" id="studio-btn-auth-submit" ${this.loading ? 'disabled' : ''}>
            ${this.loading ? (isTh ? 'กำลังเข้าสู่ระบบ...' : 'Signing in...') : (isTh ? 'เข้าสู่ระบบ meApps' : 'Sign In to meApps')}
          </button>
        </form>

        <div class="desktop-auth-signup-box" style="margin-top:14px; padding:12px 14px; background:rgba(255,255,255,0.03); border:1px dashed rgba(255,255,255,0.15); border-radius:10px; text-align:center;">
          <span style="font-size:12px; color:#94a3b8; display:block; margin-bottom:4px;">${isTh ? 'ยังไม่มีบัญชี meApps?' : "Don't have a meApps account yet?"}</span>
          <a href="https://meapps.vercel.app/auth?tab=signup&source=studio" target="_blank" rel="noopener noreferrer" class="btn-desktop-web-link" id="studio-link-web-signup" style="color:#d4af37; font-size:13px; font-weight:600; text-decoration:none;">
            ${isTh ? 'สมัครสมาชิกที่เว็บ meApps →' : 'Create Account on meApps Web →'}
          </a>
        </div>

        <div class="auth-sync-desktop-box" style="margin-top:12px;">
          <button type="button" class="btn-toggle-sync-import" id="studio-btn-toggle-sync" style="background:transparent; border:none; color:#818cf8; font-size:12px; cursor:pointer;">
            ${this.showSyncImport ? (isTh ? '▲ ซ่อนช่องกรอกรหัสจากเว็บ' : '▲ Hide Web Sync Input') : (isTh ? '📥 หรือวางรหัสเชื่อมต่อจาก meApps Web' : '📥 Or Paste Sync Code from meApps Web')}
          </button>
          <div id="studio-sync-drawer" style="${this.showSyncImport ? 'margin-top:8px; display:flex; gap:6px;' : 'display:none;'}">
            <input type="text" id="studio-input-sync" placeholder="MC3.xxx..." style="flex:1; background:rgba(0,0,0,0.5); border:1px solid #334155; color:#ffffff; padding:6px 10px; border-radius:6px; font-size:11px;" />
            <button type="button" id="studio-btn-submit-sync" style="background:#6366f1; color:#fff; border:none; padding:6px 12px; border-radius:6px; font-size:12px; cursor:pointer;">${isTh ? 'นำเข้า' : 'Import'}</button>
          </div>
        </div>

        <button type="button" id="btn-studio-auth-guest" style="margin-top:12px; width:100%; background:transparent; border:1px solid rgba(255,255,255,0.14); color:#cbd5e1; padding:8px 12px; border-radius:8px; font-size:12px; cursor:pointer;">
          ${isTh ? 'ใช้งานต่อโดยไม่ต้องเข้าสู่ระบบ' : 'Continue without signing in'}
        </button>

        <div class="auth-trust-badges" style="margin-top:14px; display:flex; flex-direction:column; gap:6px;">
          <div style="font-size:11px; color:#94a3b8;">🔒 ${isTh ? 'ประมวลผลใน RAM เครื่อง 100%' : '100% In-Device RAM (Zero Cloud Storage)'}</div>
          <div style="font-size:11px; color:#94a3b8;">⚡ ${isTh ? 'รองรับ Offline Grace 30 วัน' : '30-Day Offline Grace Mode Supported'}</div>
        </div>
      </div>
    `;

    this.attachEvents();
  }

  private attachEvents(): void {
    this.overlay.querySelector('#btn-studio-auth-close')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#studio-auth-backdrop')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#btn-studio-auth-guest')?.addEventListener('click', () => this.close());

    this.overlay.querySelector('#studio-auth-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const email = (this.overlay.querySelector('#studio-auth-email') as HTMLInputElement)?.value.trim();
      const pwd = (this.overlay.querySelector('#studio-auth-password') as HTMLInputElement)?.value;
      if (!email || !pwd || pwd.length < 6) {
        this.error = this.options.lang === 'th' ? 'กรุณากรอกอีเมลและรหัสผ่านอย่างน้อย 6 ตัวอักษร' : 'Enter a valid email and password (min 6 chars).';
        this.render();
        return;
      }
      this.loading = true;
      this.render();
      const session = createMockAuthSession(email, 'free_member');
      saveAuthSession(session);
      this.loading = false;
      this.close();
      if (this.options.onSuccess) {
        this.options.onSuccess(session);
      }
    });

    this.overlay.querySelector('#studio-btn-toggle-sync')?.addEventListener('click', () => {
      this.showSyncImport = !this.showSyncImport;
      this.render();
    });

    this.overlay.querySelector('#studio-btn-submit-sync')?.addEventListener('click', () => {
      const input = this.overlay.querySelector('#studio-input-sync') as HTMLInputElement;
      const code = input?.value.trim();
      if (!code) {
        this.error = this.options.lang === 'th' ? 'กรุณาวางรหัสเชื่อมต่อ' : 'Please paste a sync code';
        this.render();
        return;
      }
      const session = importAuthSyncCode(code);
      if (session) {
        saveAuthSession(session);
        this.close();
        if (this.options.onSuccess) {
          this.options.onSuccess(session);
        }
      } else {
        this.error = this.options.lang === 'th' ? 'รหัสเชื่อมต่อไม่ถูกต้อง' : 'Invalid sync code format';
        this.render();
      }
    });
  }
}
