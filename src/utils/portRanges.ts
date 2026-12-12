export interface PortRange {
  start: number;
  end: number;
}

function mergePortRanges(ranges: PortRange[]): PortRange[] {
  const merged: PortRange[] = [];
  for (const range of ranges.sort((a, b) => a.start - b.start)) {
    const previous = merged[merged.length - 1];
    if (previous && range.start <= previous.end + 1) previous.end = Math.max(previous.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

export function parseAllowedPortRanges(value: string): PortRange[] {
  if (!value) return [{ start: 20000, end: 65535 }];
  const parts = value.split('U');
  const bounds = value.replace(/[()]/g, '').split(',');
  const ranges: PortRange[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    const match = trimmed.match(/^(\[|\()(\d+)\s*,\s*(\d+)(\]|\))$/);
    if (!match || match[0] !== trimmed) {
      throw new Error('当前节点使用自定义端口区间，请手动填写远程端口');
    }
    const lower = Number(match[2]);
    const upper = Number(match[3]);
    if (!Number.isSafeInteger(lower) || !Number.isSafeInteger(upper)) {
      throw new Error('节点端口范围无效，请联系管理员');
    }
    // 后端对单一区间额外放行与原始边界字符串相等的端口
    const includeStart = match[1] === '[' || (parts.length === 1 && bounds[0] === String(lower));
    const includeEnd = match[4] === ']' || (parts.length === 1 && bounds[1] === String(upper));
    const start = Math.max(1, lower + (includeStart ? 0 : 1));
    const end = Math.min(65535, upper - (includeEnd ? 0 : 1));
    if (start <= end) ranges.push({ start, end });
  }
  return mergePortRanges(ranges);
}

export function randomAllowedPort(value: string, skippedPorts: number[]): number {
  const ranges = parseAllowedPortRanges(value);
  const skipped = [...new Set(skippedPorts)].sort((a, b) => a - b);
  const choices = ranges.map(range => {
    const excluded = skipped.filter(port => port >= range.start && port <= range.end);
    return { ...range, excluded, count: range.end - range.start + 1 - excluded.length };
  });
  const count = choices.reduce((total, range) => total + range.count, 0);
  if (count <= 0) {
    throw new Error('当前范围没有可随机选择的端口，请手动填写远程端口');
  }
  let offset = Math.floor(Math.random() * count);
  for (const range of choices) {
    if (offset >= range.count) {
      offset -= range.count;
      continue;
    }
    let port = range.start + offset;
    for (const excluded of range.excluded) {
      if (port < excluded) break;
      port++;
    }
    return port;
  }
  throw new Error('无法随机选择远程端口，请手动填写');
}
