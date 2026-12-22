export type DeliveryTier = 'webxr' | 'live-camera' | 'studio';

export interface CapabilityReport {
  tier: DeliveryTier;
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isSafari: boolean;
  isInAppBrowser: boolean;
  inAppName: string | null;
  webXRSupported: boolean;
  cameraSupported: boolean;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  isSecureContext: boolean;
}

const IN_APP_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  { name: 'Instagram', regex: /Instagram/i },
  { name: 'TikTok', regex: /TikTok|BytedanceWebview|musical_ly/i },
  { name: 'Facebook', regex: /FBAN|FBAV|FB_IAB/i },
  { name: 'Messenger', regex: /Messenger/i },
  { name: 'LinkedIn', regex: /LinkedInApp/i },
  { name: 'WeChat', regex: /MicroMessenger/i },
  { name: 'LINE', regex: /\bLine\//i },
];

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, WARP) using the GPU renderer string.
 * Used strictly for rendering cost tuning (shadows, pixel ratio, damping)—never to change scene content.
 */
export function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') ||
      (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function detectInAppBrowser(ua: string): { isInAppBrowser: boolean; inAppName: string | null } {
  for (const entry of IN_APP_PATTERNS) {
    if (entry.regex.test(ua)) {
      return { isInAppBrowser: true, inAppName: entry.name };
    }
  }
  return { isInAppBrowser: false, inAppName: null };
}

export async function probeCapabilities(): Promise<CapabilityReport> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;

  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobi/i.test(ua);
  const isSafari =
    /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(ua) && (isIOS || /Macintosh/i.test(ua));

  const { isInAppBrowser, inAppName } = detectInAppBrowser(ua);
  const isSecureContext =
    typeof window !== 'undefined' &&
    (window.isSecureContext ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1');

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  const isSoftwareGl = detectSoftwareWebGL();

  // Strictly feature-detect WebXR without assuming navigator.xr exists
  let webXRSupported = false;
  if (
    isSecureContext &&
    !isInAppBrowser &&
    typeof navigator !== 'undefined' &&
    'xr' in navigator &&
    navigator.xr &&
    typeof navigator.xr.isSessionSupported === 'function'
  ) {
    try {
      webXRSupported = await Promise.race([
        navigator.xr.isSessionSupported('immersive-ar'),
        new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 1500)),
      ]);
    } catch {
      webXRSupported = false;
    }
  }

  const cameraSupported = Boolean(
    isSecureContext &&
      !isInAppBrowser &&
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function',
  );

  let tier: DeliveryTier = 'studio';
  if (webXRSupported) {
    tier = 'webxr';
  } else if (isMobile && cameraSupported) {
    tier = 'live-camera';
  } else {
    tier = 'studio';
  }

  return {
    tier,
    isIOS,
    isAndroid,
    isMobile,
    isSafari,
    isInAppBrowser,
    inAppName,
    webXRSupported,
    cameraSupported,
    prefersReducedMotion,
    isSoftwareGl,
    isSecureContext,
  };
}
