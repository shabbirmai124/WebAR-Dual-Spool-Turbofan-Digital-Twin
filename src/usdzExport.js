import { buildExportableAsset, disposeObjectTree } from './assets/models.js';

/**
 * Generates a real Apple USDZ archive directly in the browser for iPhone/iPad AR Quick Look
 * (no server or manual conversion step required).
 */
export async function exportAssetToUSDZ(assetId) {
  const { USDZExporter } = await import('three/examples/jsm/exporters/USDZExporter.js');
  const exportScene = buildExportableAsset(assetId);
  const exporter = new USDZExporter();

  try {
    const arrayBuffer = await exporter.parseAsync(exportScene);
    const blob = new Blob([arrayBuffer], { type: 'model/vnd.usdz+zip' });
    const url = URL.createObjectURL(blob);

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    const link = document.createElement('a');
    link.style.display = 'none';
    if (isIOS) {
      // Triggers native Apple AR Quick Look directly in iOS/iPadOS Safari.
      link.setAttribute('rel', 'ar');
      link.appendChild(document.createElement('img'));
    }
    link.href = url;
    link.download = `desk-portal-${assetId}.usdz`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    return { sizeBytes: arrayBuffer.byteLength, isIOS };
  } finally {
    disposeObjectTree(exportScene);
  }
}
