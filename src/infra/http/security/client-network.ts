import { isIPv6 } from 'net';

// The eight groups of an IPv6 address as numbers, "::" and a dotted end
// included.
const groupsOf = (address: string): number[] => {
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(address);
  const hex = dotted
    ? `${dotted[1]}${((+dotted[2] << 8) | +dotted[3]).toString(16)}:${((+dotted[4] << 8) | +dotted[5]).toString(16)}`
    : address;
  const [left, right] = hex
    .split('::')
    .map((side) =>
      side ? side.split(':').map((group) => parseInt(group, 16)) : [],
    );
  if (right === undefined) return left;
  return [
    ...left,
    ...new Array(8 - left.length - right.length).fill(0),
    ...right,
  ];
};

/**
 * What a rate limit counts as one client address. An IPv6 address counts as
 * its /64 network, since one connection owns the whole of it, and an IPv4
 * address written as IPv6 counts as the IPv4 address.
 */
export const clientNetwork = (ip: string | undefined): string => {
  const address = `${ip ?? ''}`.split('%')[0].toLowerCase();
  if (!isIPv6(address)) return address;
  const groups = groupsOf(address);
  const mapped =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (mapped) {
    return [
      groups[6] >> 8,
      groups[6] & 255,
      groups[7] >> 8,
      groups[7] & 255,
    ].join('.');
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(':')}::/64`;
};
