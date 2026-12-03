/* ============================================================
   Dear Self — dependency-free SVG charts
   ============================================================ */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const shortNum = (v) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
  if (Math.abs(n) >= 100000) return `${Math.round(n / 1000)}k`;
  if (Math.abs(n) >= 1000) return `${Math.round(n / 100) / 10}k`;
  return String(Math.round(n));
};

const wrap = (inner, w, h, label = 'Chart') =>
  `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;

export function barChart(data, opts = {}) {
  const { height = 172, color = 'var(--accent)', format = (v) => v, label = 'Bar chart', maxOverride } = opts;
  if (!data || !data.length) return `<div class="chart-empty">No data yet</div>`;
  if (data.every((d) => !Number(d.value))) return `<div class="chart-empty">No data in this range yet</div>`;
  const W = 640;
  const H = height;
  const left = 34;
  const right = 8;
  const top = 20;
  const bottom = 24;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const max = Math.max(maxOverride || 0, ...data.map((d) => Number(d.value) || 0), 1);
  const niceMax = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const step = plotW / data.length;
  const barW = Math.min(44, step * 0.52);

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const y = top + (plotH / 4) * i;
    grid += `<line class="grid-line" x1="${left}" x2="${W - right}" y1="${y}" y2="${y}" ${i === 4 ? '' : 'stroke-dasharray="3 4"'} />`;
  }

  const ticks = [0, 2, 4].map((i) => {
    const y = top + (plotH / 4) * i;
    return `<text x="${left - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end">${shortNum(niceMax - (niceMax / 4) * i)}</text>`;
  }).join('');

  const bars = data.map((d, i) => {
    const v = Number(d.value) || 0;
    const bh = Math.max(v > 0 ? 2 : 0, (v / niceMax) * plotH);
    const x = left + i * step + (step - barW) / 2;
    const y = top + plotH - bh;
    const fill = d.color || color;
    const showValue = data.length <= 10;
    return `<g>
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="3" fill="${fill}" opacity="${d.faded ? 0.35 : 0.92}">
        <title>${esc(d.label)}: ${esc(format(v))}</title>
      </rect>
      ${showValue && v > 0 ? `<text class="chart-value" x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle">${esc(format(v))}</text>` : ''}
      <text x="${(x + barW / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(d.label)}</text>
    </g>`;
  }).join('');

  return wrap(grid + ticks + bars, W, H, label);
}

export function lineChart(data, opts = {}) {
  const { height = 172, color = 'var(--accent)', format = (v) => v, area = true, label = 'Line chart', suffix = '' } = opts;
  if (!data || !data.length) return `<div class="chart-empty">No data yet</div>`;
  if (data.every((d) => !Number(d.value))) return `<div class="chart-empty">No data in this range yet</div>`;
  const W = 640;
  const H = height;
  const left = 36;
  const right = 10;
  const top = 18;
  const bottom = 24;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const values = data.map((d) => Number(d.value) || 0);
  const max = Math.max(...values, 1);
  const niceMax = max <= 10 ? 10 : Math.ceil(max / 10) * 10;
  const points = data.map((d, i) => {
    const x = left + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
    const y = top + plotH - ((Number(d.value) || 0) / niceMax) * plotH;
    return { x, y, v: Number(d.value) || 0, label: d.label };
  });

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const y = top + (plotH / 4) * i;
    grid += `<line class="grid-line" x1="${left}" x2="${W - right}" y1="${y}" y2="${y}" ${i === 4 ? '' : 'stroke-dasharray="3 4"'} />`;
  }

  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `M ${points[0].x.toFixed(1)} ${(top + plotH).toFixed(1)} L ${line.replace(/ /g, ' L ')} L ${points[points.length - 1].x.toFixed(1)} ${(top + plotH).toFixed(1)} Z`;
  const dots = points.map((p, i) =>
    `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${i === points.length - 1 ? 3.4 : 2.2}" fill="${color}" stroke="var(--surface)" stroke-width="1.5"><title>${esc(p.label)}: ${esc(format(p.v))}${suffix}</title></circle>`
  ).join('');
  const labels = points.map((p, i) => {
    const skip = data.length > 9 && i % 2 !== 0 && i !== points.length - 1;
    return skip ? '' : `<text x="${p.x.toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(p.label)}</text>`;
  }).join('');

  const pctAxis = String(suffix).trim() === '%';
  const ticks = [0, 2, 4].map((i) => {
    const y = top + (plotH / 4) * i;
    return `<text x="${left - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end">${shortNum(niceMax - (niceMax / 4) * i)}${pctAxis ? '%' : ''}</text>`;
  }).join('');
  const fill = area ? `<path d="${areaPath}" fill="${color}" opacity="0.09" />` : '';
  return wrap(grid + ticks + fill + `<polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />` + dots + labels, W, H, label);
}

export function groupedBars(rows, series, opts = {}) {
  const { height = 186, format = (v) => v, label = 'Grouped bar chart' } = opts;
  if (!rows || !rows.length) return `<div class="chart-empty">No data yet</div>`;
  const W = 640;
  const H = height;
  const left = 38;
  const right = 10;
  const top = 20;
  const bottom = 24;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const rawMax = Math.max(0, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0)));
  let niceMax = 1000;
  if (rawMax > 0) {
    const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const norm = rawMax / mag;
    let step;
    if (norm <= 1.5) step = 0.5 * mag;
    else if (norm <= 3) step = 1 * mag;
    else if (norm <= 7) step = 2 * mag;
    else step = 5 * mag;
    niceMax = Math.ceil(rawMax / step) * step || 1000;
  }
  const groupW = plotW / rows.length;
  const barW = Math.max(6, Math.min(rows.length <= 2 ? 34 : 26, (groupW - (rows.length > 8 ? 8 : 16)) / series.length));

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const y = top + (plotH / 4) * i;
    grid += `<line class="grid-line" x1="${left}" x2="${W - right}" y1="${y}" y2="${y}" ${i === 4 ? '' : 'stroke-dasharray="3 4"'} />`;
  }

  const bars = rows.map((r, i) => {
    const gx = left + i * groupW;
    const groupCenter = gx + groupW / 2;
    const inner = series.map((s, j) => {
      const v = Number(r[s.key]) || 0;
      const bh = Math.max(v > 0 ? 2 : 0, (v / niceMax) * plotH);
      const x = groupCenter - (barW * series.length + 4) / 2 + j * (barW + 4);
      const y = top + plotH - bh;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="3" fill="${s.color}" opacity="0.92"><title>${esc(r.label)} ${esc(s.name)}: ${esc(format(v))}</title></rect>`;
    }).join('');
    return `<g>${inner}<text x="${groupCenter.toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(r.label)}</text></g>`;
  }).join('');

  const ticks = [0, 2, 4].map((i) => {
    const y = top + (plotH / 4) * i;
    return `<text x="${left - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end">${shortNum(niceMax - (niceMax / 4) * i)}</text>`;
  }).join('');

  return wrap(grid + ticks + bars, W, H, label);
}

export function donutChart(slices, opts = {}) {
  const { size = 136, thickness = 16, centerTop = '', centerSub = '', label = 'Donut chart' } = opts;
  const total = slices.reduce((a, s) => a + (Number(s.value) || 0), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2;

  const sized = (svg) => svg.replace('class="chart"', `class="chart" style="width:${size}px;height:${size}px"`);

  if (!total) {
    return sized(wrap(`<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${thickness}"/><text x="${cx}" y="${cx + 4}" text-anchor="middle" fill="var(--faint)" font-size="11">No data</text>`, size, size, label));
  }

  let offset = 0;
  const arcs = slices.map((s) => {
    const value = Number(s.value) || 0;
    const len = (value / total) * c;
    const seg = `<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${s.color}" stroke-width="${thickness}" stroke-dasharray="${Math.max(0, len - 1.5).toFixed(2)} ${(c - Math.max(0, len - 1.5)).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cx})"><title>${esc(s.name)}: ${esc(s.value)}</title></circle>`;
    offset += len;
    return seg;
  }).join('');

  return sized(wrap(
    `<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${thickness}"/>` +
    arcs +
    (centerTop ? `<text x="${cx}" y="${cx + (centerSub ? -1 : 4)}" text-anchor="middle" fill="var(--ink)" font-size="15" font-weight="600">${esc(centerTop)}</text>` : '') +
    (centerSub ? `<text x="${cx}" y="${cx + 15}" text-anchor="middle" fill="var(--faint)" font-size="10">${esc(centerSub)}</text>` : ''),
    size, size, label
  ));
}

export function sparkline(values, opts = {}) {
  const { width = 96, height = 28, color = 'var(--accent)' } = opts;
  if (!values || values.length < 2) return '';
  const max = Math.max(...values, 1);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (width - 4) + 2;
    const y = height - 3 - ((v - min) / span) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
