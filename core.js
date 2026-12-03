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
      const colCount = firstLineParts.length;
      
      for (let col = 0; col < colCount; col++) {
        groups[col] = [];
      }
      
      for (const line of lines) {
        const parts = line.split(/[\t,]/).map(p => p.trim());
        for (let col = 0; col < Math.min(colCount, parts.length); col++) {
          const val = parseFloat(parts[col]);
          if (!isNaN(val)) {
            groups[col].push(val);
          }
        }
      }
      
      // 过滤空组
      const validGroups = groups.filter(g => g.length > 0);
      const allValues = validGroups.flat();
      
      return {
        values: allValues,
        groups: validGroups.length > 1 ? validGroups : null,
        parseError: null
      };
    }
    
    // 单列格式（空格或换行分隔）
    const values = [];
    for (const line of lines) {
      const parts = line.split(/\s+/);
      for (const part of parts) {
        const val = parseFloat(part);
        if (!isNaN(val)) {
          values.push(val);
        }
      }
    }
    
    if (values.length === 0) {
      return { values: [], groups: null, parseError: '未找到有效数字' };
    }
    
    return { values, groups: null, parseError: null };
  },

  /**
   * 检查1：重复值频率
   * @param {number[]} values
   * @returns {{duplicateGroups: number, maxRepeat: number, suspicionScore: number, details: object[]}}
   */
  checkDuplicates(values) {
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
    for (const val of values) {
      countMap.set(val, (countMap.get(val) || 0) + 1);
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
        suspicionScore = 70;
      } else {
        // 综合考虑重复组数和最大重复数（调整权重使分数更温和）
        suspicionScore = Math.min(100, groupRatio * 50 + maxRepeatRatio * 150);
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
    // 过滤掉0和负数，提取首位数字
    const firstDigits = values
      .filter(v => v !== 0)
      .map(v => parseInt(String(Math.abs(v))[0]));

    if (firstDigits.length < 30) {
      return {
        chiSquare: 0,
        pValue: 1,
        conformity: 'insufficient',
        suspicionScore: 0,
        distribution: {},
        status: 'insufficient'
      };
    }

    // 本福德理论分布
    const benfordTheory = {
      1: 0.301, 2: 0.176, 3: 0.125, 4: 0.097, 5: 0.079,
      6: 0.067, 7: 0.058, 8: 0.051, 9: 0.046
    };

    // 实际分布
    const observed = {};
    for (let i = 1; i <= 9; i++) observed[i] = 0;
    for (const digit of firstDigits) {
      if (digit >= 1 && digit <= 9) observed[digit]++;
    }

    // 卡方检验
    let chiSquare = 0;
    const n = firstDigits.length;
    for (let i = 1; i <= 9; i++) {
      const expected = n * benfordTheory[i];
      chiSquare += Math.pow(observed[i] - expected, 2) / expected;
    }

    // 简化的p-value估算（df=8）
    // 临界值：χ²(0.05, 8) ≈ 15.51, χ²(0.01, 8) ≈ 20.09
    let pValue = 1;
    if (chiSquare > 20.09) pValue = 0.01;
    else if (chiSquare > 15.51) pValue = 0.05;
    else if (chiSquare > 10) pValue = 0.25;
    else pValue = 0.5;

    const conformity = chiSquare < 10 ? 'good' : chiSquare < 15.51 ? 'fair' : chiSquare < 20.09 ? 'poor' : 'very_poor';
    
    // 可疑度：χ²越大越可疑
    const suspicionScore = Math.min(100, Math.round((chiSquare / 25) * 100));
    const status = suspicionScore > 70 ? 'danger' : suspicionScore > 50 ? 'warning' : 'ok';

    return {
      chiSquare: Math.round(chiSquare * 100) / 100,
      pValue: Math.round(pValue * 1000) / 1000,
      conformity,
      suspicionScore,
      distribution: Object.fromEntries(
        Object.entries(observed).map(([digit, count]) => {
          const digitNum = parseInt(digit);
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
  checkLastDigits(values) {
    if (values.length < 20) {
      return {
        entropy: 0,
        uniformity: 0,
        suspicionScore: 0,
        lastDigits: {},
        status: 'insufficient'
      };
    }

    // 提取个位数字（整数部分的个位）
    const lastDigits = values.map(v => Math.abs(Math.floor(v)) % 10);
    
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

    const { values, groups } = parsed;
    
    if (values.length < 10) {
      return { error: '样本量不足（至少需要 10 个数值）' };
    }

    const duplicates = this.checkDuplicates(values);
    const benford = this.checkBenford(values);
    const lastDigits = this.checkLastDigits(values);
    const variance = this.checkVarianceConsistency(groups);

    // 加权总分（重复40%、本福德25%、尾数20%、方差15%）
    let totalScore = duplicates.suspicionScore * 0.4;
    
    if (benford.status !== 'insufficient') {
      totalScore += benford.suspicionScore * 0.25;
    } else {
      // 如果本福德不适用，把权重分配给其他项
      totalScore += duplicates.suspicionScore * 0.125 + lastDigits.suspicionScore * 0.125;
    }
    
    totalScore += lastDigits.suspicionScore * 0.2;
    
    if (variance.status === 'ok' || variance.status === 'warning' || variance.status === 'danger') {
      totalScore += variance.suspicionScore * 0.15;
    } else {
      // 方差检查不可用时，权重给重复检查
      totalScore += duplicates.suspicionScore * 0.15;
    }

    totalScore = Math.round(totalScore);
    
    const overallStatus = totalScore > 70 ? 'danger' : totalScore > 40 ? 'warning' : 'ok';

    return {
      sampleSize: values.length,
      groupCount: groups ? groups.length : 1,
      totalScore,
      overallStatus,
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
