import type OlMap from 'ol/Map';
import type VectorLayer from 'ol/layer/Vector';
import type { FeatureLike } from 'ol/Feature';
import type Geometry from 'ol/geom/Geometry';
import type SimpleGeometry from 'ol/geom/SimpleGeometry';
import type Style from 'ol/style/Style';
import type Fill from 'ol/style/Fill';
import type Stroke from 'ol/style/Stroke';
import type Text from 'ol/style/Text';
import CircleStyle from 'ol/style/Circle';
import Icon from 'ol/style/Icon';
import { getCenter } from 'ol/extent';

/**
 * Disegna i livelli vettoriali della mappa come SVG (linee, aree, scritte vere), con gli stessi stili
 * che si vedono a schermo. Le coordinate SVG sono i pixel della mappa così come è inquadrata ora.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => (Math.round(v * 100) / 100).toString();

type Px = (c: number[]) => [number, number];

function colorOf(c: unknown): string | null {
  if (c == null) return null;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.length === 4 ? `rgba(${c[0]},${c[1]},${c[2]},${c[3]})` : `rgb(${c[0]},${c[1]},${c[2]})`;
  return null;
}

function fillAttr(f: Fill | null | undefined): string {
  const c = f ? colorOf(f.getColor()) : null;
  return c ? `fill="${c}"` : 'fill="none"';
}

function strokeAttr(s: Stroke | null | undefined, scale = 1): string {
  if (!s) return 'stroke="none"';
  const c = colorOf(s.getColor());
  if (!c) return 'stroke="none"';
  const w = (s.getWidth() ?? 1) * scale;
  const dash = s.getLineDash();
  return [
    `stroke="${c}"`,
    `stroke-width="${n(w)}"`,
    `stroke-linecap="${s.getLineCap() ?? 'round'}"`,
    `stroke-linejoin="${s.getLineJoin() ?? 'round'}"`,
    dash?.length ? `stroke-dasharray="${dash.map((d) => n(d * scale)).join(' ')}"` : '',
  ].join(' ');
}

function ringPath(ring: number[][], px: Px, close: boolean): string {
  return ring.map((c, i) => `${i ? 'L' : 'M'}${px(c).map(n).join(' ')}`).join('') + (close ? 'Z' : '');
}

/** Font CSS di OpenLayers ("bold 15px sans-serif") → attributi SVG. */
const fontCache = new Map<string, { family: string; size: number; weight: string; style: string }>();
function parseFont(font: string) {
  let f = fontCache.get(font);
  if (!f) {
    const el = document.createElement('span');
    el.style.font = font;
    f = { family: el.style.fontFamily || 'sans-serif', size: parseFloat(el.style.fontSize) || 10, weight: el.style.fontWeight || 'normal', style: el.style.fontStyle || 'normal' };
    fontCache.set(font, f);
  }
  return f;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measure(font: string, text: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 8;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

function textSvg(t: Text, x: number, y: number): string {
  const raw = t.getText();
  const text = Array.isArray(raw) ? raw.filter((_, i) => i % 2 === 0).join('') : raw;
  if (!text) return '';
  const font = t.getFont() ?? '10px sans-serif';
  const f = parseFont(font);
  const lines = String(text).split('\n');
  const lineH = f.size * 1.2;
  const widths = lines.map((l) => measure(font, l));
  const w = Math.max(...widths);
  const h = lineH * lines.length;
  const align = t.getTextAlign() ?? 'center';
  const baseline = t.getTextBaseline() ?? 'middle';
  // Riquadro del testo rispetto al punto di ancoraggio (come OpenLayers).
  const left = align === 'left' || align === 'start' ? 0 : align === 'right' || align === 'end' ? -w : -w / 2;
  const top = baseline === 'top' || baseline === 'hanging' ? 0 : baseline === 'bottom' || baseline === 'alphabetic' || baseline === 'ideographic' ? -h : -h / 2;
  const anchor = align === 'left' || align === 'start' ? 'start' : align === 'right' || align === 'end' ? 'end' : 'middle';
  const tx = align === 'left' || align === 'start' ? left : align === 'right' || align === 'end' ? left + w : left + w / 2;
  const sc = t.getScale();
  const scale = Array.isArray(sc) ? sc[0] : (sc ?? 1);
  const rot = ((t.getRotation() ?? 0) * 180) / Math.PI;
  const pad = t.getPadding() ?? [0, 0, 0, 0];
  const out: string[] = [];
  const bgF = t.getBackgroundFill();
  const bgS = t.getBackgroundStroke();
  if (bgF || bgS) {
    out.push(`<rect x="${n(left - pad[3])}" y="${n(top - pad[0])}" width="${n(w + pad[1] + pad[3])}" height="${n(h + pad[0] + pad[2])}" ${fillAttr(bgF)} ${strokeAttr(bgS)}/>`);
  }
  const fontAttrs = `font-family="${esc(f.family)}" font-size="${n(f.size)}" font-weight="${f.weight}" font-style="${f.style}" text-anchor="${anchor}"`;
  const tspans = lines.map((l, i) => `<tspan x="${n(tx)}" y="${n(top + lineH * (i + 0.5))}" dominant-baseline="central">${esc(l)}</tspan>`).join('');
  const st = t.getStroke();
  if (st && colorOf(st.getColor())) out.push(`<text ${fontAttrs} fill="none" ${strokeAttr(st)}>${tspans}</text>`);
  const fc = colorOf(t.getFill()?.getColor() ?? '#333');
  if (fc) out.push(`<text ${fontAttrs} fill="${fc}">${tspans}</text>`);
  const transform = `translate(${n(x + (t.getOffsetX() ?? 0))} ${n(y + (t.getOffsetY() ?? 0))})${rot ? ` rotate(${n(rot)})` : ''}${scale !== 1 ? ` scale(${n(scale)})` : ''}`;
  return `<g transform="${transform}">${out.join('')}</g>`;
}

function imageSvg(style: Style, x: number, y: number): string {
  const img = style.getImage();
  if (!img) return '';
  const sc = img.getScale();
  const scale = Array.isArray(sc) ? sc[0] : (sc ?? 1);
  if (img instanceof CircleStyle) {
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(img.getRadius() * scale)}" ${fillAttr(img.getFill())} ${strokeAttr(img.getStroke(), scale)}/>`;
  }
  if (img instanceof Icon) {
    const src = img.getSrc();
    const size = img.getSize() ?? (() => {
      const el = img.getImage(1) as HTMLImageElement;
      return [el.naturalWidth || el.width, el.naturalHeight || el.height];
    })();
    if (!src || !size) return '';
    const w = size[0] * scale;
    const h = size[1] * scale;
    const a = img.getAnchor() ?? [size[0] / 2, size[1] / 2];
    return `<image href="${esc(src)}" x="${n(x - a[0] * scale)}" y="${n(y - a[1] * scale)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none"/>`;
  }
  return '';
}

function geometrySvg(geom: Geometry, style: Style, px: Px): string {
  const g = geom as SimpleGeometry;
  const type = g.getType();
  const out: string[] = [];
  const points: number[][] = [];
  const paint = `${fillAttr(style.getFill())} ${strokeAttr(style.getStroke())}`;
  const line = `fill="none" ${strokeAttr(style.getStroke())}`;
  switch (type) {
    case 'Point':
      points.push((g as unknown as { getCoordinates(): number[] }).getCoordinates());
      break;
    case 'MultiPoint':
      points.push(...(g as unknown as { getCoordinates(): number[][] }).getCoordinates());
      break;
    case 'LineString': {
      const c = (g as unknown as { getCoordinates(): number[][] }).getCoordinates();
      if (style.getStroke()) out.push(`<path d="${ringPath(c, px, false)}" ${line}/>`);
      if (style.getText()) points.push(c[Math.floor(c.length / 2)]);
      break;
    }
    case 'MultiLineString': {
      const c = (g as unknown as { getCoordinates(): number[][][] }).getCoordinates();
      if (style.getStroke()) out.push(`<path d="${c.map((l) => ringPath(l, px, false)).join('')}" ${line}/>`);
      break;
    }
    case 'Polygon': {
      const c = (g as unknown as { getCoordinates(): number[][][] }).getCoordinates();
      if (style.getFill() || style.getStroke()) out.push(`<path d="${c.map((r) => ringPath(r, px, true)).join('')}" fill-rule="evenodd" ${paint}/>`);
      if (style.getText()) points.push(getCenter(g.getExtent()));
      break;
    }
    case 'MultiPolygon': {
      const c = (g as unknown as { getCoordinates(): number[][][][] }).getCoordinates();
      if (style.getFill() || style.getStroke()) out.push(`<path d="${c.flatMap((p) => p.map((r) => ringPath(r, px, true))).join('')}" fill-rule="evenodd" ${paint}/>`);
      break;
    }
    case 'Circle': {
      const c = g as unknown as { getCenter(): number[]; getRadius(): number };
      const [cx, cy] = px(c.getCenter());
      const [ex] = px([c.getCenter()[0] + c.getRadius(), c.getCenter()[1]]);
      out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(Math.abs(ex - cx))}" ${paint}/>`);
      break;
    }
  }
  for (const p of points) {
    const [x, y] = px(p);
    out.push(imageSvg(style, x, y));
    const t = style.getText();
    if (t) out.push(textSvg(t, x, y));
  }
  return out.join('');
}

/** SVG (solo contenuto, senza <svg>) dei livelli vettoriali visibili, nell'ordine in cui la mappa li disegna. */
export function vectorLayersSvg(map: OlMap, layers: VectorLayer[]): string {
  const res = map.getView().getResolution() ?? 1;
  const px: Px = (c) => {
    const p = map.getPixelFromCoordinate(c);
    return [p[0], p[1]];
  };
  const parts: string[] = [];
  const sorted = layers.filter((l) => l.getVisible() && l.getOpacity() > 0).sort((a, b) => (a.getZIndex() ?? 0) - (b.getZIndex() ?? 0));
  for (const layer of sorted) {
    const fn = layer.getStyleFunction();
    const source = layer.getSource();
    if (!fn || !source) continue;
    const items: { z: number; i: number; style: Style; feature: FeatureLike }[] = [];
    let i = 0;
    for (const feature of source.getFeatures()) {
      const own = (feature as unknown as { getStyleFunction?: () => typeof fn | undefined }).getStyleFunction?.();
      const r = (own ?? fn)(feature, res);
      const list = !r ? [] : Array.isArray(r) ? r : [r];
      for (const style of list) items.push({ z: style.getZIndex() ?? 0, i: i++, style, feature });
    }
    items.sort((a, b) => a.z - b.z || a.i - b.i);
    const out: string[] = [];
    for (const { style, feature } of items) {
      const geom = style.getGeometryFunction()(feature) as Geometry | undefined;
      if (geom) out.push(geometrySvg(geom, style, px));
    }
    const op = layer.getOpacity();
    parts.push(`<g${op < 1 ? ` opacity="${op}"` : ''}>${out.join('')}</g>`);
  }
  return parts.join('');
}
