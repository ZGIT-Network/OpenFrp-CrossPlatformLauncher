// 面板同时支持两种参数名。只打开与当前请求对应的唯一授权地址。
export function authorizationUrl(address: string, requestId: string): string {
  const url = new URL(address);
  const ids = [...url.searchParams.getAll('argoaccess'), ...url.searchParams.getAll('argoAccess')];
  if (url.origin !== 'https://console.openfrp.net' || url.protocol !== 'https:' ||
      url.username || url.password || !requestId?.trim() || ids.length !== 1 || ids[0] !== requestId) {
    throw new Error('Argo 授权地址与请求不匹配');
  }
  return url.href;
}
