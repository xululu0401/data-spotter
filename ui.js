/**
 * 对数找茬 - UI交互逻辑
 */

// 预设场景数据
const PRESETS = {
  normal: {
    name: '正常测量数据',
    description: '100个模拟吸光度值，自然波动',
    data: Array(100).fill(0).map((_, i) => (0.5 + (i % 10) * 0.03 + Math.random() * 0.02).toFixed(3)).join(' ')
  },
  suspicious: {
    name: '可疑数据',
    description: '100个数值，其中38个完全相同的2.457',
    data: [...Array(38).fill('2.457'), ...Array(62).fill(0).map((_, i) => (2.4 + Math.random() * 0.2).toFixed(3))].join(' ')
  },
  fabricated: {
    name: '人为编造',
    description: '50个数值，尾数全是0或5',
    data: Array(50).fill(0).map((_, i) => (i % 2 === 0 ? i * 10 : i * 10 + 5)).join(' ')
  }
};

let currentResult = null;

// 页面加载时恢复数据
document.addEventListener('DOMContentLoaded', () => {
  const saved = localStorage.getItem('dataSpotterInput');
  if (saved) {
    document.getElementById('dataInput').value = saved;
  }

  // 预设场景按钮
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = PRESETS[btn.dataset.preset];
      document.getElementById('dataInput').value = preset.data;
      saveInput();
    });
  });

  // 分析按钮
  document.getElementById('analyzeBtn').addEventListener('click', analyze);
  
  // 输入框变化时保存
  document.getElementById('dataInput').addEventListener('input', saveInput);
});

function saveInput() {
  const input = document.getElementById('dataInput').value;
  localStorage.setItem('dataSpotterInput', input);
}

function analyze() {
  const input = document.getElementById('dataInput').value.trim();
  
  if (!input) {
    alert('请输入数据');
    return;
  }

  const result = DataSpotter.analyze(input);
  
  if (result.error) {
    alert('错误：' + result.error);
    return;
  }

  currentResult = result;
  renderResults(result);
  document.getElementById('resultsContainer').classList.remove('hidden');
  
  // 滚动到结果区域
  document.getElementById('resultsContainer').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderResults(result) {
  // 总分仪表盘
  const scoreEl = document.getElementById('totalScore');
  const statusEl = document.getElementById('scoreStatus');
  
  scoreEl.textContent = result.totalScore;
  scoreEl.className = 'score-value score-' + result.overallStatus;
  
  const statusText = {
    ok: '低风险 ✓',
    warning: '需要注意 ⚠',
    danger: '高度可疑 ✗'
  };
  statusEl.textContent = statusText[result.overallStatus] + ` (样本量: ${result.sampleSize}，分组: ${result.groupCount})`;

  // 四项检查
  renderDuplicatesCheck(result.checks.duplicates);
  renderBenfordCheck(result.checks.benford);
  renderLastDigitsCheck(result.checks.lastDigits);
  renderVarianceCheck(result.checks.variance);
}

function renderDuplicatesCheck(check) {
  const card = document.getElementById('checkDuplicates');
  card.className = 'check-card ' + check.status;
  
  const statusEl = card.querySelector('.check-status');
  const statusText = {
    ok: '通过',
    warning: '警告',
    danger: '异常',
    insufficient: '样本不足'
  };
  statusEl.textContent = statusText[check.status];
  statusEl.className = 'check-status status-' + check.status;
  
  const scoreEl = card.querySelector('.check-score');
  scoreEl.textContent = `可疑度: ${check.suspicionScore}`;
  scoreEl.style.color = check.status === 'danger' ? '#e74c3c' : check.status === 'warning' ? '#f39c12' : '#27ae60';
  
  const metricsEl = document.getElementById('duplicatesMetrics');
  metricsEl.innerHTML = `
    <div class="metric">
      <div class="metric-label">重复组数</div>
      <div class="metric-value">${check.duplicateGroups}</div>
    </div>
    <div class="metric">
      <div class="metric-label">最大重复数</div>
      <div class="metric-value">${check.maxRepeat}</div>
    </div>
    <div class="metric">
      <div class="metric-label">重复率</div>
      <div class="metric-value">${check.duplicateRate || 0}%</div>
    </div>
  `;
  
  const detailsEl = document.getElementById('duplicatesDetails');
  if (check.details && check.details.length > 0) {
    const rows = check.details.map(d => 
      `<tr><td>${d.value}</td><td>${d.count}</td><td>${d.percent}%</td></tr>`
    ).join('');
    detailsEl.innerHTML = `
      <p><strong>高频重复值（前10个）：</strong></p>
      <table style="width: 100%; margin-top: 0.5rem; border-collapse: collapse;">
        <thead>
          <tr style="background: #ecf0f1;">
            <th style="padding: 0.5rem; text-align: left;">数值</th>
            <th style="padding: 0.5rem; text-align: left;">出现次数</th>
            <th style="padding: 0.5rem; text-align: left;">占比</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin-top: 0.75rem; color: #7f8c8d; font-size: 0.85rem;">
        <strong>判据：</strong>连续型测量数据中，完全相同的数值占比过高（如单个值占比 > 25%）是造假的强信号。
      </p>
    `;
  } else {
    detailsEl.innerHTML = '<p>未发现重复值（所有数值唯一）</p>';
  }
}

function renderBenfordCheck(check) {
  const card = document.getElementById('checkBenford');
  card.className = 'check-card ' + check.status;
  
  const statusEl = card.querySelector('.check-status');
  const statusText = {
    ok: '通过',
    warning: '警告',
    danger: '异常',
    insufficient: '不适用'
  };
  statusEl.textContent = statusText[check.status];
  statusEl.className = 'check-status status-' + check.status;
  
  const scoreEl = card.querySelector('.check-score');
  if (check.status === 'insufficient') {
    scoreEl.textContent = '样本量不足（需≥30）';
    scoreEl.style.color = '#95a5a6';
  } else {
    scoreEl.textContent = `可疑度: ${check.suspicionScore}`;
    scoreEl.style.color = check.status === 'danger' ? '#e74c3c' : check.status === 'warning' ? '#f39c12' : '#27ae60';
  }
  
  const metricsEl = document.getElementById('benfordMetrics');
  if (check.status !== 'insufficient') {
    metricsEl.innerHTML = `
      <div class="metric">
        <div class="metric-label">χ² 值</div>
        <div class="metric-value">${check.chiSquare}</div>
      </div>
      <div class="metric">
        <div class="metric-label">p-value</div>
        <div class="metric-value">${check.pValue}</div>
      </div>
      <div class="metric">
        <div class="metric-label">符合度</div>
        <div class="metric-value">${check.conformity}</div>
      </div>
    `;
  } else {
    metricsEl.innerHTML = '<div class="metric"><div class="metric-label">样本量不足，本检查不适用</div></div>';
  }
  
  const detailsEl = document.getElementById('benfordDetails');
  if (check.status !== 'insufficient' && check.distribution) {
    const rows = Object.entries(check.distribution).map(([digit, data]) => 
      `<tr><td>${digit}</td><td>${data.observed}</td><td>${data.observedPct}%</td><td>${data.expectedPct}%</td></tr>`
    ).join('');
    detailsEl.innerHTML = `
      <p><strong>首位数字分布：</strong></p>
      <table style="width: 100%; margin-top: 0.5rem; border-collapse: collapse;">
        <thead>
          <tr style="background: #ecf0f1;">
            <th style="padding: 0.5rem;">首位</th>
            <th style="padding: 0.5rem;">实际</th>
            <th style="padding: 0.5rem;">实际%</th>
            <th style="padding: 0.5rem;">理论%</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin-top: 0.75rem; color: #7f8c8d; font-size: 0.85rem;">
        <strong>本福德定律：</strong>自然数据的首位数字1出现约30.1%，9仅4.6%。人为编造倾向于平均分布。χ² > 15.51 (p<0.05) 视为显著偏离。
      </p>
    `;
  } else {
    detailsEl.innerHTML = '<p>样本量不足（需要至少30个非零数值）或数据不适用本福德定律</p>';
  }
}

function renderLastDigitsCheck(check) {
  const card = document.getElementById('checkLastDigits');
  card.className = 'check-card ' + check.status;
  
  const statusEl = card.querySelector('.check-status');
  const statusText = {
    ok: '通过',
    warning: '警告',
    danger: '异常',
    insufficient: '样本不足'
  };
  statusEl.textContent = statusText[check.status];
  statusEl.className = 'check-status status-' + check.status;
  
  const scoreEl = card.querySelector('.check-score');
  if (check.status === 'insufficient') {
    scoreEl.textContent = '样本量不足（需≥20）';
    scoreEl.style.color = '#95a5a6';
  } else {
    scoreEl.textContent = `可疑度: ${check.suspicionScore}`;
    scoreEl.style.color = check.status === 'danger' ? '#e74c3c' : check.status === 'warning' ? '#f39c12' : '#27ae60';
  }
  
  const metricsEl = document.getElementById('lastDigitsMetrics');
  if (check.status !== 'insufficient') {
    metricsEl.innerHTML = `
      <div class="metric">
        <div class="metric-label">熵</div>
        <div class="metric-value">${check.entropy}</div>
      </div>
      <div class="metric">
        <div class="metric-label">均匀度</div>
        <div class="metric-value">${check.uniformity}</div>
      </div>
      <div class="metric">
        <div class="metric-label">χ² 值</div>
        <div class="metric-value">${check.chiSquare}</div>
      </div>
    `;
  } else {
    metricsEl.innerHTML = '<div class="metric"><div class="metric-label">样本量不足</div></div>';
  }
  
  const detailsEl = document.getElementById('lastDigitsDetails');
  if (check.status !== 'insufficient' && check.lastDigits) {
    const rows = Object.entries(check.lastDigits).map(([digit, data]) => 
      `<tr><td>${digit}</td><td>${data.count}</td><td>${data.percent}%</td><td>${data.expected}</td></tr>`
    ).join('');
    detailsEl.innerHTML = `
      <p><strong>个位数字分布（0-9）：</strong></p>
      <table style="width: 100%; margin-top: 0.5rem; border-collapse: collapse;">
        <thead>
          <tr style="background: #ecf0f1;">
            <th style="padding: 0.5rem;">个位</th>
            <th style="padding: 0.5rem;">实际</th>
            <th style="padding: 0.5rem;">实际%</th>
            <th style="padding: 0.5rem;">期望</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin-top: 0.75rem; color: #7f8c8d; font-size: 0.85rem;">
        <strong>判据：</strong>自然测量的个位数字应接近均匀分布（各10%）。人为编造倾向于避免0和5，或过度使用整数。均匀度 < 0.6 高度可疑。
      </p>
    `;
  } else {
    detailsEl.innerHTML = '<p>样本量不足（需要至少20个数值）</p>';
  }
}

function renderVarianceCheck(check) {
  const card = document.getElementById('checkVariance');
  card.className = 'check-card ' + check.status;
  
  const statusEl = card.querySelector('.check-status');
  const statusText = {
    ok: '通过',
    warning: '警告',
    danger: '异常',
    na: '不适用',
    insufficient: '样本不足'
  };
  statusEl.textContent = statusText[check.status];
  statusEl.className = 'check-status status-' + check.status;
  
  const scoreEl = card.querySelector('.check-score');
  if (check.status === 'na' || check.status === 'insufficient') {
    scoreEl.textContent = '无分组数据或样本不足';
    scoreEl.style.color = '#95a5a6';
  } else {
    scoreEl.textContent = `可疑度: ${check.suspicionScore}`;
    scoreEl.style.color = check.status === 'danger' ? '#e74c3c' : check.status === 'warning' ? '#f39c12' : '#27ae60';
  }
  
  const metricsEl = document.getElementById('varianceMetrics');
  if (check.status !== 'na' && check.status !== 'insufficient') {
    metricsEl.innerHTML = `
      <div class="metric">
        <div class="metric-label">标准差的CV</div>
        <div class="metric-value">${check.cvOfSD}</div>
      </div>
      <div class="metric">
        <div class="metric-label">平均标准差</div>
        <div class="metric-value">${check.meanSD}</div>
      </div>
    `;
  } else {
    metricsEl.innerHTML = '<div class="metric"><div class="metric-label">需要多组数据（≥2组）</div></div>';
  }
  
  const detailsEl = document.getElementById('varianceDetails');
  if (check.status !== 'na' && check.status !== 'insufficient' && check.groupStats) {
    const rows = check.groupStats.map(g => 
      `<tr><td>组${g.groupIndex}</td><td>${g.n}</td><td>${g.mean}</td><td>${g.sd}</td></tr>`
    ).join('');
    detailsEl.innerHTML = `
      <p><strong>各组统计：</strong></p>
      <table style="width: 100%; margin-top: 0.5rem; border-collapse: collapse;">
        <thead>
          <tr style="background: #ecf0f1;">
            <th style="padding: 0.5rem;">组别</th>
            <th style="padding: 0.5rem;">样本量</th>
            <th style="padding: 0.5rem;">均值</th>
            <th style="padding: 0.5rem;">标准差</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin-top: 0.75rem; color: #7f8c8d; font-size: 0.85rem;">
        <strong>判据：</strong>独立实验的组内方差通常不同。各组标准差的变异系数（CV）< 0.05 高度可疑（方差过于一致）。
      </p>
    `;
  } else {
    detailsEl.innerHTML = '<p>本检查需要多组数据（CSV多列格式）。单列数据不适用此项检查。</p>';
  }
}

function toggleDetails(checkName) {
  const detailsEl = document.getElementById(checkName + 'Details');
  detailsEl.classList.toggle('show');
}

// 导出功能
function exportCSV() {
  if (!currentResult) return;
  
  const lines = [
    '对数找茬 - 数据质量检查报告',
    '',
    `总体可疑度,${currentResult.totalScore}`,
    `样本量,${currentResult.sampleSize}`,
    `分组数,${currentResult.groupCount}`,
    '',
    '检查项,可疑度,状态,关键指标',
    `重复值频率,${currentResult.checks.duplicates.suspicionScore},${currentResult.checks.duplicates.status},重复组${currentResult.checks.duplicates.duplicateGroups}个/最大重复${currentResult.checks.duplicates.maxRepeat}次`,
    `本福德定律,${currentResult.checks.benford.suspicionScore},${currentResult.checks.benford.status},χ²=${currentResult.checks.benford.chiSquare}`,
    `尾数分布,${currentResult.checks.lastDigits.suspicionScore},${currentResult.checks.lastDigits.status},均匀度=${currentResult.checks.lastDigits.uniformity}`,
    `方差一致性,${currentResult.checks.variance.suspicionScore},${currentResult.checks.variance.status},CV=${currentResult.checks.variance.cvOfSD}`
  ];
  
  download('data-spotter-report.csv', lines.join('\n'), 'text/csv;charset=utf-8');
}

function exportMarkdown() {
  if (!currentResult) return;
  
  const md = `# 对数找茬 - 数据质量检查报告

## 总体评估

- **总体可疑度**: ${currentResult.totalScore} / 100
- **状态**: ${currentResult.overallStatus}
- **样本量**: ${currentResult.sampleSize}
- **分组数**: ${currentResult.groupCount}

## 检查详情

### 1. 重复值频率检查

- **可疑度**: ${currentResult.checks.duplicates.suspicionScore}
- **状态**: ${currentResult.checks.duplicates.status}
- **重复组数**: ${currentResult.checks.duplicates.duplicateGroups}
- **最大重复数**: ${currentResult.checks.duplicates.maxRepeat}

### 2. 本福德定律检验

- **可疑度**: ${currentResult.checks.benford.suspicionScore}
- **状态**: ${currentResult.checks.benford.status}
- **χ² 值**: ${currentResult.checks.benford.chiSquare}
- **p-value**: ${currentResult.checks.benford.pValue}

### 3. 尾数分布检查

- **可疑度**: ${currentResult.checks.lastDigits.suspicionScore}
- **状态**: ${currentResult.checks.lastDigits.status}
- **均匀度**: ${currentResult.checks.lastDigits.uniformity}
- **熵**: ${currentResult.checks.lastDigits.entropy}

### 4. 组间方差一致性

- **可疑度**: ${currentResult.checks.variance.suspicionScore}
- **状态**: ${currentResult.checks.variance.status}
- **CV**: ${currentResult.checks.variance.cvOfSD || 'N/A'}

---

*本报告基于统计规律识别数据异常模式，高可疑度不等于法律意义上的"造假"*
`;
  
  download('data-spotter-report.md', md, 'text/markdown;charset=utf-8');
}

function exportJSON() {
  if (!currentResult) return;
  
  const json = JSON.stringify(currentResult, null, 2);
  download('data-spotter-report.json', json, 'application/json');
}

function exportPNG() {
  alert('PNG导出功能：请使用浏览器的截图功能或打印到PDF来保存当前报告');
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
