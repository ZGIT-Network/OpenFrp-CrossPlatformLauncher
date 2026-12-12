import { marked } from 'marked';

// 先提交输入中的域名，再让标签换行，防止弹窗在按下和松开按钮之间移动。
export const editorButtonProps = {
  focusable: true,
  onMousedown(event: MouseEvent) {
    if (document.activeElement?.closest('.proxy-editor .domain-field')) event.preventDefault();
  },
};

export function nodePlainText(value?: string): string {
  if (!value) return '';
  const template = document.createElement('template');
  template.innerHTML = marked.parseInline(value, { async: false });
  return (template.content.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function nodeTitle(node: Struct.Node): string {
  return nodePlainText(node.style_name || node.name);
}

export function tunnelDomains(proxy: Struct.UserProxy): string[] {
  const domains = Array.isArray(proxy.domain_list) ? proxy.domain_list : proxyDomains(proxy.domain || '');
  return normalizeDomains(domains);
}

export function normalizeDomains(values: string[]): string[] {
  return [...new Set(values.flatMap(value => value.split(/[,，\r\n]+/)).map(value => value.trim()).filter(Boolean))];
}

export function hostAndPort(host: string, port: number): string {
  return `${host.includes(':') && !host.startsWith('[') ? `[${host}]` : host}:${port}`;
}

export function proxyRemoteAddress(proxy: Struct.UserProxy): string {
  const addresses = (proxy.connectAddress || '').trim();
  if (!addresses || !['tcp', 'udp'].includes(proxy.proxyType.toLowerCase()) || proxy.remotePort <= 0) {
    return addresses;
  }
  return addresses.split('\n').map(value => {
    const address = value.trim();
    if (!address || /^\[[^\]]+\]:\d+$/.test(address) || /^[^:]+:\d+$/.test(address)) return address;
    return hostAndPort(address, proxy.remotePort);
  }).join('\n');
}

function proxyDomains(value: string): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((domain): domain is string => typeof domain === 'string');
    if (typeof parsed === 'string') return [parsed];
  } catch {
    return value.split(',').map(domain => domain.trim()).filter(Boolean);
  }
  return [];
}

export function groupAllowsNode(group: string, node: Struct.Node): boolean {
  return node.group.split(';').some(value => value.trim() === group);
}
