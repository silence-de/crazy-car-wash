// Animal customers: front-facing portraits for the UI and top-down heads for open vehicles.
import { shade, rgba, mixHex } from './util.js';

const INK = '#23374D';
const BLUSH = 'rgba(255,120,130,0.45)';

function circle(ctx, x, y, r, fill, lw = 0, stroke = INK) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function ellipse(ctx, x, y, rx, ry, rot, fill, lw = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

function tri(ctx, pts, fill, lw = 0) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  ctx.quadraticCurveTo((pts[0] + pts[2]) / 2 + (pts[3] - pts[1]) * 0.08, (pts[1] + pts[3]) / 2, pts[2], pts[3]);
  ctx.lineTo(pts[4], pts[5]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- portraits

function eyes(ctx, cx, cy, R, expr, gap = 0.36, eyeY = 0.02, dark = INK, light = '#fff') {
  const ex = R * gap;
  const ey = cy + R * eyeY;
  const er = R * 0.11;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = cx + s * ex;
    if (expr === 'happy') {
      ctx.lineWidth = R * 0.07;
      ctx.strokeStyle = dark;
      ctx.beginPath();
      ctx.arc(x, ey + er * 0.4, er * 1.05, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (expr === 'shock') {
      ctx.lineWidth = R * 0.07;
      ctx.strokeStyle = dark;
      ctx.beginPath();
      ctx.moveTo(x - s * er, ey - er);
      ctx.lineTo(x + s * er * 0.6, ey);
      ctx.lineTo(x - s * er, ey + er);
      ctx.stroke();
    } else {
      const big = expr === 'wow' ? 1.45 : 1;
      circle(ctx, x, ey, er * big, dark);
      circle(ctx, x - er * 0.35 * big, ey - er * 0.4 * big, er * 0.38 * big, light);
      if (expr === 'wow') {
        circle(ctx, x + er * 0.4, ey + er * 0.45, er * 0.2, light);
      }
      if (expr === 'angry') {
        ctx.lineWidth = R * 0.07;
        ctx.strokeStyle = dark;
        ctx.beginPath();
        ctx.moveTo(x - s * er * 1.6, ey - er * 2.2);
        ctx.lineTo(x + s * er * 1.2, ey - er * 1.3);
        ctx.stroke();
      }
      if (expr === 'wait') {
        ctx.lineWidth = R * 0.05;
        ctx.strokeStyle = dark;
        ctx.beginPath();
        ctx.moveTo(x - er * 1.3, ey - er * 2.1);
        ctx.lineTo(x + er * 1.3, ey - er * 2.4 + s * er * 0.3);
        ctx.stroke();
      }
    }
  }
}

function mouth(ctx, cx, cy, R, expr, color = INK) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = R * 0.06;
  ctx.strokeStyle = color;
  ctx.beginPath();
  if (expr === 'happy' || expr === 'wow') {
    ctx.moveTo(cx - R * 0.16, cy);
    ctx.quadraticCurveTo(cx, cy + R * 0.26, cx + R * 0.16, cy);
    ctx.closePath();
    ctx.fillStyle = '#C8505F';
    ctx.fill();
    ctx.stroke();
    return;
  }
  if (expr === 'angry') {
    ctx.moveTo(cx - R * 0.13, cy + R * 0.08);
    ctx.quadraticCurveTo(cx, cy - R * 0.06, cx + R * 0.13, cy + R * 0.08);
  } else if (expr === 'wait') {
    ctx.moveTo(cx - R * 0.1, cy + R * 0.04);
    ctx.lineTo(cx + R * 0.1, cy + R * 0.04);
  } else if (expr === 'shock') {
    ctx.moveTo(cx - R * 0.14, cy + R * 0.05);
    ctx.lineTo(cx - R * 0.05, cy - R * 0.02);
    ctx.lineTo(cx + R * 0.04, cy + R * 0.06);
    ctx.lineTo(cx + R * 0.14, cy - R * 0.01);
  } else {
    ctx.moveTo(cx - R * 0.13, cy);
    ctx.quadraticCurveTo(cx - R * 0.065, cy + R * 0.1, cx, cy);
    ctx.quadraticCurveTo(cx + R * 0.065, cy + R * 0.1, cx + R * 0.13, cy);
  }
  ctx.stroke();
}

function blush(ctx, cx, cy, R, expr, spread = 0.56) {
  const a = expr === 'happy' || expr === 'wow' ? 0.6 : expr === 'angry' ? 0.35 : 0.28;
  for (const s of [-1, 1]) ellipse(ctx, cx + s * R * spread, cy + R * 0.22, R * 0.14, R * 0.08, 0, `rgba(255,120,130,${a})`);
}

function moodMarks(ctx, cx, cy, R, expr) {
  if (expr === 'wait') {
    ctx.fillStyle = '#7FD0F2';
    ctx.strokeStyle = INK;
    ctx.lineWidth = R * 0.04;
    const x = cx + R * 0.92;
    const y = cy - R * 0.32;
    ctx.beginPath();
    ctx.moveTo(x, y - R * 0.2);
    ctx.quadraticCurveTo(x + R * 0.14, y + R * 0.02, x, y + R * 0.08);
    ctx.quadraticCurveTo(x - R * 0.14, y + R * 0.02, x, y - R * 0.2);
    ctx.fill();
    ctx.stroke();
  }
  if (expr === 'angry') {
    ctx.strokeStyle = '#E5484D';
    ctx.lineWidth = R * 0.08;
    ctx.lineCap = 'round';
    const x = cx + R * 0.72;
    const y = cy - R * 0.78;
    const k = R * 0.12;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x + a * k * 0.5, y + b * k * 1.6);
      ctx.quadraticCurveTo(x + a * k * 0.4, y + b * k * 0.4, x + a * k * 1.6, y + b * k * 0.5);
      ctx.stroke();
    }
  }
  if (expr === 'wow') {
    for (const [dx, dy, s] of [[-0.95, -0.7, 0.16], [0.98, -0.5, 0.12], [0.86, 0.6, 0.1]]) {
      star(ctx, cx + dx * R, cy + dy * R, R * s, '#FFD35C');
    }
  }
}

export function star(ctx, x, y, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.38;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawAvatar(ctx, species, color, expr = 'idle', S = 96) {
  const cx = S / 2;
  const cy = S * 0.56;
  const R = S * 0.33;
  const lw = S * 0.035;
  const dark = shade(color, -0.25);
  const light = shade(color, 0.55);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (species) {
    case 'cat': {
      for (const s of [-1, 1]) {
        tri(ctx, [cx + s * R * 0.92, cy - R * 0.25, cx + s * R * 0.78, cy - R * 1.22, cx + s * R * 0.22, cy - R * 0.84], color, lw);
        tri(ctx, [cx + s * R * 0.74, cy - R * 0.42, cx + s * R * 0.7, cy - R * 0.98, cx + s * R * 0.38, cy - R * 0.78], '#F7A8B8');
      }
      circle(ctx, cx, cy, R, color, lw);
      if (color === '#F4A259') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = dark;
        for (const s of [-0.3, 0, 0.3]) {
          ctx.beginPath();
          ctx.ellipse(cx + s * R, cy - R * 0.92, R * 0.07, R * 0.28, s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ellipse(ctx, cx, cy + R * 0.3, R * 0.42, R * 0.28, 0, mixHex(color, '#ffffff', 0.6));
      eyes(ctx, cx, cy, R, expr, 0.4, -0.04, color === '#454552' ? '#FFE27A' : INK);
      tri(ctx, [cx - R * 0.07, cy + R * 0.12, cx + R * 0.07, cy + R * 0.12, cx, cy + R * 0.2], '#F08AA0');
      if (expr === 'idle' || expr === 'wait') {
        ctx.lineWidth = lw * 0.8;
        ctx.strokeStyle = INK;
        ctx.beginPath();
        ctx.moveTo(cx - R * 0.16, cy + R * 0.26);
        ctx.quadraticCurveTo(cx - R * 0.08, cy + R * 0.34, cx, cy + R * 0.24);
        ctx.quadraticCurveTo(cx + R * 0.08, cy + R * 0.34, cx + R * 0.16, cy + R * 0.26);
        ctx.stroke();
      } else mouth(ctx, cx, cy + R * 0.28, R, expr);
      ctx.lineWidth = lw * 0.55;
      ctx.strokeStyle = rgba(INK, 0.6);
      for (const s of [-1, 1]) {
        for (const d of [-0.06, 0.08]) {
          ctx.beginPath();
          ctx.moveTo(cx + s * R * 0.48, cy + R * (0.2 + d));
          ctx.lineTo(cx + s * R * 0.95, cy + R * (0.14 + d * 1.6));
          ctx.stroke();
        }
      }
      blush(ctx, cx, cy, R, expr);
      break;
    }
    case 'dog': {
      circle(ctx, cx, cy, R, color, lw);
      for (const s of [-1, 1]) ellipse(ctx, cx + s * R * 0.9, cy - R * 0.08, R * 0.26, R * 0.52, s * -0.35, dark, lw);
      ellipse(ctx, cx, cy + R * 0.32, R * 0.46, R * 0.32, 0, light);
      eyes(ctx, cx, cy, R, expr, 0.38, -0.08);
      ellipse(ctx, cx, cy + R * 0.16, R * 0.13, R * 0.09, 0, INK);
      if (expr === 'happy' || expr === 'wow') {
        mouth(ctx, cx, cy + R * 0.3, R, expr);
        ellipse(ctx, cx, cy + R * 0.5, R * 0.08, R * 0.11, 0, '#F07A8A');
      } else mouth(ctx, cx, cy + R * 0.32, R, expr);
      blush(ctx, cx, cy, R, expr);
      break;
    }
    case 'bear': {
      for (const s of [-1, 1]) {
        circle(ctx, cx + s * R * 0.74, cy - R * 0.74, R * 0.3, color, lw);
        circle(ctx, cx + s * R * 0.74, cy - R * 0.74, R * 0.16, light);
      }
      circle(ctx, cx, cy, R, color, lw);
      ellipse(ctx, cx, cy + R * 0.3, R * 0.38, R * 0.28, 0, light);
      eyes(ctx, cx, cy, R, expr, 0.38, -0.08);
      ellipse(ctx, cx, cy + R * 0.18, R * 0.12, R * 0.08, 0, INK);
      mouth(ctx, cx, cy + R * 0.34, R, expr);
      blush(ctx, cx, cy, R, expr);
      break;
    }
    case 'rabbit': {
      for (const s of [-1, 1]) {
        ellipse(ctx, cx + s * R * 0.42, cy - R * 1.12, R * 0.22, R * 0.62, s * 0.12, color, lw);
        ellipse(ctx, cx + s * R * 0.42, cy - R * 1.08, R * 0.1, R * 0.44, s * 0.12, '#F7A8B8');
      }
      circle(ctx, cx, cy, R, color, lw);
      eyes(ctx, cx, cy, R, expr, 0.38, -0.02);
      ellipse(ctx, cx, cy + R * 0.18, R * 0.08, R * 0.06, 0, '#F08AA0');
      mouth(ctx, cx, cy + R * 0.3, R, expr);
      if (expr === 'happy' || expr === 'wow') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(cx - R * 0.06, cy + R * 0.3, R * 0.12, R * 0.1);
      }
      blush(ctx, cx, cy, R, expr);
      break;
    }
    case 'panda': {
      for (const s of [-1, 1]) circle(ctx, cx + s * R * 0.76, cy - R * 0.72, R * 0.28, '#2F3440', lw);
      circle(ctx, cx, cy, R, '#F7F5F0', lw);
      for (const s of [-1, 1]) ellipse(ctx, cx + s * R * 0.38, cy, R * 0.22, R * 0.27, s * -0.5, '#2F3440');
      eyes(ctx, cx, cy, R, expr, 0.38, 0, '#FFFFFF', '#2F3440');
      ellipse(ctx, cx, cy + R * 0.24, R * 0.12, R * 0.08, 0, '#2F3440');
      mouth(ctx, cx, cy + R * 0.38, R, expr);
      blush(ctx, cx, cy, R, expr, 0.62);
      break;
    }
    case 'fox': {
      for (const s of [-1, 1]) {
        tri(ctx, [cx + s * R * 0.95, cy - R * 0.2, cx + s * R * 0.86, cy - R * 1.3, cx + s * R * 0.18, cy - R * 0.82], color, lw);
        tri(ctx, [cx + s * R * 0.84, cy - R * 0.98, cx + s * R * 0.86, cy - R * 1.3, cx + s * R * 0.62, cy - R * 1.08], '#3A3F4B');
      }
      circle(ctx, cx, cy, R, color, lw);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R - lw / 2, 0, Math.PI * 2);
      ctx.clip();
      ellipse(ctx, cx - R * 0.5, cy + R * 0.45, R * 0.62, R * 0.5, 0.4, '#FFF4E8');
      ellipse(ctx, cx + R * 0.5, cy + R * 0.45, R * 0.62, R * 0.5, -0.4, '#FFF4E8');
      ctx.restore();
      eyes(ctx, cx, cy, R, expr, 0.38, -0.06);
      ellipse(ctx, cx, cy + R * 0.2, R * 0.1, R * 0.07, 0, INK);
      mouth(ctx, cx, cy + R * 0.34, R, expr);
      blush(ctx, cx, cy, R, expr);
      break;
    }
    case 'penguin': {
      circle(ctx, cx, cy, R, '#2F3A4A', lw);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(cx - R * 0.3, cy + R * 0.05, R * 0.42, R * 0.6, 0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + R * 0.3, cy + R * 0.05, R * 0.42, R * 0.6, -0.2, 0, Math.PI * 2);
      ctx.fill();
      eyes(ctx, cx, cy, R, expr, 0.32, -0.04);
      ellipse(ctx, cx, cy + R * 0.26, R * 0.2, R * 0.1, 0, '#FFA94D', lw * 0.7);
      if (expr === 'happy' || expr === 'wow') ellipse(ctx, cx, cy + R * 0.38, R * 0.12, R * 0.06, 0, '#E5843A');
      blush(ctx, cx, cy, R, expr, 0.5);
      break;
    }
    case 'frog': {
      for (const s of [-1, 1]) circle(ctx, cx + s * R * 0.48, cy - R * 0.72, R * 0.36, color, lw);
      ellipse(ctx, cx, cy + R * 0.05, R * 1.08, R * 0.86, 0, color, lw);
      for (const s of [-1, 1]) circle(ctx, cx + s * R * 0.48, cy - R * 0.72, R * 0.26, '#FFFFFF');
      ctx.save();
      ctx.translate(0, -R * 0.74);
      eyes(ctx, cx, cy, R, expr, 0.48, 0);
      ctx.restore();
      ctx.lineWidth = lw;
      ctx.strokeStyle = INK;
      ctx.beginPath();
      if (expr === 'angry' || expr === 'wait' || expr === 'shock') {
        ctx.moveTo(cx - R * 0.4, cy + R * 0.3);
        ctx.quadraticCurveTo(cx, cy + R * 0.18, cx + R * 0.4, cy + R * 0.3);
        ctx.stroke();
      } else {
        ctx.moveTo(cx - R * 0.5, cy + R * 0.16);
        ctx.quadraticCurveTo(cx, cy + R * 0.52, cx + R * 0.5, cy + R * 0.16);
        ctx.stroke();
      }
      blush(ctx, cx, cy, R, expr, 0.7);
      break;
    }
    case 'pig': {
      for (const s of [-1, 1]) tri(ctx, [cx + s * R * 0.88, cy - R * 0.32, cx + s * R * 0.95, cy - R * 1.05, cx + s * R * 0.3, cy - R * 0.86], shade(color, -0.06), lw);
      circle(ctx, cx, cy, R, color, lw);
      eyes(ctx, cx, cy, R, expr, 0.42, -0.14);
      ellipse(ctx, cx, cy + R * 0.2, R * 0.3, R * 0.22, 0, shade(color, -0.1), lw * 0.8);
      for (const s of [-1, 1]) ellipse(ctx, cx + s * R * 0.1, cy + R * 0.2, R * 0.05, R * 0.08, 0, '#C9707F');
      mouth(ctx, cx, cy + R * 0.52, R * 0.8, expr);
      blush(ctx, cx, cy, R, expr, 0.62);
      break;
    }
    case 'koala': {
      for (const s of [-1, 1]) {
        circle(ctx, cx + s * R * 0.9, cy - R * 0.45, R * 0.42, color, lw);
        circle(ctx, cx + s * R * 0.9, cy - R * 0.45, R * 0.24, '#F4F1EC');
      }
      circle(ctx, cx, cy, R, color, lw);
      eyes(ctx, cx, cy, R, expr, 0.42, -0.1);
      ellipse(ctx, cx, cy + R * 0.18, R * 0.16, R * 0.22, 0, '#3A3F4B');
      mouth(ctx, cx, cy + R * 0.48, R * 0.8, expr);
      blush(ctx, cx, cy, R, expr, 0.62);
      break;
    }
    case 'hamster': {
      for (const s of [-1, 1]) circle(ctx, cx + s * R * 0.66, cy - R * 0.78, R * 0.22, shade(color, -0.1), lw);
      circle(ctx, cx, cy, R, color, lw);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R - lw / 2, 0, Math.PI * 2);
      ctx.clip();
      ellipse(ctx, cx, cy + R * 0.62, R * 0.95, R * 0.6, 0, '#FFF6E6');
      ctx.restore();
      eyes(ctx, cx, cy, R, expr, 0.42, -0.12);
      ellipse(ctx, cx, cy + R * 0.1, R * 0.07, R * 0.05, 0, '#F08AA0');
      mouth(ctx, cx, cy + R * 0.22, R * 0.9, expr);
      blush(ctx, cx, cy, R, expr, 0.6);
      break;
    }
    case 'duck':
    default: {
      circle(ctx, cx, cy, R, color, lw);
      ctx.strokeStyle = INK;
      ctx.lineWidth = lw;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.05, cy - R * 0.96);
      ctx.quadraticCurveTo(cx - R * 0.15, cy - R * 1.32, cx + R * 0.12, cy - R * 1.24);
      ctx.quadraticCurveTo(cx - R * 0.02, cy - R * 1.12, cx + R * 0.08, cy - R * 0.96);
      ctx.fill();
      ctx.stroke();
      eyes(ctx, cx, cy, R, expr, 0.38, -0.12);
      ellipse(ctx, cx, cy + R * 0.26, R * 0.34, R * 0.15, 0, '#FFA94D', lw * 0.8);
      ctx.strokeStyle = rgba(INK, 0.5);
      ctx.lineWidth = lw * 0.6;
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.28, cy + R * 0.27);
      ctx.lineTo(cx + R * 0.28, cy + R * 0.27);
      ctx.stroke();
      blush(ctx, cx, cy, R, expr, 0.6);
    }
  }
  moodMarks(ctx, cx, cy, R, expr);
  ctx.restore();
}

const urlCache = new Map();
export function avatarURL(species, color, expr = 'idle', size = 112) {
  const key = `${species}|${color}|${expr}|${size}`;
  if (urlCache.has(key)) return urlCache.get(key);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  drawAvatar(c.getContext('2d'), species, color, expr, size);
  const url = c.toDataURL();
  urlCache.set(key, url);
  return url;
}

// ---------------------------------------------------------------- top-down head (inside open vehicles)

export function drawHeadTop(ctx, species, color, x, y, r, mood = 'idle', t = 0, silhouette = false, collar = null) {
  const lw = silhouette ? 0 : 2.4;
  const dark = shade(color, -0.25);
  const bob = silhouette ? 0 : Math.sin(t * (mood === 'happy' || mood === 'wow' ? 9 : 2.2)) * (mood === 'happy' || mood === 'wow' ? 2.2 : 0.8);
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.lineJoin = 'round';
  if (collar) circle(ctx, 0, r * 0.55, r * 0.95, collar, lw);
  const ear = (fill) => fill;
  switch (species) {
    case 'cat':
    case 'fox':
      for (const s of [-1, 1]) {
        tri(ctx, [s * r * 0.98, -r * 0.2, s * r * 0.82, -r * (species === 'fox' ? 1.28 : 1.12), s * r * 0.2, -r * 0.82], ear(color), lw);
      }
      break;
    case 'dog':
      for (const s of [-1, 1]) ellipse(ctx, s * r * 0.92, r * 0.05, r * 0.28, r * 0.55, s * -0.3, dark, lw);
      break;
    case 'bear':
    case 'hamster':
      for (const s of [-1, 1]) circle(ctx, s * r * 0.74, -r * 0.7, r * 0.3, species === 'hamster' ? dark : color, lw);
      break;
    case 'panda':
      for (const s of [-1, 1]) circle(ctx, s * r * 0.74, -r * 0.7, r * 0.3, '#2F3440', lw);
      break;
    case 'koala':
      for (const s of [-1, 1]) circle(ctx, s * r * 0.92, -r * 0.38, r * 0.42, color, lw);
      break;
    case 'rabbit':
      for (const s of [-1, 1]) ellipse(ctx, s * r * 0.36, r * 0.95, r * 0.22, r * 0.66, s * -0.15, color, lw);
      break;
    case 'pig':
      for (const s of [-1, 1]) tri(ctx, [s * r * 0.86, -r * 0.3, s * r * 0.98, -r * 1.0, s * r * 0.3, -r * 0.84], color, lw);
      break;
    case 'frog':
      for (const s of [-1, 1]) circle(ctx, s * r * 0.5, -r * 0.7, r * 0.34, color, lw);
      break;
    default:
      break;
  }
  const headColor = species === 'panda' ? '#F7F5F0' : species === 'penguin' ? '#2F3A4A' : color;
  circle(ctx, 0, 0, r, silhouette ? color : headColor, lw);
  if (silhouette) {
    ctx.restore();
    return;
  }
  if (species === 'duck') ellipse(ctx, 0, -r * 0.98, r * 0.32, r * 0.2, 0, '#FFA94D', lw * 0.8);
  if (species === 'penguin') ellipse(ctx, 0, -r * 0.45, r * 0.6, r * 0.45, 0, '#FFFFFF');
  if (species === 'frog') for (const s of [-1, 1]) circle(ctx, s * r * 0.5, -r * 0.74, r * 0.16, INK);
  // face peeking forward
  const happy = mood === 'happy' || mood === 'wow';
  if (species !== 'frog') {
    for (const s of [-1, 1]) {
      if (happy) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = species === 'panda' ? INK : INK;
        ctx.beginPath();
        ctx.arc(s * r * 0.36, -r * 0.48, r * 0.12, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      } else {
        circle(ctx, s * r * 0.36, -r * 0.52, r * 0.11, INK);
      }
    }
  }
  if (species !== 'duck' && species !== 'penguin') ellipse(ctx, 0, -r * 0.82, r * 0.14, r * 0.09, 0, species === 'pig' ? '#E88AA0' : INK);
  for (const s of [-1, 1]) ellipse(ctx, s * r * 0.58, -r * 0.3, r * 0.14, r * 0.08, 0, BLUSH);
  // a highlight so the head reads as round from above
  ellipse(ctx, -r * 0.3, -r * 0.05, r * 0.3, r * 0.22, -0.5, 'rgba(255,255,255,0.28)');
  if (mood === 'wow') {
    star(ctx, r * 1.05, -r * 0.9, r * 0.3, '#FFD35C');
    star(ctx, -r * 1.1, -r * 0.6, r * 0.22, '#FFD35C');
  }
  ctx.restore();
}
