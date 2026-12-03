/**
 * 对数找茬 - 数据质量检查核心引擎
 * 四项检查：重复值频率、本福德定律、尾数分布、方差一致性
 */

const DataSpotter = {
  /**
   * 解析输入数据（支持单列或多列CSV）
   * @param {string} input - CSV文本或空格/换行分隔的数字
   * @returns {{values: number[], groups: number[][]|null, parseError: string|null}}
   */
  parseInput(input) {
    if (!input || !input.trim()) {
      return { values: [], groups: null, parseError: '输入为空' };
    }

    const lines = input.trim().split('\n').map(line => line.trim()).filter(line => line);
    
    // 尝试解析为多列（制表符或逗号分隔）
    const firstLineParts = lines[0].split(/[\t,]/);
    if (firstLineParts.length > 1 && firstLineParts.every(part => !isNaN(parseFloat(part)))) {
      // 多列格式
      const groups = [];
      const groupTokens = [];
      const colCount = firstLineParts.length;
      
      for (let col = 0; col < colCount; col++) {
        groups[col] = [];
        groupTokens[col] = [];
      }
      
      for (const line of lines) {
        const parts = line.split(/[\t,]/).map(p => p.trim());
        for (let col = 0; col < Math.min(colCount, parts.length); col++) {
          const tok = DataSpotter.cleanToken(parts[col]);
          if (tok !== null) {
            groups[col].push(Number(tok));
            groupTokens[col].push(tok);
          }
        }
      }
      
      // 过滤空组
      const keep = groups.map((g, i) => i).filter(i => groups[i].length > 0);
      const validGroups = keep.map(i => groups[i]);
      const allValues = validGroups.flat();
      const allTokens = keep.map(i => groupTokens[i]).flat();
      
      return {
        values: allValues,
        tokens: allTokens,
        groups: validGroups.length > 1 ? validGroups : null,
        parseError: allValues.length === 0 ? '未找到有效数字' : null
      };
    }
    
    // 单列格式（空格或换行分隔）
    const values = [];
    const tokens = [];
    for (const line of lines) {
      const parts = line.split(/[\s,;]+/);
      for (const part of parts) {
        const tok = DataSpotter.cleanToken(part);
        if (tok !== null) {
          values.push(Number(tok));
          tokens.push(tok);
        }
      }
    }
    
    if (values.length === 0) {
      return { values: [], tokens: [], groups: null, parseError: '未找到有效数字' };
    }
    
    return { values, tokens, groups: null, parseError: null };
  },

  /**
   * 把一个输入片段规范成「原样记录的数字串」，非数字返回 null。
   * 保留小数末尾的 0（2.40 与 2.4 的末位不同，这正是尾数检查要看的）。
   */
  cleanToken(part) {
    if (part === undefined || part === null) return null;
    const t = String(part).trim().replace(/^\+/, '');
    if (!/^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return null;
    const v = Number(t);
    if (!Number.isFinite(v)) return null;
    return t;
  },

  /**
   * 末位数字：取「记录下来的最后一位」——小数取最后一位小数，整数取个位。
   * 传入数字时按 JS 默认字符串（会丢掉小数末尾的 0）。科学计数法取尾数部分的最后一位。
   */
  lastDigitOf(x) {
    let t = typeof x === 'string' ? x : String(x);
    t = t.replace(/^-/, '').split(/[eE]/)[0];
    const ch = t.replace(/\.$/, '').slice(-1);
    return /\d/.test(ch) ? Number(ch) : null;
  },

  /**
   * 首位有效数字（0.0457 → 4，-312 → 3），0 返回 null。
   */
  firstDigitOf(v) {
    const a = Math.abs(Number(v));
    if (!Number.isFinite(a) || a === 0) return null;
    return Number(a.toExponential(12)[0]);
  },

  /**
   * 卡方分布 df=8 的右尾概率（偶数自由度有闭式解）：
   * Q = e^{-x/2} · Σ_{i=0}^{3} (x/2)^i / i!
   */
  chiSquareSurvivalDf8(x) {
    if (!(x > 0)) return 1;
    const h = x / 2;
    let term = 1, sum = 1;
    for (let i = 1; i <= 3; i++) { term *= h / i; sum += term; }
    return Math.min(1, Math.exp(-h) * sum);
  },

  /** 可复现的伪随机数（mulberry32），只用于生成虚构示例 */
  rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  /**
   * 三个虚构示例（固定种子，每次打开都一样，说明里的数字可复核）
   */
  presets() {
    const gauss = (r) => {
      const u = 1 - r(), v = r();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    // 场景1：100 个吸光度读数，均值 0.62、标准差 0.05，记到 3 位小数
    const r1 = DataSpotter.rng(20261203);
    const normal = [];
    for (let i = 0; i < 100; i++) normal.push((0.62 + 0.05 * gauss(r1)).toFixed(3));
    // 场景2：同类读数 62 个（均值 2.50、标准差 0.04），再塞进 38 个一模一样的 2.457
    const r2 = DataSpotter.rng(380);
    const noisy = [];
    while (noisy.length < 62) {
      const t = (2.50 + 0.04 * gauss(r2)).toFixed(3);
      if (t !== '2.457') noisy.push(t);
    }
    const suspicious = [];
    for (let i = 0, j = 0; i < 100; i++) {
      // 把 38 个 2.457 均匀插进去（每 8 个里放 3 个），像是被成段粘贴进表格
      if (i % 8 < 3 && suspicious.filter(x => x === '2.457').length < 38) suspicious.push('2.457');
      else suspicious.push(noisy[j++]);
    }
    // 场景3：60 笔「编出来的」报销金额：首位数字 1–9 平均分配，金额全是 5 的倍数
    const r3 = DataSpotter.rng(55);
    const fabricated = [];
    for (let i = 0; i < 60; i++) {
      const d = 1 + (i % 9);
      const mag = Math.pow(10, 1 + Math.floor(r3() * 3)); // 10 / 100 / 1000
      let v = Math.round(((d + r3() * 0.9) * mag) / 5) * 5;
      if (v <= 0) v = 5;
      fabricated.push(String(v));
    }
    return {
      normal: { name: '正常测量', data: normal.join(' ') },
      suspicious: { name: '可疑数据', data: suspicious.join(' ') },
      fabricated: { name: '人为编造', data: fabricated.join(' ') }
    };
  },

  /**
   * 检查1：重复值频率
   * @param {number[]} values
   * @returns {{duplicateGroups: number, maxRepeat: number, suspicionScore: number, details: object[]}}
   */
  /**
   * 把记录下来的数字串规范成可比较的键：去掉前导 0、小数末尾的 0 与多余小数点（2.40 与 2.4 视为同一个值）。
   * 用字符串而不是 double 比较：超过 15 位有效数字的不同读数在 double 里会被并成同一个数，误判成重复。
   */
  canonicalKey(tok) {
    let t = String(tok).trim().replace(/^\+/, '');
    if (/[eE]/.test(t)) return String(Number(t));
    let neg = t.startsWith('-');
    if (neg) t = t.slice(1);
    let [ip, fp] = t.split('.');
    ip = (ip || '').replace(/^0+(?=\d)/, '') || '0';
    fp = (fp || '').replace(/0+$/, '');
    const body = fp ? ip + '.' + fp : ip;
    if (/^0(\.0*)?$/.test(body)) return '0';
    return (neg ? '-' : '') + body;
  },

  checkDuplicates(values, tokens) {
    const keys = Array.isArray(tokens) && tokens.length === values.length
      ? tokens.map(t => DataSpotter.canonicalKey(t))
      : values.map(v => String(v));
    if (values.length < 10) {
      return {
        duplicateGroups: 0,
        maxRepeat: 1,
        suspicionScore: 0,
        details: [],
        status: 'insufficient'
      };
    }

    const countMap = new Map();
    for (const key of keys) {
      countMap.set(key, (countMap.get(key) || 0) + 1);
    }

    const duplicates = Array.from(countMap.entries())
      .filter(([_, count]) => count > 1)
      .sort((a, b) => b[1] - a[1]);

    const duplicateGroups = duplicates.length;
    const maxRepeat = duplicates.length > 0 ? duplicates[0][1] : 1;
    const totalDuplicateCount = duplicates.reduce((sum, [_, count]) => sum + count, 0);
    const duplicateRate = totalDuplicateCount / values.length;

    // 可疑度评分（0-100）
    // 最大重复数占比是主要因素
    let suspicionScore = 0;
    
    if (duplicateGroups > 0) {
      const maxRepeatRatio = maxRepeat / values.length;
      const groupRatio = duplicateGroups / values.length;
      
      // 当单个值占比很高时高度可疑
      if (maxRepeatRatio > 0.5) {
        suspicionScore = 95;
      } else if (maxRepeatRatio > 0.35) {
        suspicionScore = 85;
      } else if (maxRepeatRatio > 0.25) {
        suspicionScore = 75;
      } else {
        // 综合考虑重复组数和最大重复数；单值占比不过 25% 时最高 70（不进「异常」档）
        suspicionScore = Math.min(70, groupRatio * 50 + maxRepeatRatio * 150);
      }
    }

    const status = suspicionScore > 70 ? 'danger' : suspicionScore > 40 ? 'warning' : 'ok';

    return {
      duplicateGroups,
      maxRepeat,
      duplicateRate: Math.round(duplicateRate * 1000) / 10,
      suspicionScore: Math.round(suspicionScore),
      details: duplicates.slice(0, 10).map(([val, count]) => ({
        value: val,
        count,
        percent: Math.round((count / values.length) * 1000) / 10
      })),
      status
    };
  },

  /**
   * 检查2：本福德定律检验
   * @param {number[]} values
   * @returns {{chiSquare: number, pValue: number, conformity: string, suspicionScore: number, distribution: object}}
   */
  checkBenford(values) {
    // 首位有效数字（0.0457 的首位是 4），0 不计
    const nonzero = values.filter(v => Number(v) !== 0 && Number.isFinite(Number(v)));
    const firstDigits = nonzero.map(v => DataSpotter.firstDigitOf(v));

    if (firstDigits.length < 30) {
      return {
        chiSquare: 0,
        pValue: 1,
        conformity: 'insufficient',
        suspicionScore: 0,
        distribution: {},
        status: 'insufficient',
        reason: '非零数值不足 30 个'
      };
    }

    // 本福德只适用于跨好几个数量级的数据；窄范围的测量值（如都在 2.4–2.6）天然不符合，不能据此判造假
    const abs = nonzero.map(v => Math.abs(Number(v)));
    const minA = Math.min(...abs), maxA = Math.max(...abs);
    const spanOrders = Math.log10(maxA / minA);
    if (spanOrders < 2) {
      return {
        chiSquare: 0,
        pValue: 1,
        conformity: 'na',
        suspicionScore: 0,
        distribution: {},
        spanOrders: Math.round(spanOrders * 100) / 100,
        status: 'na',
        reason: '最大值/最小值不到 100 倍（跨度 ' + (Math.round(spanOrders * 100) / 100) + ' 个数量级），本福德定律不适用'
      };
    }

    // 本福德理论分布 P(d) = log10(1 + 1/d)
    const benfordTheory = {};
    for (let d = 1; d <= 9; d++) benfordTheory[d] = Math.log10(1 + 1 / d);

    const observed = {};
    for (let i = 1; i <= 9; i++) observed[i] = 0;
    for (const digit of firstDigits) observed[digit]++;

    // 卡方检验（df=8）
    let chiSquare = 0;
    const n = firstDigits.length;
    for (let i = 1; i <= 9; i++) {
      const expected = n * benfordTheory[i];
      chiSquare += Math.pow(observed[i] - expected, 2) / expected;
    }
    const pValue = DataSpotter.chiSquareSurvivalDf8(chiSquare);

    // 临界值：χ²(0.05, 8) = 15.51，χ²(0.01, 8) = 20.09
    const conformity = chiSquare < 10 ? 'good' : chiSquare < 15.51 ? 'fair' : chiSquare < 20.09 ? 'poor' : 'very_poor';
    const suspicionScore = Math.min(100, Math.round((chiSquare / 25) * 100));
    const status = chiSquare > 20.09 ? 'danger' : chiSquare > 15.51 ? 'warning' : 'ok';

    return {
      chiSquare: Math.round(chiSquare * 100) / 100,
      pValue,
      conformity,
      suspicionScore,
      spanOrders: Math.round(spanOrders * 100) / 100,
      distribution: Object.fromEntries(
        Object.entries(observed).map(([digit, count]) => {
          const digitNum = parseInt(digit, 10);
          return [
            digit,
            {
              observed: count,
              expected: Math.round(n * benfordTheory[digitNum] * 10) / 10,
              observedPct: Math.round((count / n) * 1000) / 10,
              expectedPct: Math.round(benfordTheory[digitNum] * 1000) / 10
            }
          ];
        })
      ),
      status
    };
  },

  /**
   * 检查3：尾数分布
   * @param {number[]} values
   * @returns {{entropy: number, uniformity: number, suspicionScore: number, lastDigits: object}}
   */
  checkLastDigits(values, tokens) {
    const src = Array.isArray(tokens) && tokens.length === values.length ? tokens : values;
    const lastDigits = src.map(x => DataSpotter.lastDigitOf(x)).filter(d => d !== null);
    if (lastDigits.length < 20) {
      return {
        entropy: 0,
        uniformity: 0,
        suspicionScore: 0,
        lastDigits: {},
        status: 'insufficient'
      };
    }

    const counts = {};
    for (let i = 0; i <= 9; i++) counts[i] = 0;
    for (const digit of lastDigits) counts[digit]++;

    // 计算熵（均匀分布的熵最大）
    const n = lastDigits.length;
    let entropy = 0;
    for (let i = 0; i <= 9; i++) {
      if (counts[i] > 0) {
        const p = counts[i] / n;
        entropy -= p * Math.log2(p);
      }
    }
    const maxEntropy = Math.log2(10); // ≈ 3.32
    const uniformity = entropy / maxEntropy;

    // 卡方检验均匀性
    const expected = n / 10;
    let chiSquare = 0;
    for (let i = 0; i <= 9; i++) {
      chiSquare += Math.pow(counts[i] - expected, 2) / expected;
    }

    // 可疑度：熵越低（分布越不均匀）越可疑
    // χ²(0.05, 9) ≈ 16.92
    const suspicionScore = Math.min(100, Math.round((1 - uniformity) * 80 + (chiSquare > 16.92 ? 20 : 0)));
    const status = suspicionScore > 60 ? 'danger' : suspicionScore > 40 ? 'warning' : 'ok';

    return {
      n,
      entropy: Math.round(entropy * 100) / 100,
      uniformity: Math.round(uniformity * 100) / 100,
      chiSquare: Math.round(chiSquare * 100) / 100,
      suspicionScore,
      lastDigits: Object.fromEntries(
        Object.entries(counts).map(([digit, count]) => [
          digit,
          {
            count,
            percent: Math.round((count / n) * 1000) / 10,
            expected: Math.round(expected * 10) / 10
          }
        ])
      ),
      status
    };
  },

  /**
   * 检查4：组间方差一致性
   * @param {number[][]} groups
   * @returns {{groupStats: object[], cvOfSD: number, suspicionScore: number}}
   */
  checkVarianceConsistency(groups) {
    if (!groups || groups.length < 2) {
      return {
        groupStats: [],
        cvOfSD: 0,
        suspicionScore: 0,
        status: 'na'
      };
    }

    const groupStats = groups.map((group, idx) => {
      const n = group.length;
      const mean = group.reduce((sum, v) => sum + v, 0) / n;
      const variance = group.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / n;
      const sd = Math.sqrt(variance);
      
      return {
        groupIndex: idx + 1,
        n,
        mean: Math.round(mean * 1000) / 1000,
        sd: Math.round(sd * 1000) / 1000
      };
    });

    // 计算标准差的变异系数（CV）
    const sds = groupStats.map(g => g.sd).filter(sd => sd > 0);
    if (sds.length < 2) {
      return { groupStats, cvOfSD: 0, suspicionScore: 0, status: 'insufficient' };
    }

    const meanSD = sds.reduce((sum, sd) => sum + sd, 0) / sds.length;
    const varianceOfSD = sds.reduce((sum, sd) => sum + Math.pow(sd - meanSD, 2), 0) / sds.length;
    const sdOfSD = Math.sqrt(varianceOfSD);
    const cvOfSD = meanSD > 0 ? (sdOfSD / meanSD) : 0;

    // 可疑度：CV < 0.05 高度可疑（方差过于一致）
    let suspicionScore = 0;
    if (cvOfSD < 0.05) suspicionScore = 90;
    else if (cvOfSD < 0.1) suspicionScore = 70;
    else if (cvOfSD < 0.2) suspicionScore = 40;
    else suspicionScore = 10;

    const status = suspicionScore > 70 ? 'danger' : suspicionScore > 40 ? 'warning' : 'ok';

    return {
      groupStats,
      cvOfSD: Math.round(cvOfSD * 1000) / 1000,
      meanSD: Math.round(meanSD * 1000) / 1000,
      suspicionScore,
      status
    };
  },

  /**
   * 综合分析
   * @param {string} input
   * @returns {object}
   */
  analyze(input) {
    const parsed = this.parseInput(input);
    if (parsed.parseError) {
      return { error: parsed.parseError };
    }

    const { values, groups, tokens } = parsed;
    
    if (values.length < 10) {
      return { error: '样本量不足（至少需要 10 个数值，现在 ' + values.length + ' 个）' };
    }

    const duplicates = this.checkDuplicates(values, tokens);
    const benford = this.checkBenford(values);
    const lastDigits = this.checkLastDigits(values, tokens);
    const variance = this.checkVarianceConsistency(groups);

    // 加权总分：重复 40%、本福德 25%、尾数 20%、方差 15%；
    // 不适用 / 样本不足的项不计入，其余项按原权重比例放大到 100%
    const APPLICABLE = ['ok', 'warning', 'danger'];
    const parts = [
      { key: 'duplicates', w: 0.4, c: duplicates },
      { key: 'benford', w: 0.25, c: benford },
      { key: 'lastDigits', w: 0.2, c: lastDigits },
      { key: 'variance', w: 0.15, c: variance }
    ].filter(p => APPLICABLE.includes(p.c.status));
    const wSum = parts.reduce((a, p) => a + p.w, 0);
    const weights = {};
    let totalScore = 0;
    for (const p of parts) {
      weights[p.key] = p.w / wSum;
      totalScore += p.c.suspicionScore * p.w / wSum;
    }
    totalScore = Math.round(totalScore);
    
    // 档位：总分 > 70，或有 2 项及以上「异常」→ 高度可疑；总分 > 40，或有 1 项「异常」→ 需要注意
    const dangerCount = parts.filter(p => p.c.status === 'danger').length;
    const overallStatus = (totalScore > 70 || dangerCount >= 2) ? 'danger'
      : (totalScore > 40 || dangerCount >= 1) ? 'warning' : 'ok';

    return {
      sampleSize: values.length,
      groupCount: groups ? groups.length : 1,
      totalScore,
      overallStatus,
      dangerCount,
      weights,
      checks: {
        duplicates,
        benford,
        lastDigits,
        variance
      }
    };
  }
};

// Node.js 导出
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DataSpotter;
}

// 浏览器全局
if (typeof window !== 'undefined') {
  window.DataSpotter = DataSpotter;
}
