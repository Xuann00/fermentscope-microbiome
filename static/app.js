const state = { abundance: '', metadata: '', result: null };
const $ = (id) => document.getElementById(id);

function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}

async function readFile(input, nameTarget) {
  const file = input.files[0];
  if (!file) return '';
  $(nameTarget).textContent = file.name;
  return file.text();
}

async function analyze() {
  if (!state.abundance.trim()) return;
  setStatus('正在计算多样性与样品距离…');
  $('analyzeButton').disabled = true;
  try {
    const response = await fetch('/api/analyze', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(state) });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || '分析失败');
    state.result = result;
    render(result);
    setStatus('分析完成 · 数据仅在本机处理');
  } catch (error) {
    setStatus(error.message, true);
  } finally { $('analyzeButton').disabled = false; }
}

async function loadDemo() {
  setStatus('正在载入示例数据…');
  try {
    const response = await fetch('/api/demo');
    const result = await response.json();
    if (result.error) throw new Error(result.error);
    state.result = result;
    render(result);
    $('abundanceName').textContent = '内置示例：酸奶与泡菜';
    $('metadataName').textContent = '内置样品信息';
    $('analyzeButton').disabled = false;
    setStatus('示例数据已载入');
  } catch (error) { setStatus(error.message, true); }
}

function render(result) {
  $('results').classList.remove('hidden');
  $('groupBadge').textContent = result.summary.groups.join('  ·  ');
  $('metricGrid').innerHTML = [['样品数量', result.summary.sample_count], ['微生物条目', result.summary.microbe_count], ['分组数量', result.summary.groups.length], ['最高平均丰度', `${result.top_taxa[0].mean_relative.toFixed(1)}%`]].map(([label, value]) => `<div class="metric"><div class="metric-label">${label}</div><div class="metric-value">${value}</div></div>`).join('');
  renderAbundance(result); renderDiversity(result); renderPcoa(result); renderTable(result);
}

function renderAbundance(result) {
  const max = result.top_taxa[0]?.mean_relative || 1;
  $('abundanceChart').innerHTML = result.top_taxa.map(item => `<div class="bar-row"><div class="bar-label" title="${item.microbe}">${item.microbe}</div><div class="bar-track"><div class="bar-fill" style="width:${item.mean_relative / max * 100}%"></div></div><div class="bar-value">${item.mean_relative.toFixed(1)}%</div></div>`).join('');
}

function renderDiversity(result) {
  const max = Math.max(...result.sample_stats.map(item => item.shannon), 1);
  $('diversityChart').innerHTML = result.sample_stats.map(item => `<div class="column-item"><span class="column-value">${item.shannon.toFixed(2)}</span><div class="column-bar" style="height:${item.shannon / max * 82}%"></div><span class="column-label" title="${item.sample}">${item.sample}</span></div>`).join('');
}

function renderPcoa(result) {
  const points = result.pcoa.points;
  const xs = points.map(item => item.x), ys = points.map(item => item.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
  const colors = {};
  result.summary.groups.forEach((group, i) => colors[group] = ['#477b8d','#e28d4c','#1e6257','#9b6da8'][i % 4]);
  $('pcoaChart').innerHTML = points.map(point => { const left = 8 + (point.x - minX) / spanX * 84; const top = 9 + (1 - (point.y - minY) / spanY) * 78; return `<span class="point" style="left:${left}%;top:${top}%;background:${colors[point.group]}" title="${point.sample} · ${point.group}"></span><span class="point-label" style="left:${left}%;top:${top}%;">${point.sample}</span>`; }).join('') + `<div class="legend">${Object.entries(colors).map(([group, color]) => `<span><i class="legend-dot" style="background:${color}"></i>${group}</span>`).join('')}</div>`;
  $('pcoaAxis').textContent = `PCoA · Axis 1 ${result.pcoa.explained[0].toFixed(1)}% / Axis 2 ${result.pcoa.explained[1].toFixed(1)}%`;
}

function renderTable(result) {
  $('sampleTable').innerHTML = `<table class="sample-table"><thead><tr><th>样品</th><th>分组</th><th>Shannon</th><th>Taxa</th></tr></thead><tbody>${result.sample_stats.map(item => `<tr><td>${item.sample}</td><td>${item.group}</td><td>${item.shannon.toFixed(2)}</td><td>${item.observed_taxa}</td></tr>`).join('')}</tbody></table>`;
}

$('abundanceFile').addEventListener('change', async (event) => { state.abundance = await readFile(event.target, 'abundanceName'); $('analyzeButton').disabled = !state.abundance; setStatus('丰度表已载入，可以开始分析'); });
$('metadataFile').addEventListener('change', async (event) => { state.metadata = await readFile(event.target, 'metadataName'); setStatus('样品信息表已载入'); });
$('analyzeButton').addEventListener('click', analyze);
$('demoButton').addEventListener('click', loadDemo);
loadDemo();
