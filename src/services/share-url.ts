export function absolute_share_url(value: string, base_url = location.origin): string {
    const input = (value || '').trim();
    if (!input) return '';
    const candidate = /^([a-z][a-z\d+.-]*:|\/)/i.test(input) ? input : 'https://' + input;
    const url = new URL(candidate, base_url);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') ||
        !url.hostname || url.hostname === 'http' || url.hostname === 'https') {
        throw new Error('A valid HTTP or HTTPS share URL is required');
    }
    return url.href;
}
