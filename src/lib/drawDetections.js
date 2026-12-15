/**
 * Draws letterbox-accurate bounding boxes over an HTML5 <video> element using object-contain geometry.
 */
export function drawDetectionBoxes(canvas, frameW, frameH, detections) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  if (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height)) {
    canvas.width = Math.round(rect.width);
    canvas.height = Math.round(rect.height);
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!detections || detections.length === 0 || !frameW || !frameH) return;

  const scale = Math.min(canvas.width / frameW, canvas.height / frameH);
  const drawW = frameW * scale;
  const drawH = frameH * scale;
  const offsetX = (canvas.width - drawW) / 2;
  const offsetY = (canvas.height - drawH) / 2;

  detections.forEach((det) => {
    const [x1, y1, x2, y2] = det.bbox || [0, 0, 0, 0];
    const rx = offsetX + x1 * scale;
    const ry = offsetY + y1 * scale;
    const rw = (x2 - x1) * scale;
    const rh = (y2 - y1) * scale;

    const isFire = String(det.class || '').toLowerCase() === 'fire';
    const stroke = isFire ? '#DC2626' : '#D97706';

    ctx.fillStyle = isFire ? 'rgba(220, 38, 38, 0.08)' : 'rgba(217, 119, 6, 0.08)';
    ctx.fillRect(rx, ry, rw, rh);

    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.strokeRect(rx, ry, rw, rh);

    const corner = Math.min(14, Math.max(6, Math.min(rw, rh) * 0.2));
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rx, ry + corner); ctx.lineTo(rx, ry); ctx.lineTo(rx + corner, ry);
    ctx.moveTo(rx + rw - corner, ry); ctx.lineTo(rx + rw, ry); ctx.lineTo(rx + rw, ry + corner);
    ctx.moveTo(rx, ry + rh - corner); ctx.lineTo(rx, ry + rh); ctx.lineTo(rx + corner, ry + rh);
    ctx.moveTo(rx + rw - corner, ry + rh); ctx.lineTo(rx + rw, ry + rh); ctx.lineTo(rx + rw, ry + rh - corner);
    ctx.stroke();

    const label = `${String(det.class || 'DET').toUpperCase()} ${(Number(det.confidence || 0) * 100).toFixed(0)}%`;
    ctx.font = '600 11px monospace';
    const textW = ctx.measureText(label).width;
    const labelY = ry > 22 ? ry - 20 : ry + 2;
    ctx.fillStyle = stroke;
    ctx.fillRect(rx, labelY, textW + 10, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, rx + 5, labelY + 13);
  });
}
