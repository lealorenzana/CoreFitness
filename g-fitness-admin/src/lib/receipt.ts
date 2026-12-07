/**
 * One receipt, three ways out: on screen (`ReceiptPaper`), printed (the same
 * paper, portalled so `body.receipt-open` hides the dashboard), and as a PNG
 * drawn here on a canvas — no library, and no screenshot of the DOM, so the
 * image is the receipt and nothing else. Payments and the shop both build a
 * `ReceiptDoc`; neither draws its own.
 *
 * Every line comes from the caller's data. A line with no value is left off —
 * a receipt never prints a placeholder where a fact should be.
 */
export interface ReceiptLine { label: string; value: string }
export interface ReceiptItem { name: string; qty: number; unit: number }
export interface ReceiptDoc {
  gymName: string;
  /** Address, phone, email — whatever Settings has. */
  gymLines: string[];
  logoUrl?: string | null;
  title: string;            // "Official receipt", "Sales receipt"
  number: string;           // invoice / sale number
  date: string;             // already formatted
  status?: { text: string; tone: 'done' | 'waiting' | 'void' } | null;
  /** Who paid / for what. */
  lines: ReceiptLine[];
  items?: ReceiptItem[];
  total: number;
  /** Cash handed over and change, when the desk entered them. */
  tendered?: number | null;
  footer: string[];
  /** The member's signature (0310): pad strokes as SVG path data, drawn in ink above the footer. */
  signature?: { width: number; height: number; paths: string[]; signedAt: string } | null;
  /** A member's payment, where signing is optional: an unsigned one shows the space and says "Not signed yet",
   *  as the member app does. Left out (shop, the gym's own bills) there is no signature space at all. */
  signable?: boolean;
}

export const peso = (n: number) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const W = 720;            // px at 1x; drawn at 2x for a sharp image
const PAD = 48;

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > max && line) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

async function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
    window.setTimeout(() => resolve(null), 4000);
  });
}

/** The logo without a solid backdrop: a JPG logo carries its own square, which reads as a black box on white
 *  paper. Clears the colour touching the edges, only when the whole border is that one colour. */
export async function logoCutout(url: string): Promise<HTMLCanvasElement | null> {
  const img = await loadImage(url);
  if (!img || !img.naturalWidth) return null;
  const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  let data: ImageData;
  try { data = ctx.getImageData(0, 0, w, h); } catch { return null; } // served without CORS
  const px = data.data;
  const near = (i: number, r: number, g: number, b: number, tol: number) =>
    Math.abs(px[i] - r) + Math.abs(px[i + 1] - g) + Math.abs(px[i + 2] - b) <= tol;
  const [r, g, b, a] = [px[0], px[1], px[2], px[3]];
  if (a < 250) return c; // already transparent
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  if (border.filter((p) => near(p * 4, r, g, b, 60)).length < border.length * 0.9) return c; // no plain backdrop
  const seen = new Uint8Array(w * h);
  const stack = border.filter((p) => near(p * 4, r, g, b, 60));
  while (stack.length) {
    const p = stack.pop()!;
    if (seen[p]) continue;
    seen[p] = 1;
    if (!near(p * 4, r, g, b, 60)) continue;
    px[p * 4 + 3] = 0;
    const x = p % w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

/** Lays the receipt out twice: once to measure, once to draw. */
export async function receiptPng(doc: ReceiptDoc): Promise<Blob> {
  const logo = doc.logoUrl ? await logoCutout(doc.logoUrl) : null;
  const font = (w: number, s: number) => `${w} ${s}px Inter, "Segoe UI", system-ui, sans-serif`;
  const scratch = document.createElement('canvas').getContext('2d')!;

  const paint = (ctx: CanvasRenderingContext2D, draw: boolean): number => {
    let y = PAD;
    const text = (t: string, x: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left') => {
      ctx.font = font(weight, size); ctx.fillStyle = color; ctx.textAlign = align;
      if (draw) ctx.fillText(t, x, y);
    };
    const rule = (dashed = false) => {
      if (draw) {
        ctx.strokeStyle = '#D1D5DB'; ctx.lineWidth = 1; ctx.setLineDash(dashed ? [6, 6] : []);
        ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke(); ctx.setLineDash([]);
      }
    };

    if (logo) {
      if (draw) ctx.drawImage(logo, W / 2 - 28, y, 56, 56);
      y += 72;
    }
    y += 22; text(doc.gymName, W / 2, 26, 800, '#111827', 'center');
    ctx.font = font(400, 14);
    for (const l of doc.gymLines) for (const part of wrap(ctx, l, W - PAD * 2)) { y += 22; text(part, W / 2, 14, 400, '#4B5563', 'center'); }
    y += 26; rule();
    y += 34; text(doc.title.toUpperCase(), PAD, 13, 700, '#6B7280');
    text(doc.date, W - PAD, 14, 500, '#374151', 'right');
    y += 28; text(doc.number, PAD, 20, 700, '#111827');
    if (doc.status) {
      const color = doc.status.tone === 'done' ? (getComputedStyle(document.documentElement).getPropertyValue('--color-primary-800').trim() || '#5B21B6') : doc.status.tone === 'void' ? '#6B7280' : '#92400E';
      text(doc.status.text.toUpperCase(), W - PAD, 13, 700, color, 'right');
    }
    y += 22; rule(true);
    for (const l of doc.lines) {
      y += 30; text(l.label, PAD, 15, 400, '#6B7280');
      ctx.font = font(600, 15);
      const lines = wrap(ctx, l.value, W - PAD * 2 - 200);
      lines.forEach((part, i) => { if (i) y += 22; text(part, W - PAD, 15, 600, '#111827', 'right'); });
    }
    if (doc.items?.length) {
      y += 22; rule(true);
      for (const it of doc.items) {
        y += 30; text(`${it.qty} × ${it.name}`, PAD, 15, 500, '#111827');
        text(peso(it.qty * it.unit), W - PAD, 15, 600, '#111827', 'right');
        if (it.qty > 1) { y += 20; text(`${peso(it.unit)} each`, PAD, 13, 400, '#6B7280'); }
      }
    }
    y += 24; rule();
    y += 42; text('Total', PAD, 18, 700, '#111827');
    text(peso(doc.total), W - PAD, 30, 800, '#111827', 'right');
    if (doc.tendered != null && doc.tendered >= doc.total) {
      y += 30; text('Cash received', PAD, 15, 400, '#6B7280'); text(peso(doc.tendered), W - PAD, 15, 600, '#111827', 'right');
      y += 26; text('Change', PAD, 15, 400, '#6B7280'); text(peso(doc.tendered - doc.total), W - PAD, 15, 600, '#111827', 'right');
    }
    if (doc.signature) {
      const sg = doc.signature, boxH = 110, k = Math.min((W - PAD * 2) / sg.width, boxH / sg.height);
      y += 34; text('Customer signature', PAD, 13, 700, '#6B7280');
      if (draw) {
        ctx.save(); ctx.translate(W / 2 - (sg.width * k) / 2, y + 10); ctx.scale(k, k); ctx.fillStyle = '#111827';
        for (const d of sg.paths) ctx.fill(new Path2D(d));
        ctx.restore();
      }
      y += boxH + 18; rule();
      y += 22; text(`Signed ${new Date(sg.signedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`, PAD, 13, 500, '#374151');
    } else if (doc.signable) {
      y += 34; text('Customer signature', PAD, 13, 700, '#6B7280');
      y += 70; text('Not signed yet', W / 2, 14, 500, '#9CA3AF', 'center');
      y += 26; rule();
    }
    y += 26; rule(true);
    ctx.font = font(400, 14);
    for (const f of doc.footer) for (const part of wrap(ctx, f, W - PAD * 2)) { y += 24; text(part, W / 2, 14, 400, '#4B5563', 'center'); }
    return y + PAD;
  };

  const height = paint(scratch, false);
  const canvas = document.createElement('canvas');
  canvas.width = W * 2; canvas.height = Math.ceil(height * 2);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, height);
  ctx.textBaseline = 'alphabetic';
  try { paint(ctx, true); } catch { /* a tainted logo: draw again without it */ }
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the image.'))), 'image/png');
    } catch (e) {
      // A logo served without CORS taints the canvas; the receipt is the facts, so drop the logo.
      if (doc.logoUrl) void receiptPng({ ...doc, logoUrl: null }).then(resolve, reject);
      else reject(e);
    }
  });
}

export async function downloadReceiptPng(doc: ReceiptDoc, filename: string): Promise<void> {
  const blob = await receiptPng(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
