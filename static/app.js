const state = { abundance: '', metadata: '', referenceAbundance: '', referenceMetadata: '', referenceDataset: null, result: null, comparison: null };
const $ = (id) => document.getElementById(id);
const escapeHTML = (value) => String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));

function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}

function setActiveNav(target) {
  document.querySelectorAll('.nav-link').forEach((link) => {
    link.classList.toggle('active', link.dataset.target === target);
  });
}

function goTo(target) {
  const section = $(target);
  if (!section) return;
  if (target === 'results-title' && $('results').classList.contains('hidden')) {
    setStatus('先点“看看示例”，或上传一份丰度表');
    setActiveNav('input-title');
    $('input-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  setActiveNav(target);
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function readFile(input, nameTarget) {
  const file = input.files[0];
  if (!file) return '';
  $(nameTarget).textContent = file.name;
  return file.text();
}

async function analyze() {
  if (!state.abundance.trim() || !state.referenceAbundance.trim()) return;
  setStatus('正在把待测批次和参考群落放在一起比较…');
  $('analyzeButton').disabled = true;
  try {
    const [analysisResponse, comparisonResponse] = await Promise.all([
      fetch('/api/analyze', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ abundance: state.abundance, metadata: state.metadata }) }),
      fetch('/api/compare', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ reference_abundance: state.referenceAbundance, reference_metadata: state.referenceMetadata, target_abundance: state.abundance, target_metadata: state.metadata }) })
    ]);
    const result = await analysisResponse.json();
    const comparison = await comparisonResponse.json();
    if (!analysisResponse.ok || !comparisonResponse.ok || result.error || comparison.error) throw new Error(result.error || comparison.error || '分析失败');
    result.dataset = state.referenceDataset; state.result = result; state.comparison = comparison;
    render(result, comparison);
    setStatus('对比完成 · 数据仅在本机处理');
    goTo('results-title');
  } catch (error) {
    setStatus(error.message, true);
  } finally { $('analyzeButton').disabled = false; }
}

async function loadDemo() {
  setStatus('正在载入 MGnify 公开研究数据作为参考…');
  try {
    const response = await fetch('/api/reference/kimchi/raw');
    const data = await response.json(); if (data.error) throw new Error(data.error);
    state.referenceAbundance = data.abundance; state.referenceMetadata = data.metadata; state.referenceDataset = { ...data.dataset, limitation: '单条发酵时间序列，不代表通用正常范围或食品安全阈值。' };
    $('referenceName').textContent = '已载入：MGnify MGYS00000276 · 10 个时间点';
    setStatus(state.abundance ? '参考已就绪，可以开始对比' : '参考已就绪，请再上传待测批次');
    updateAnalyzeState();
  } catch (error) { setStatus(error.message, true); }
}

async function loadTargetDemo() {
  try {
    const response = await fetch('/api/demo-target/raw'); const data = await response.json();
    if (data.error) throw new Error(data.error);
    state.abundance = data.abundance; state.metadata = data.metadata;
    $('abundanceName').textContent = '演示批次：Demo-A（2 个样品）'; $('metadataName').textContent = '演示样品信息';
    setStatus(state.referenceAbundance ? '待测批次已就绪，可以开始对比' : '待测批次已就绪，请先选择参考'); updateAnalyzeState();
  } catch (error) { setStatus(error.message, true); }
}

async function loadLabDemo() {
  try {
    const response = await fetch('/api/reference/lab-demo/raw'); const data = await response.json();
    if (data.error) throw new Error(data.error);
    state.referenceAbundance = data.abundance; state.referenceMetadata = data.metadata;
    state.referenceDataset = { ...data.dataset, limitation: '合成数据仅用于演示三独立批次的相对偏离提醒，不代表真实实验结论。' };
    $('referenceName').textContent = '已载入：合成实验室历史 · 3 个独立批次';
    setStatus(state.abundance ? '实验室演示参考已就绪，可以开始对比' : '实验室演示参考已就绪，请再上传待测批次'); updateAnalyzeState();
  } catch (error) { setStatus(error.message, true); }
}

function updateAnalyzeState() { $('analyzeButton').disabled = !(state.abundance.trim() && state.referenceAbundance.trim()); }

function exportReport() {
  if (!state.result || !state.comparison) return;
  const report = { generated_at: new Date().toISOString(), project: 'FermentScope', reference: state.referenceDataset || { name: '实验室经验参考' }, target_analysis: state.result, comparison: state.comparison };
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' });
  const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `fermentscope-report-${Date.now()}.json`; link.click(); URL.revokeObjectURL(link.href);
}

function render(result, comparison) {
  $('results').classList.remove('hidden');
  $('groupBadge').textContent = result.summary.groups.join(' · ');
  const top = result.top_taxa[0];
  $('insightCard').innerHTML = `这组样品里，<strong>${escapeHTML(top.microbe)}</strong>最常见，平均约占 <strong>${top.mean_relative.toFixed(1)}%</strong>。一共看了 ${result.summary.sample_count} 份样品，下面还可以继续翻翻菌群组成。`;
  $('metricGrid').innerHTML = [['一起看了', `${result.summary.sample_count} 份`], ['发现菌群', `${result.summary.microbe_count} 种`], ['样品分组', `${result.summary.groups.length} 组`], ['最常见菌', top.microbe]].map(([label, value]) => `<div class="metric"><div class="metric-label">${label}</div><div class="metric-value">${escapeHTML(value)}</div></div>`).join('');
  const source = result.dataset;
  if (source) {
    $('sourceNote').classList.remove('hidden');
    $('sourceNote').innerHTML = `<b>参考数据来源</b><span>${escapeHTML(source.source)}${source.paper ? ` · ${escapeHTML(source.paper)}` : ''}</span><small>${source.doi ? `DOI: ${escapeHTML(source.doi)} · ` : ''}${escapeHTML(source.limitation || '')}</small>`;
  } else $('sourceNote').classList.add('hidden');
  if (comparison) renderComparison(comparison);
  renderAbundance(result); renderDiversity(result); renderPcoa(result); renderTable(result);
}

function renderComparison(comparison) {
  $('comparisonPanel').classList.remove('hidden');
  const warningText = comparison.warnings.filter(Boolean).join(' ');
  $('comparisonNote').classList.remove('hidden');
  $('comparisonNote').innerHTML = `<b>参考范围提示</b><span>${escapeHTML(warningText)}</span>`;
  $('comparisonList').innerHTML = comparison.comparisons.map(item => {
    const distance = (item.bray_curtis_to_reference_mean * 100).toFixed(1);
    const largest = item.largest_differences[0];
    return `<div class="comparison-row"><div><b>${escapeHTML(item.sample)} · ${escapeHTML(item.relative_status)}</b><small>Bray-Curtis 距离 ${distance}% · Shannon ${item.shannon.toFixed(2)}</small></div><span class="difference-pill">${largest ? `${escapeHTML(largest.taxon)} ${largest.difference_pp >= 0 ? '+' : ''}${largest.difference_pp.toFixed(1)} pp` : '无明显变化'}</span></div>`;
  }).join('');
}

function renderAbundance(result) {
  const max = result.top_taxa[0]?.mean_relative || 1;
  $('abundanceChart').innerHTML = result.top_taxa.map(item => `<div class="bar-row"><div class="bar-label" title="${escapeHTML(item.microbe)}">${escapeHTML(item.microbe)}</div><div class="bar-track"><div class="bar-fill" style="width:${item.mean_relative / max * 100}%"></div></div><div class="bar-value">${item.mean_relative.toFixed(1)}%</div></div>`).join('');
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

$('abundanceFile').addEventListener('change', async (event) => { state.abundance = await readFile(event.target, 'abundanceName'); updateAnalyzeState(); setStatus('待测批次丰度表已载入'); });
$('metadataFile').addEventListener('change', async (event) => { state.metadata = await readFile(event.target, 'metadataName'); setStatus('待测样品信息表已载入'); });
$('referenceAbundanceFile').addEventListener('change', async (event) => { state.referenceAbundance = await readFile(event.target, 'referenceName'); state.referenceDataset = { name: '实验室经验参考', source: '用户本地上传', limitation: '结果取决于历史批次代表性和实验流程一致性。' }; updateAnalyzeState(); setStatus('实验室参考丰度表已载入'); });
$('referenceMetadataFile').addEventListener('change', async (event) => { state.referenceMetadata = await readFile(event.target, 'referenceHint'); setStatus('实验室参考样品信息已载入'); });
$('analyzeButton').addEventListener('click', analyze);
$('demoButton').addEventListener('click', loadDemo);
$('labDemoButton').addEventListener('click', loadLabDemo);
$('targetDemoButton').addEventListener('click', loadTargetDemo);
$('exportButton').addEventListener('click', exportReport);

document.querySelectorAll('.nav-link').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    goTo(link.dataset.target);
  });
});

const navTargets = ['top', 'input-title', 'results-title'].map((id) => $(id)).filter(Boolean);
const navObserver = new IntersectionObserver((entries) => {
  const visible = entries.filter((entry) => entry.isIntersecting).sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0];
  if (visible) setActiveNav(visible.target.id);
}, { rootMargin: '-18% 0px -62% 0px', threshold: [0, 0.2, 0.5, 0.8] });
navTargets.forEach((target) => navObserver.observe(target));

document.querySelectorAll('.detail-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.detail-tab').forEach((item) => item.classList.toggle('active', item === tab));
    document.querySelectorAll('.detail-view').forEach((view) => view.classList.toggle('active', view.dataset.view === tab.dataset.detail));
  });
});

document.querySelector('.details-panel').addEventListener('toggle', (event) => {
  $('detailsToggle').textContent = event.target.open ? '收起' : '展开';
});

setStatus('先载入参考数据，再上传待测批次');
