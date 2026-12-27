export const CURRENT_APP_VERSION = (process.env.NEXT_PUBLIC_APP_VERSION || '0.3.0').replace(/^v/, '');

export const REPO_URL = 'https://github.com/90377Sednaaa/project-brilliant';

export const RELEASES_PAGE_URL =
  'https://github.com/90377Sednaaa/project-brilliant/releases/latest';

const LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/90377Sednaaa/project-brilliant/releases/latest';

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export interface AppUpdateCheckResult {
  status: 'up-to-date' | 'update-available';
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl: string;
  apkName: string | null;
  releaseNotes: string | null;
}

function parseSemver(version: string): [number, number, number] {
  const clean = version.trim().replace(/^v/i, '').split('-')[0] ?? '';
  const parts = clean.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/** Returns 1 if `a > b`, -1 if `a < b`, 0 if equal. */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i]! > pb[i]!) return 1;
    if (pa[i]! < pb[i]!) return -1;
  }
  return 0;
}

function pickApkAsset(assets: GitHubReleaseAsset[] | undefined): GitHubReleaseAsset | null {
  if (!Array.isArray(assets)) return null;
  const apks = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string'
  );
  if (apks.length === 0) return null;
  // Prefer signed release APK over debug fallback when both exist.
  return apks.find((a) => !a.name!.toLowerCase().includes('debug')) ?? apks[0]!;
}

export async function checkForAppUpdate(signal?: AbortSignal): Promise<AppUpdateCheckResult> {
  const res = await fetch(LATEST_RELEASE_API_URL, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
    signal,
  });
  if (!res.ok) {
    throw new Error(
      res.status === 404
        ? 'No published releases found yet.'
        : `Update check failed (HTTP ${res.status}).`
    );
  }
  const data = (await res.json()) as GitHubReleaseResponse;
  const latestVersion = (data.tag_name ?? '').trim().replace(/^v/i, '');
  if (!latestVersion) {
    throw new Error('Could not read latest release version.');
  }

  const releaseUrl = data.html_url || RELEASES_PAGE_URL;
  const apk = pickApkAsset(data.assets);
  const rawNotes = typeof data.body === 'string' ? data.body.trim() : '';
  const releaseNotes = rawNotes
    ? rawNotes
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('**Full Changelog**'))
        .slice(0, 3)
        .join(' ')
    : null;

  return {
    status: compareSemver(latestVersion, CURRENT_APP_VERSION) > 0 ? 'update-available' : 'up-to-date',
    currentVersion: CURRENT_APP_VERSION,
    latestVersion,
    releaseUrl,
    downloadUrl: apk?.browser_download_url ?? releaseUrl,
    apkName: apk?.name ?? null,
    releaseNotes,
  };
}
