// Coordinates follow the café artwork (1536 × 1024). Two source pixels
// to a canvas pixel keeps the steam and highlights on a crisp grid.
const cups = [[166, 878], [1382, 934], [1416, 664], [870, 430], [934, 430]];
const highlights = [[620, 268], [396, 450], [1088, 400], [112, 250], [964, 596], [1280, 164]];
const snap = n => 4 * Math.round(n / 4);

function steam(ctx, x, y, t) {
  ctx.fillStyle = '#fffdee';
  for (let i = 0; i < 18; i++) {
    const phase = i * 0.5 - t * 2;
    const drift = Math.sin(phase) * (4 + i * 0.4);
    ctx.globalAlpha = (0.64 + 0.2 * Math.sin(phase / 2)) * Math.sin(i * Math.PI / 18);
    ctx.fillRect(snap(x + drift), y - i * 4, 8, 4);
  }
}

function sunlight(ctx, t) {
  ctx.fillStyle = '#fffac8';
  for (let i = 0; i < 34; i++) {
    const age = (i * 0.618 + t / 9) % 1;
    const x = i * 71 % 520 + age * 86;
    const y = i * 93 % 850 - age * 92 + Math.sin(t + i) * 10;
    ctx.globalAlpha = 0.95 * Math.sin(age * Math.PI);
    const size = i % 4 ? 4 : 6;
    ctx.fillRect(snap(x), snap(y), size, size);
  }
  highlights.forEach(([x, y], i) => {
    const age = (t + i * 1.7) % 10;
    if (age > 1) return;
    ctx.globalAlpha = Math.sin(Math.PI * age);
    const size = snap(ctx.globalAlpha * 16);
    ctx.fillRect(x - size, y - 2, size * 2, 4);
    ctx.fillRect(x - 2, y - size, 4, size * 2);
    ctx.fillRect(x - 4, y - 4, 8, 8);
  });
}

function catNap(ctx, t) {
  for (let i = 0; i < 3; i++) {
    const age = (t + 9 - i * 0.85) % 8;
    if (age > 2.5) continue;
    const x = snap(182 + age * 13 + 5 * Math.sin(age * 4));
    const y = snap(586 - age * 34);
    ctx.globalAlpha = Math.sin(age * Math.PI / 2.5);
    for (const border of [4, 0]) {
      ctx.fillStyle = border ? '#462438' : '#fffcca';
      for (let row = 0; row < 5; row++) {
        const edge = row === 0 || row === 4;
        const left = edge ? x : x + (4 - row) * 4;
        const width = edge ? 20 : 4;
        ctx.fillRect(left - border, y + row * 4 - border, width + border * 2, 4 + border * 2);
      }
    }
  }
}

function blink(ctx) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fcc998';
  ctx.fillRect(700, 330, 16, 14);
  ctx.fillRect(704, 344, 12, 10);
  ctx.fillRect(742, 330, 16, 26);
  ctx.fillRect(758, 334, 4, 14);
  ctx.fillRect(762, 338, 4, 10);
  ctx.fillStyle = '#240f1e';
  for (const x of [702, 744]) {
    ctx.fillRect(x, 346, 4, 4);
    ctx.fillRect(x + 2, 342, 10, 4);
    ctx.fillRect(x + 10, 346, 4, 4);
  }
}

export function initAmbience(canvas) {
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.scale(0.5, 0.5);
  let enabled = true;
  let timer;

  function draw() {
    const t = performance.now() / 1000;
    ctx.clearRect(0, 0, 1536, 1024);
    sunlight(ctx, t);
    cups.forEach(([x, y], i) => steam(ctx, x, y, t * (1 + i * 0.04) + i * 0.7));
    catNap(ctx, t);
    if ((t + 2) % 6.5 < 0.26) blink(ctx);
  }

  function sync() {
    clearInterval(timer);
    if (enabled && !document.hidden) {
      draw();
      timer = setInterval(draw, 80);
    } else {
      ctx.clearRect(0, 0, 1536, 1024);
    }
  }

  document.addEventListener('visibilitychange', sync);
  sync();
  return on => {
    enabled = on;
    sync();
  };
}
