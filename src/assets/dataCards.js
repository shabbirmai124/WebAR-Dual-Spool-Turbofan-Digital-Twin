import * as THREE from 'three';

const STATUS_COLORS = {
  nominal: { fg: '#67e8f9', bg: 'rgba(8, 145, 178, 0.24)', stroke: '#22d3ee' },
  warning: { fg: '#fde68a', bg: 'rgba(180, 83, 9, 0.28)', stroke: '#f59e0b' },
  alert: { fg: '#fecaca', bg: 'rgba(185, 28, 28, 0.34)', stroke: '#ef4444' }
};

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderCardCanvas(ctx, card, isSelected, primaryColor) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);

  const st = STATUS_COLORS[card.status] || STATUS_COLORS.nominal;

  // Outer translucent panel with generous padding for oblique readability.
  drawRoundedRect(ctx, 10, 10, W - 20, H - 20, 22);
  ctx.fillStyle = isSelected ? 'rgba(10, 18, 34, 0.94)' : 'rgba(8, 14, 28, 0.86)';
  ctx.fill();

  ctx.lineWidth = isSelected ? 5 : 3;
  ctx.strokeStyle = isSelected ? '#ffffff' : st.stroke;
  ctx.stroke();

  // Top accent bar.
  ctx.fillStyle = isSelected ? '#ffffff' : st.stroke;
  drawRoundedRect(ctx, 32, 26, 92, 6, 3);
  ctx.fill();

  // Card title (thick, crisp, high-contrast).
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 26px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(card.title, 34, 46);

  // Status badge with glyph + word (never color-only!).
  const badgeText = `${card.statusGlyph} ${card.statusLabel}`;
  ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  const badgeW = ctx.measureText(badgeText).width + 28;
  drawRoundedRect(ctx, W - badgeW - 34, 40, badgeW, 38, 12);
  ctx.fillStyle = st.bg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = st.stroke;
  ctx.stroke();

  ctx.fillStyle = st.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, W - badgeW / 2 - 34, 60);

  // Large tabular numeric readout.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 78px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(card.displayValue, 34, 170);

  const valWidth = ctx.measureText(card.displayValue).width;
  ctx.fillStyle = primaryColor;
  ctx.font = '700 30px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(card.unit, Math.min(W - 140, 48 + valWidth), 166);

  // Sparkline bars along bottom showing recent 10-sample history.
  const hist = card.history || [];
  const barAreaX = 34;
  const barAreaY = 202;
  const barAreaW = W - 68;
  const barAreaH = 48;

  ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
  drawRoundedRect(ctx, barAreaX, barAreaY, barAreaW, barAreaH, 8);
  ctx.fill();

  if (hist.length > 0) {
    const gap = 8;
    const barW = (barAreaW - 20 - gap * (hist.length - 1)) / hist.length;
    const span = Math.max(1e-3, card.max - card.min);
    hist.forEach((v, idx) => {
      const norm = Math.max(0.12, Math.min(1, (v - card.min) / span));
      const bh = Math.round(norm * (barAreaH - 14));
      const bx = barAreaX + 10 + idx * (barW + gap);
      const by = barAreaY + barAreaH - 7 - bh;
      ctx.fillStyle = idx === hist.length - 1 ? st.fg : st.stroke;
      ctx.globalAlpha = idx === hist.length - 1 ? 1.0 : 0.45 + (idx / hist.length) * 0.35;
      drawRoundedRect(ctx, bx, by, barW, bh, 3);
      ctx.fill();
    });
    ctx.globalAlpha = 1.0;
  }

  // Subtle corner tap cue.
  ctx.fillStyle = isSelected ? '#ffffff' : 'rgba(203, 213, 225, 0.65)';
  ctx.font = '600 16px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(isSelected ? 'SELECTED' : 'TAP TO INSPECT', W - 34, H - 18);
}

/**
 * Creates floating 3D world-space telemetry data cards with hairline leader lines.
 * Textures redraw ONLY when displayed telemetry strings or selection states change.
 */
export function createDataCardRig(assetMeta, maxAnisotropy = 4) {
  const group = new THREE.Group();
  group.name = 'floating-data-cards';

  const cardWidth = 0.148;
  const cardHeight = 0.082;
  const cardGeo = new THREE.PlaneGeometry(cardWidth, cardHeight);

  const items = assetMeta.cards.map((cardMeta) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 288;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;

    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    const mesh = new THREE.Mesh(cardGeo, material);
    mesh.position.set(...cardMeta.cardOffset);
    mesh.userData.cardId = cardMeta.id;
    group.add(mesh);

    // Hairline leader line linking card base corner to physical hotspot anchor on the model.
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3()
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(cardMeta.status === 'warning' ? '#f59e0b' : assetMeta.primaryColor),
      transparent: true,
      opacity: 0.58
    });
    const line = new THREE.Line(lineGeo, lineMat);
    group.add(line);

    return {
      id: cardMeta.id,
      meta: cardMeta,
      canvas,
      ctx,
      texture,
      material,
      mesh,
      line,
      lineGeo,
      lineMat,
      lastSignature: ''
    };
  });

  const tmpHotspotWorld = new THREE.Vector3();
  const tmpCardLocal = new THREE.Vector3();
  const tmpAnchorStart = new THREE.Vector3();
  const tmpAnchorEnd = new THREE.Vector3();
  const invMatrix = new THREE.Matrix4();
  const cameraLocal = new THREE.Vector3();

  function updateTelemetry(snapshot, activeCardId) {
    for (const item of items) {
      const cardData = snapshot.cards.find((c) => c.id === item.id);
      if (!cardData) continue;
      const isSelected = activeCardId === item.id;
      const sig = `${cardData.displayValue}|${cardData.statusLabel}|${isSelected ? 1 : 0}`;
      // Throttled GPU upload: skip redraw if rounded value & state haven't changed!
      if (sig === item.lastSignature) continue;
      item.lastSignature = sig;
      renderCardCanvas(item.ctx, cardData, isSelected, snapshot.asset.primaryColor);
      item.texture.needsUpdate = true;
      item.lineMat.color.set(isSelected ? '#ffffff' : (cardData.status === 'warning' ? '#f59e0b' : snapshot.asset.primaryColor));
    }
  }

  function updateTransforms(camera, modelRoot, cardProgress, dimFactor, elapsed, activeCardId) {
    group.updateWorldMatrix(true, false);
    invMatrix.copy(group.matrixWorld).invert();
    camera.getWorldPosition(cameraLocal).applyMatrix4(invMatrix);

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const progress = Math.max(0, Math.min(1, (cardProgress - i * 0.075) / (1 - i * 0.075)));
      const basePos = item.meta.cardOffset;
      const bobY = Math.sin(elapsed * 1.4 + i * 1.8) * 0.004;
      const selectedBoost = activeCardId === item.id ? 1.09 : 1.0;

      // Fan cards smoothly outward from center portal during reveal choreography (0.92s - 1.4s).
      const x = basePos[0] * (0.2 + 0.8 * progress);
      const y = (basePos[1] * (0.35 + 0.65 * progress)) + bobY;
      const z = basePos[2] * (0.2 + 0.8 * progress);
      item.mesh.position.set(x, y, z);
      item.mesh.scale.setScalar(Math.max(0.001, progress * selectedBoost));
      item.material.opacity = 0.95 * progress * dimFactor;

      // Gently face the visitor camera while keeping a subtle upright posture.
      const yaw = Math.atan2(cameraLocal.x - x, cameraLocal.z - z);
      const deltaYaw = Math.atan2(Math.sin(yaw - item.mesh.rotation.y), Math.cos(yaw - item.mesh.rotation.y));
      item.mesh.rotation.y += deltaYaw * 0.18;

      // Update hairline leader line from model hotspot to card edge.
      if (modelRoot) {
        tmpHotspotWorld.set(...item.meta.hotspotLocal);
        modelRoot.localToWorld(tmpHotspotWorld);
        tmpAnchorStart.copy(tmpHotspotWorld).applyMatrix4(invMatrix);

        tmpCardLocal.copy(item.mesh.position);
        // Anchor leader slightly toward the side facing the hologram center.
        const sideSign = tmpCardLocal.x >= 0 ? -1 : 1;
        tmpAnchorEnd.set(tmpCardLocal.x + sideSign * (cardWidth * 0.42), tmpCardLocal.y - cardHeight * 0.1, tmpCardLocal.z);

        const posAttr = item.lineGeo.getAttribute('position');
        posAttr.setXYZ(0, tmpAnchorStart.x, tmpAnchorStart.y, tmpAnchorStart.z);
        posAttr.setXYZ(1, tmpAnchorEnd.x - sideSign * 0.025, tmpAnchorEnd.y, tmpAnchorEnd.z);
        posAttr.setXYZ(2, tmpAnchorEnd.x, tmpAnchorEnd.y, tmpAnchorEnd.z);
        posAttr.needsUpdate = true;
      }

      item.lineMat.opacity = (activeCardId === item.id ? 0.92 : 0.48) * cardProgress * dimFactor;
    }
  }

  function getInteractiveMeshes() {
    return items.map((item) => item.mesh);
  }

  function dispose() {
    cardGeo.dispose();
    for (const item of items) {
      item.texture.dispose();
      item.material.dispose();
      item.lineGeo.dispose();
      item.lineMat.dispose();
    }
  }

  return {
    group,
    updateTelemetry,
    updateTransforms,
    getInteractiveMeshes,
    dispose
  };
}
