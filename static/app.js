const state = { abundance: '', metadata: '', referenceAbundance: '', referenceMetadata: '', referenceDataset: null, result: null, comparison: null, preflight: null, page: 'home' };
const $ = (id) => document.getElementById(id);
const escapeHTML = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
const pageNames = { home: '首页', data: '数据工作台', analysis: '分析结果', report: '报告预览' };
const HISTORY_KEY = 'fermentscope_analysis_history_v1';
const guideSteps = [
  { icon: '👋', title: '这里不是检测食品合不合格', text: '它帮助你把“以前做完的微生物组数据”和“这次的新批次”放在一起，观察菌群组成与多样性变化。' },
  { icon: '🗂️', title: '第一份：以前做完的数据', text: '它是参考基准。你可以选择权威论文、演示历史数据，或者上传实验室自己积累的丰度表和样品信息。' },
  { icon: '🧪', title: '第二份：这次要分析的数据', text: '上传本次实验的分类丰度表；样品信息表可以补充食品类型、批次编号和发酵天数。系统不直接处理原始 FASTQ。' },
  { icon: '📄', title: '分析之后，先看结果再看报告', text: '“分析”页展示距离、菌群变化和多样性；“报告”页可直接预览，并通过打印功能保存为 PDF。偏离提醒不是食品安全结论。' }
];
let guideIndex = 0;
let modalReferenceKey = 'public';
const referenceCatalog = {
  public: { type: '公开研究', title: '泡菜发酵时间序列', source: 'MGnify MGYS00000276 / ENA PRJNA50815', stats: ['10 样品', '8 门水平分类', '1–29 发酵天'], description: 'Jung 等发表于 Applied and Environmental Microbiology 的泡菜宏基因组研究数据。本项目使用 MGnify 官方分类丰度表转换得到的门水平数据。', limitation: '这是单条发酵时间序列，不是多个独立生产批次。适合观察发酵轨迹，不适合建立通用异常阈值。', preview: '样品：J1、J7、J13、J16、J18、J21、J23、J25、J27、J29', loader: loadPublicReference },
  lab: { type: '功能演示', title: '实验室历史三批次', source: '项目合成数据（非真实实验）', stats: ['6 样品', '3 独立批次', '8 分类单元'], description: '为了完整展示批次偏离提醒而制作的合成历史数据，包含三个独立 batch_id，每批两个重复样品。', limitation: '只能用于操作演示，不能作为论文研究结果或真实食品参考范围。', preview: '批次：Hist-B1、Hist-B2、Hist-B3 · 每批 2 个样品', loader: loadLabDemo }
};

function showPage(page) {
  if (!pageNames[page]) return;
  state.page = page;
  document.querySelectorAll('.app-page').forEach((item) => item.classList.toggle('active', item.dataset.page === page));
  document.querySelectorAll('.nav-link').forEach((item) => item.classList.toggle('active', item.dataset.pageTarget === page));
  $('pageLabel').textContent = pageNames[page];
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}

function renderGuide() {
  const step = guideSteps[guideIndex];
  $('guideIcon').textContent = step.icon; $('onboardingTitle').textContent = step.title; $('guideText').textContent = step.text;
  $('guideStepLabel').textContent = `第一次使用 · ${guideIndex + 1}/${guideSteps.length}`;
  $('guideDots').innerHTML = guideSteps.map((_, index) => `<i class="${index === guideIndex ? 'active' : ''}"></i>`).join('');
  $('previousGuideButton').disabled = guideIndex === 0;
  $('nextGuideButton').textContent = guideIndex === guideSteps.length - 1 ? '开始使用' : '下一步';
}

function openGuide() {
  guideIndex = 0; renderGuide(); $('onboarding').classList.remove('hidden'); document.body.classList.add('modal-open');
}

function closeGuide(completed = false) {
  if (completed && $('rememberGuide').checked) localStorage.setItem('fermentscope_onboarding_seen', '1');
  $('onboarding').classList.add('hidden'); document.body.classList.remove('modal-open');
}

function nextGuide() {
  if (guideIndex < guideSteps.length - 1) { guideIndex += 1; renderGuide(); return; }
  closeGuide(true); showPage('data');
}

function updateReadyState() {
  const referenceReady = Boolean(state.referenceAbundance.trim());
  const targetReady = Boolean(state.abundance.trim());
  $('referenceReady').textContent = referenceReady ? '✓ 参考数据已经准备好' : '○ 尚未选择参考数据';
  $('referenceReady').classList.toggle('ready', referenceReady);
  $('targetReady').textContent = targetReady ? '✓ 本次实验数据已经准备好' : '○ 尚未上传本次数据';
  $('targetReady').classList.toggle('ready', targetReady);
  $('analyzeButton').disabled = !(referenceReady && targetReady);
  if (referenceReady && targetReady) setStatus('两类数据已经就绪，可以开始分析');
  if (!(referenceReady && targetReady)) { state.preflight = null; $('preflightCard').classList.add('hidden'); }
}

function getProjectInfo() {
  return { name: $('projectName').value.trim() || '未命名发酵实验', food: $('projectFood').value.trim(), batch: $('projectBatch').value.trim(), notes: $('projectNotes').value.trim() };
}

function preflightPayload() {
  return { reference_abundance: state.referenceAbundance, reference_metadata: state.referenceMetadata, target_abundance: state.abundance, target_metadata: state.metadata };
}

function renderPreflight(report) {
  state.preflight = report; $('preflightCard').classList.remove('hidden'); $('preflightBadge').textContent = report.status;
  $('preflightBadge').className = report.warning_count ? 'warning' : (report.notice_count ? 'notice' : 'pass');
  $('preflightSummary').textContent = `分类单元重合 ${(report.taxa_overlap_ratio * 100).toFixed(0)}% · ${report.warning_count} 项警告 · ${report.notice_count} 项提醒`;
  $('preflightChecks').innerHTML = report.checks.map((item) => `<div class="check-item ${item.level}"><i>${item.level === 'pass' ? '✓' : item.level === 'warning' ? '!' : 'i'}</i><div><b>${escapeHTML(item.title)}</b><small>${escapeHTML(item.detail)}</small></div></div>`).join('');
}

async function runPreflight() {
  const response = await fetch('/api/preflight', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(preflightPayload()) });
  const report = await response.json();
  if (!response.ok || report.error) throw new Error(report.error || '数据预检失败');
  renderPreflight(report); return report;
}

function selectReferenceUI(cardId, name, meta) {
  document.querySelectorAll('.reference-card').forEach((card) => card.classList.toggle('selected', card.id === cardId));
  $('selectedReference').classList.remove('hidden'); $('selectedReferenceName').textContent = name; $('selectedReferenceMeta').textContent = meta;
}

function openReferenceModal(key) {
  modalReferenceKey = key; const item = referenceCatalog[key];
  $('referenceModalType').textContent = item.type; $('referenceModalTitle').textContent = item.title; $('referenceModalSource').textContent = item.source;
  $('referenceModalStats').innerHTML = item.stats.map((value) => `<span><b>${escapeHTML(value.split(' ')[0])}</b>${escapeHTML(value.split(' ').slice(1).join(' '))}</span>`).join('');
  $('referenceModalDescription').textContent = item.description; $('referenceModalLimitation').textContent = item.limitation; $('referencePreview').textContent = item.preview;
  $('referenceModal').classList.remove('hidden'); document.body.classList.add('modal-open');
}

function openUploadedReferenceModal() {
  const lines = state.referenceAbundance.trim().split(/\r?\n/).filter(Boolean); const header = lines[0]?.split(',') || [];
  $('referenceModalType').textContent = '本地上传'; $('referenceModalTitle').textContent = '实验室历史数据'; $('referenceModalSource').textContent = '数据仅在当前浏览器会话和本机服务中处理';
  $('referenceModalStats').innerHTML = `<span><b>${Math.max(header.length - 1, 0)}</b>样品</span><span><b>${Math.max(lines.length - 1, 0)}</b>分类单元</span><span><b>${state.referenceMetadata ? '已上传' : '未上传'}</b>metadata</span>`;
  $('referenceModalDescription').textContent = `丰度表样品：${header.slice(1, 7).join('、')}${header.length > 7 ? '…' : ''}`;
  $('referenceModalLimitation').textContent = '请确认参考与本次数据采用相同分类层级、测序和注释流程。至少三个独立 batch_id 才会生成探索性偏离提示。';
  $('referencePreview').textContent = `检测到 ${Math.max(lines.length - 1, 0)} 行微生物记录。`;
  $('selectFromModal').classList.add('hidden'); $('referenceModal').classList.remove('hidden'); document.body.classList.add('modal-open');
}

function closeReferenceModal() { $('referenceModal').classList.add('hidden'); $('selectFromModal').classList.remove('hidden'); document.body.classList.remove('modal-open'); }

async function readFile(input, nameTarget) {
  const file = input.files[0];
  if (!file) return '';
  $(nameTarget).textContent = file.name;
  return file.text();
}

async function analyze() {
  if (!state.abundance.trim() || !state.referenceAbundance.trim()) return;
  setStatus('正在预检数据兼容性…');
  $('analyzeButton').disabled = true;
  try {
    const preflight = await runPreflight();
    setStatus(preflight.warning_count ? '发现需复核项目，继续进行探索性分析…' : '预检通过，正在计算多样性和群落距离…');
    const [analysisResponse, comparisonResponse] = await Promise.all([
      fetch('/api/analyze', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ abundance: state.abundance, metadata: state.metadata }) }),
      fetch('/api/compare', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ reference_abundance: state.referenceAbundance, reference_metadata: state.referenceMetadata, target_abundance: state.abundance, target_metadata: state.metadata }) })
    ]);
    const result = await analysisResponse.json();
    const comparison = await comparisonResponse.json();
    if (!analysisResponse.ok || !comparisonResponse.ok || result.error || comparison.error) throw new Error(result.error || comparison.error || '分析失败');
    result.dataset = state.referenceDataset;
    state.result = result; state.comparison = comparison;
    renderAnalysis(result, comparison); renderReport(result, comparison);
    saveHistory();
    setStatus('分析完成，可在“分析”和“报告”页面查看');
    showPage('analysis');
  } catch (error) {
    setStatus(error.message, true);
  } finally { updateReadyState(); }
}

async function loadPublicReference() {
  setStatus('正在载入 MGnify 公开研究数据…');
  try {
    const response = await fetch('/api/reference/kimchi/raw'); const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || '参考数据加载失败');
    state.referenceAbundance = data.abundance; state.referenceMetadata = data.metadata;
    state.referenceDataset = { ...data.dataset, limitation: '单条发酵时间序列，不代表通用正常范围或食品安全阈值。' };
    $('referenceName').textContent = 'MGnify MGYS00000276 · 10 个时间点'; $('referenceHint').textContent = '论文附带样品信息已载入';
    selectReferenceUI('publicReferenceCard', '泡菜发酵时间序列', 'MGnify · 10 个时间点 · 公开研究');
    updateReadyState();
  } catch (error) { setStatus(error.message, true); }
}

async function loadLabDemo() {
  setStatus('正在载入三批次实验室演示…');
  try {
    const response = await fetch('/api/reference/lab-demo/raw'); const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || '演示数据加载失败');
    state.referenceAbundance = data.abundance; state.referenceMetadata = data.metadata;
    state.referenceDataset = { ...data.dataset, limitation: '合成数据仅用于演示提醒功能，不代表真实实验结论。' };
    $('referenceName').textContent = '合成实验室历史 · 3 个独立批次'; $('referenceHint').textContent = '演示 metadata 已载入';
    selectReferenceUI('labReferenceCard', '实验室历史三批次', '合成演示 · 6 个样品 · 3 个独立批次');
    updateReadyState();
  } catch (error) { setStatus(error.message, true); }
}

async function loadTargetDemo() {
  setStatus('正在载入本次演示批次…');
  try {
    const response = await fetch('/api/demo-target/raw'); const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || '演示批次加载失败');
    state.abundance = data.abundance; state.metadata = data.metadata;
    $('abundanceName').textContent = 'Demo-A · 2 个待测样品'; $('metadataName').textContent = '演示样品信息已载入';
    updateReadyState();
  } catch (error) { setStatus(error.message, true); }
}

async function quickDemo() {
  showPage('data'); await loadLabDemo(); await loadTargetDemo();
  setStatus('完整演示已经准备好，点击“开始分析”即可');
}

async function discoverPublicData(query) {
  const keyword = query.trim(); if (keyword.length < 2) { $('discoveryStatus').textContent = '请输入至少 2 个字符。'; return; }
  $('discoveryButton').disabled = true; $('discoveryStatus').textContent = `正在从 MGnify 和 Europe PMC 搜索“${keyword}”…`;
  try {
    const response = await fetch(`/api/discover?query=${encodeURIComponent(keyword)}`); const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || '公开平台搜索失败');
    renderDiscovery(data); $('discoveryResults').classList.remove('hidden');
    $('discoveryStatus').textContent = data.warnings.length ? `搜索已完成；${data.warnings.join('；')}` : `找到 ${data.studies.length} 个数据项目和 ${data.papers.length} 篇论文。`;
  } catch (error) { $('discoveryStatus').textContent = `${error.message}。请稍后再试，或使用内置基准。`; }
  finally { $('discoveryButton').disabled = false; }
}

function renderDiscovery(data) {
  $('studyCount').textContent = data.studies.length; $('paperCount').textContent = data.papers.length;
  $('studyResults').innerHTML = data.studies.length ? data.studies.map((item) => `<article class="search-result"><div class="result-heading"><span class="result-kind ${item.direct_import ? 'importable' : 'review'}">${item.direct_import ? '可直接载入' : '需整理'}</span><b>${escapeHTML(item.name)}</b></div><p>${escapeHTML(item.accession)}${item.bioproject ? ` · ${escapeHTML(item.bioproject)}` : ''} · ${item.sample_count} 个样品</p><small>${escapeHTML(item.availability)}</small><div><a href="${escapeHTML(item.url)}" target="_blank" rel="noopener">查看 MGnify ↗</a>${item.direct_import ? '<button class="import-search-result" type="button">载入为基准</button>' : ''}</div></article>`).join('') : '<div class="no-results">没有找到匹配的数据项目，可以换英文食品名重试。</div>';
  $('paperResults').innerHTML = data.papers.length ? data.papers.map((item) => `<article class="search-result"><div class="result-heading"><span class="result-kind paper">论文</span><b>${escapeHTML(item.title)}</b></div><p>${escapeHTML(item.authors)} · ${escapeHTML(item.journal)} ${escapeHTML(item.year)}</p><small>${item.doi ? `DOI ${escapeHTML(item.doi)} · ` : ''}${escapeHTML(item.availability)}</small><div><a href="${escapeHTML(item.url)}" target="_blank" rel="noopener">查看论文 ↗</a></div></article>`).join('') : '<div class="no-results">没有找到匹配的论文记录。</div>';
  document.querySelectorAll('.import-search-result').forEach((button) => button.addEventListener('click', loadPublicReference));
}

function renderAnalysis(result, comparison) {
  $('analysisEmpty').classList.add('hidden'); $('results').classList.remove('hidden');
  $('groupBadge').textContent = result.summary.groups.join(' · ');
  const top = result.top_taxa[0];
  $('insightCard').innerHTML = `本次样品中，<strong>${escapeHTML(top.microbe)}</strong> 平均相对丰度最高，约占 <strong>${top.mean_relative.toFixed(1)}%</strong>。共分析 ${result.summary.sample_count} 份样品。`;
  $('metricGrid').innerHTML = [['本次样品', `${result.summary.sample_count} 份`], ['分类单元', `${result.summary.microbe_count} 种`], ['参考样品', `${comparison.reference_sample_count} 份`], ['独立参考批次', `${comparison.independent_reference_batches} 批`]].map(([label, value]) => `<div class="metric"><div class="metric-label">${label}</div><div class="metric-value">${escapeHTML(value)}</div></div>`).join('');
  const source = result.dataset;
  if (source) { $('sourceNote').classList.remove('hidden'); $('sourceNote').innerHTML = `<b>本次使用的参考</b><span>${escapeHTML(source.name || source.source)}</span><small>${escapeHTML(source.source)}${source.doi ? ` · DOI ${escapeHTML(source.doi)}` : ''}</small>`; }
  const warnings = comparison.warnings.filter(Boolean).join(' ');
  $('comparisonNote').classList.remove('hidden'); $('comparisonNote').innerHTML = `<b>如何理解结果</b><span>${escapeHTML(warnings)}</span>`;
  $('comparisonPanel').classList.remove('hidden');
  $('comparisonList').innerHTML = comparison.comparisons.map((item) => comparisonRow(item)).join('');
  renderAbundance(result); renderDiversity(result); renderPcoa(result); renderTable(result);
}

function comparisonRow(item) {
  const distance = (item.bray_curtis_to_reference_mean * 100).toFixed(1);
  const largest = item.largest_differences[0];
  const drivers = item.largest_differences.slice(0, 3).map((change) => `${change.taxon} ${change.difference_pp >= 0 ? '升高' : '降低'} ${Math.abs(change.difference_pp).toFixed(1)} 个百分点`).join('；');
  return `<div class="comparison-row"><div><b>${escapeHTML(item.sample)} · ${escapeHTML(item.relative_status)}</b><small>Bray-Curtis ${distance}% · Shannon ${item.shannon.toFixed(2)}</small><p>${escapeHTML(drivers || '没有识别到主要变化分类单元')}</p></div><span class="difference-pill">${largest ? `${escapeHTML(largest.taxon)} ${largest.difference_pp >= 0 ? '+' : ''}${largest.difference_pp.toFixed(1)} pp` : '无明显变化'}</span></div>`;
}

function renderReport(result, comparison) {
  $('reportEmpty').classList.add('hidden'); $('reportPreview').classList.remove('hidden'); $('reportActions').classList.remove('hidden');
  $('reportDate').textContent = `生成时间：${new Date().toLocaleString('zh-CN')}`;
  const source = state.referenceDataset || { name: '用户上传的实验室历史数据', source: '本地上传' };
  const project = getProjectInfo();
  $('reportProject').innerHTML = `<h3>${escapeHTML(project.name)}</h3><p>${project.food ? `食品类型：${escapeHTML(project.food)}` : '食品类型：未填写'}${project.batch ? ` · 批次：${escapeHTML(project.batch)}` : ''}</p>${project.notes ? `<p>实验备注：${escapeHTML(project.notes)}</p>` : ''}`;
  $('reportSubject').innerHTML = `<div><span>参考数据</span><b>${escapeHTML(source.name || source.source)}</b></div><div><span>参考样品</span><b>${comparison.reference_sample_count} 份</b></div><div><span>本次样品</span><b>${comparison.target_sample_count} 份</b></div><div><span>分类单元</span><b>${comparison.taxa_count} 种</b></div>`;
  const quality = comparison.compatibility || state.preflight;
  $('reportQuality').innerHTML = quality ? `<p><b>预检结论：${escapeHTML(quality.status)}</b>。分类单元重合率 ${(quality.taxa_overlap_ratio * 100).toFixed(0)}%，发现 ${quality.warning_count} 项警告和 ${quality.notice_count} 项提醒。</p><div class="report-quality-list">${quality.checks.map((item) => `<span class="${item.level}">${item.level === 'pass' ? '✓' : item.level === 'warning' ? '!' : 'i'} ${escapeHTML(item.title)}</span>`).join('')}</div>` : '<p>未生成数据预检结果。</p>';
  const top = result.top_taxa[0];
  $('reportSummary').innerHTML = `<p>本次共分析 <b>${result.summary.sample_count}</b> 份样品。平均相对丰度最高的分类单元为 <b>${escapeHTML(top.microbe)}</b>（${top.mean_relative.toFixed(1)}%）。参考数据中识别到 <b>${comparison.independent_reference_batches}</b> 个独立批次。</p>`;
  $('reportComparisons').innerHTML = comparison.comparisons.map((item) => comparisonRow(item)).join('');
  $('reportAbundanceChart').innerHTML = $('abundanceChart').innerHTML;
  $('reportDiversityChart').innerHTML = $('diversityChart').innerHTML;
  $('reportMethod').textContent = `${comparison.method} ${comparison.status_method}`;
  $('reportSource').textContent = `参考来源：${source.source || source.name}${source.doi ? `；DOI ${source.doi}` : ''}。`;
  $('reportWarnings').textContent = comparison.warnings.filter(Boolean).join(' ');
}

function renderAbundance(result) {
  const max = result.top_taxa[0]?.mean_relative || 1;
  $('abundanceChart').innerHTML = result.top_taxa.map((item) => `<div class="bar-row"><div class="bar-label" title="${escapeHTML(item.microbe)}">${escapeHTML(item.microbe)}</div><div class="bar-track"><div class="bar-fill" style="width:${item.mean_relative / max * 100}%"></div></div><div class="bar-value">${item.mean_relative.toFixed(1)}%</div></div>`).join('');
}

function renderDiversity(result) {
  const max = Math.max(...result.sample_stats.map((item) => item.shannon), 1);
  $('diversityChart').innerHTML = result.sample_stats.map((item) => `<div class="column-item"><span class="column-value">${item.shannon.toFixed(2)}</span><div class="column-bar" style="height:${item.shannon / max * 82}%"></div><span class="column-label" title="${escapeHTML(item.sample)}">${escapeHTML(item.sample)}</span></div>`).join('');
}

function renderPcoa(result) {
  const points = result.pcoa.points; const xs = points.map((item) => item.x); const ys = points.map((item) => item.y);
  const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys); const maxY = Math.max(...ys); const spanX = maxX - minX || 1; const spanY = maxY - minY || 1;
  const colors = {}; result.summary.groups.forEach((group, index) => { colors[group] = ['#477b8d','#e28d4c','#1e6257','#9b6da8'][index % 4]; });
  $('pcoaChart').innerHTML = points.map((point) => { const left = 8 + (point.x - minX) / spanX * 84; const top = 9 + (1 - (point.y - minY) / spanY) * 78; return `<span class="point" style="left:${left}%;top:${top}%;background:${colors[point.group]}"></span><span class="point-label" style="left:${left}%;top:${top}%">${escapeHTML(point.sample)}</span>`; }).join('') + `<div class="legend">${Object.entries(colors).map(([group, color]) => `<span><i class="legend-dot" style="background:${color}"></i>${escapeHTML(group)}</span>`).join('')}</div>`;
  $('pcoaAxis').textContent = `PCoA · Axis 1 ${result.pcoa.explained[0].toFixed(1)}% / Axis 2 ${result.pcoa.explained[1].toFixed(1)}%`;
}

function renderTable(result) {
  $('sampleTable').innerHTML = `<table class="sample-table"><thead><tr><th>样品</th><th>分组</th><th>Shannon</th><th>Taxa</th></tr></thead><tbody>${result.sample_stats.map((item) => `<tr><td>${escapeHTML(item.sample)}</td><td>${escapeHTML(item.group)}</td><td>${item.shannon.toFixed(2)}</td><td>${item.observed_taxa}</td></tr>`).join('')}</tbody></table>`;
}

function downloadText(filename, content, type = 'text/csv;charset=utf-8') {
  const blob = new Blob(['\ufeff', content], { type }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = filename; link.click(); URL.revokeObjectURL(link.href);
}

function exportJSON() {
  if (!state.result || !state.comparison) return;
  downloadText(`fermentscope-data-${Date.now()}.json`, JSON.stringify({ generated_at: new Date().toISOString(), project: getProjectInfo(), reference: state.referenceDataset, preflight: state.preflight, target_analysis: state.result, comparison: state.comparison }, null, 2), 'application/json;charset=utf-8');
}

function readHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (_) { return []; } }

function saveHistory() {
  const project = getProjectInfo(); const now = new Date();
  const entry = { id: now.getTime(), generated_at: now.toISOString(), project, reference: state.referenceDataset, result: state.result, comparison: state.comparison, preflight: state.preflight };
  localStorage.setItem(HISTORY_KEY, JSON.stringify([entry, ...readHistory()].slice(0, 8))); renderHistory();
}

function renderHistory() {
  const items = readHistory();
  $('historyList').innerHTML = items.length ? items.map((item) => `<article><button class="history-open" data-history-id="${item.id}" type="button"><b>${escapeHTML(item.project?.name || '未命名实验')}</b><small>${new Date(item.generated_at).toLocaleString('zh-CN')} · ${item.result?.summary?.sample_count || 0} 个样品</small></button><button class="history-delete" data-delete-history="${item.id}" aria-label="删除记录" type="button">×</button></article>`).join('') : '<p>还没有保存的分析记录。</p>';
  document.querySelectorAll('[data-history-id]').forEach((button) => button.addEventListener('click', () => openHistory(Number(button.dataset.historyId))));
  document.querySelectorAll('[data-delete-history]').forEach((button) => button.addEventListener('click', () => deleteHistory(Number(button.dataset.deleteHistory))));
}

function openHistory(id) {
  const item = readHistory().find((entry) => entry.id === id); if (!item) return;
  state.result = item.result; state.comparison = item.comparison; state.preflight = item.preflight; state.referenceDataset = item.reference;
  $('projectName').value = item.project?.name || ''; $('projectFood').value = item.project?.food || ''; $('projectBatch').value = item.project?.batch || ''; $('projectNotes').value = item.project?.notes || '';
  renderAnalysis(state.result, state.comparison); renderReport(state.result, state.comparison); showPage('report');
}

function deleteHistory(id) { localStorage.setItem(HISTORY_KEY, JSON.stringify(readHistory().filter((item) => item.id !== id))); renderHistory(); }

$('abundanceFile').addEventListener('change', async (event) => { state.abundance = await readFile(event.target, 'abundanceName'); updateReadyState(); });
$('metadataFile').addEventListener('change', async (event) => { state.metadata = await readFile(event.target, 'metadataName'); updateReadyState(); });
$('referenceAbundanceFile').addEventListener('change', async (event) => { state.referenceAbundance = await readFile(event.target, 'referenceName'); state.referenceDataset = { name: '实验室历史数据', source: '用户本地上传', limitation: '结果取决于历史批次代表性和实验流程一致性。' }; document.querySelectorAll('.reference-card').forEach((card) => card.classList.remove('selected')); selectReferenceUI('', '用户上传的实验室历史数据', $('referenceName').textContent); updateReadyState(); });
$('referenceMetadataFile').addEventListener('change', async (event) => { state.referenceMetadata = await readFile(event.target, 'referenceHint'); updateReadyState(); });
$('analyzeButton').addEventListener('click', analyze); $('demoButton').addEventListener('click', loadPublicReference); $('labDemoButton').addEventListener('click', loadLabDemo); $('targetDemoButton').addEventListener('click', loadTargetDemo); $('quickDemoButton').addEventListener('click', quickDemo);
$('exportButton').addEventListener('click', exportJSON); $('printButton').addEventListener('click', () => window.print());
$('clearHistoryButton').addEventListener('click', () => { if (confirm('确定清空当前浏览器中的分析历史吗？')) { localStorage.removeItem(HISTORY_KEY); renderHistory(); } });
$('abundanceTemplateButton').addEventListener('click', () => downloadText('abundance_template.csv', 'microbe,Sample_1,Sample_2\nLactobacillus,4200,3900\nLeuconostoc,850,930\n'));
$('metadataTemplateButton').addEventListener('click', () => downloadText('metadata_template.csv', 'sample,group,food,batch_id,fermentation_day\nSample_1,Test,Kimchi,Batch_01,7\nSample_2,Test,Kimchi,Batch_01,7\n'));
$('brandHome').addEventListener('click', () => showPage('home'));
$('discoveryForm').addEventListener('submit', (event) => { event.preventDefault(); discoverPublicData($('discoveryQuery').value); });
document.querySelectorAll('[data-search]').forEach((button) => button.addEventListener('click', () => { $('discoveryQuery').value = button.dataset.search; discoverPublicData(button.dataset.search); }));
document.querySelectorAll('[data-result-tab]').forEach((button) => button.addEventListener('click', () => { document.querySelectorAll('.result-tab').forEach((item) => item.classList.toggle('active', item === button)); document.querySelectorAll('.result-list').forEach((view) => view.classList.toggle('active', view.dataset.resultView === button.dataset.resultTab)); }));
$('viewSelectedReference').addEventListener('click', () => { if (state.referenceDataset?.source?.includes('MGnify')) openReferenceModal('public'); else if (state.referenceDataset?.source?.includes('合成')) openReferenceModal('lab'); else openUploadedReferenceModal(); });
$('selectFromModal').addEventListener('click', async () => { closeReferenceModal(); await referenceCatalog[modalReferenceKey].loader(); });
document.querySelectorAll('[data-reference-detail]').forEach((button) => button.addEventListener('click', () => openReferenceModal(button.dataset.referenceDetail)));
document.querySelectorAll('[data-close-reference]').forEach((button) => button.addEventListener('click', closeReferenceModal));
$('guideButton').addEventListener('click', openGuide); $('skipGuideButton').addEventListener('click', () => closeGuide(true)); $('nextGuideButton').addEventListener('click', nextGuide); $('previousGuideButton').addEventListener('click', () => { if (guideIndex > 0) { guideIndex -= 1; renderGuide(); } });
document.querySelectorAll('[data-page-target]').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.pageTarget)));
document.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.go)));
document.querySelectorAll('.detail-tab').forEach((tab) => tab.addEventListener('click', () => { document.querySelectorAll('.detail-tab').forEach((item) => item.classList.toggle('active', item === tab)); document.querySelectorAll('.detail-view').forEach((view) => view.classList.toggle('active', view.dataset.view === tab.dataset.detail)); }));
document.querySelector('.details-panel').addEventListener('toggle', (event) => { $('detailsToggle').textContent = event.target.open ? '收起' : '展开'; });

updateReadyState(); renderHistory(); showPage('home');
if (!localStorage.getItem('fermentscope_onboarding_seen')) openGuide();
