import { clientNetwork } from './client-network';

describe('clientNetwork', () => {
  it('keeps an IPv4 address as it is', () => {
    expect(clientNetwork('203.0.113.9')).toBe('203.0.113.9');
  });

  it('reads an IPv4 address written as IPv6 as that IPv4 address', () => {
    expect(clientNetwork('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(clientNetwork('::FFFF:cb00:7109')).toBe('203.0.113.9');
    expect(clientNetwork('0:0:0:0:0:ffff:cb00:7109')).toBe('203.0.113.9');
  });

  it('counts every address of an IPv6 /64 as the same', () => {
    const network = '2001:db8:1:2::/64';
    for (const address of [
      '2001:db8:1:2::1',
      '2001:0DB8:0001:0002:ffff:ffff:ffff:ffff',
      '2001:db8:1:2:a:b:c:d',
      '2001:db8:1:2::',
      '2001:db8:1:2::1%eth0',
    ]) {
      expect(clientNetwork(address)).toBe(network);
    }
  });

  it('tells two /64 networks apart', () => {
    expect(clientNetwork('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64');
    expect(clientNetwork('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(clientNetwork('::1')).toBe('0:0:0:0::/64');
  });

  it('gives one value to a missing or strange address', () => {
    expect(clientNetwork(undefined)).toBe('');
    expect(clientNetwork('not an address')).toBe('not an address');
  });
});
