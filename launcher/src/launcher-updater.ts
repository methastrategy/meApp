import { Channel, invoke } from '@tauri-apps/api/core';
import { compareSemver } from '@mecraft/core-bridge';
import { DEFAULT_DESKTOP_CATALOG_V2_URL, fetchCatalogV2 } from './catalog';

export const LAUNCHER_DOWNLOAD_PAGE = 'https://meapps.vercel.app/downloads/';

export interface LauncherDownloadCheck {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
}

export async function checkLauncherDownload(currentVersion: string): Promise<LauncherDownloadCheck> {
  const { catalog, error } = await fetchCatalogV2(DEFAULT_DESKTOP_CATALOG_V2_URL, 'no-store');
  if (error || !catalog) throw new Error(error || 'Cannot read the meApps download catalog');

  const installer = catalog.products.find(product => product.id === 'mecraft')?.channels.find(channel =>
    channel.platform === 'windows' &&
    channel.stability === 'stable' &&
    !channel.launcherManaged &&
    (!channel.arch || channel.arch === 'x64' || channel.arch === 'universal') &&
    (channel.type === 'windows-exe' || channel.type === 'windows-msi') &&
    /^\d+\.\d+(\.\d+)?$/.test(channel.version) &&
    /^https:\/\/github\.com\/methastrategy\/(?:meCraft|meApps)\/releases\/download\/[\w.-]+\/[\w.-]+\.(exe|msi)$/i.test(channel.url),
  );
  if (!installer) throw new Error('No stable Windows Launcher installer is listed');

  return {
    currentVersion,
    latestVersion: installer.version,
    hasUpdate: compareSemver(installer.version, currentVersion) > 0,
  };
}


export function formatLauncherVersion(version: string | undefined): string {
  return version?.replace(/^(\d+\.\d+)\.0$/, '$1') ?? '';
}

export type LauncherUpdateEvent =
  | { status: 'checking' | 'installing' | 'current' }
  | { status: 'downloading'; downloaded: number; total: number };

export async function runLauncherUpdate(onProgress: (event: LauncherUpdateEvent) => void): Promise<void> {
  const onEvent = new Channel<LauncherUpdateEvent>();
  onEvent.onmessage = onProgress;
  await invoke('update_launcher', { onEvent });
}

export async function takeLauncherUpdateResult(): Promise<string | null> {
  return invoke<string | null>('take_launcher_update_result');
}

export async function clearLauncherUpdateResult(): Promise<void> {
  await invoke('clear_launcher_update_result');
}
