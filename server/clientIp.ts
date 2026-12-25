/** The player's real address. The site sits behind Cloudflare, so req.ip is Cloudflare's server, not the player. */
import net from 'node:net';

const cloudflare = new net.BlockList();
for (const cidr of [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
]) {
  const [ip, bits] = cidr.split('/');
  cloudflare.addSubnet(ip, Number(bits), ip.includes(':') ? 'ipv6' : 'ipv4');
}
const internal = new net.BlockList();
for (const [ip, bits] of [['10.0.0.0', 8], ['127.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10]] as const) {
  internal.addSubnet(ip, bits, 'ipv4');
}
internal.addAddress('::1', 'ipv6');
internal.addSubnet('fc00::', 7, 'ipv6');

const clean = (v: unknown) => String(v || '').trim().replace(/^::ffff:/, '');

/** True for an address that says nothing about who the player is (a proxy, our own network, or junk). */
export function isProxyIp(raw: string): boolean {
  const ip = clean(raw);
  const family = net.isIP(ip);
  if (!family) return true;
  const type = family === 6 ? 'ipv6' : 'ipv4';
  return cloudflare.check(ip, type) || internal.check(ip, type);
}

/** Read the forwarding chain from our end backwards: the first address that is not a proxy is the player. */
export function clientIp(req: { headers?: Record<string, unknown>; ip?: string }): string {
  const chain = String(req.headers?.['x-forwarded-for'] || '').split(',').map(clean).reverse();
  for (const ip of [clean(req.ip), ...chain, clean(req.headers?.['cf-connecting-ip'])]) {
    if (!isProxyIp(ip)) return ip;
  }
  return '';
}

/** Modern Android Chrome reports "Android 10; K" for every phone, so it identifies nobody. */
export function isGenericAgent(ua: string): boolean {
  return /Android 10; K\)|iPhone; CPU iPhone OS|Windows NT 10\.0|Macintosh; Intel Mac OS X 10_15_7/.test(ua);
}
