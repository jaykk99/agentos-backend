const test = require('node:test');
const assert = require('node:assert/strict');
const { isPrivateIp, validateTargetUrl } = require('../lib/app.js');

// The guard must judge the address the stack will actually connect to.
// IPv6 has several written forms for the same address, and several prefixes
// that embed a real IPv4 address in their last 32 bits — a string check
// against '::1' / '::ffff:<dotted quad>' misses all of them.
test('isPrivateIp catches IPv6 forms that embed a private IPv4 address', () => {
  const blocked = [
    '::ffff:7f00:1', // IPv4-mapped loopback, hex tail
    '::ffff:7f00:0001', // same, zero-padded hextet
    '::ffff:0a00:1', // IPv4-mapped 10.0.0.1, hex tail
    '::ffff:c0a8:101', // IPv4-mapped 192.168.1.1, hex tail
    '::ffff:0:7f00:1', // IPv4-translated (SIIT) loopback
    '::7f00:1', // IPv4-compatible loopback, hex tail
    '64:ff9b::7f00:1', // NAT64 well-known prefix, hex tail
    '64:ff9b::127.0.0.1', // NAT64 well-known prefix, dotted tail
    '0:0:0:0:0:0:0:1', // loopback, uncompressed
    '0:0:0:0:0:0:0:0', // unspecified, uncompressed
  ];
  for (const ip of blocked) assert.equal(isPrivateIp(ip), true, ip);
});

test('isPrivateIp still allows public addresses', () => {
  for (const ip of ['8.8.8.8', '2001:db8::1', '64:ff9b::808:808', '2606:4700:4700::1111']) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

test('isPrivateIp keeps the previously covered ranges', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255',
    '192.168.0.1', '169.254.1.1', '0.0.0.0', '100.64.0.5',
    '::1', '::', '::ffff:127.0.0.1', 'fe80::1', 'fe90::1', 'febf::1',
    'fc00::1', 'fd00::1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ['172.15.255.255', '172.32.0.1', '100.63.255.255', '100.128.0.1', '192.169.0.1']) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

test('validateTargetUrl rejects IPv6 loopback literals as private, not unresolvable', async () => {
  for (const raw of ['http://[::ffff:7f00:1]/', 'http://[0:0:0:0:0:0:0:1]/',
    'http://[::ffff:0a00:1]/', 'http://[64:ff9b::7f00:1]/']) {
    const r = await validateTargetUrl(raw);
    assert.equal(r.ok, false, raw);
    assert.match(r.reason, /private\/loopback/, raw);
  }
});

test('validateTargetUrl accepts a public IPv6 literal', async () => {
  const r = await validateTargetUrl('http://[2001:db8::1]/');
  assert.equal(r.ok, true);
});

test('validateTargetUrl accepts public IPv4 literals and blocks numeric forms', async () => {
  assert.equal((await validateTargetUrl('http://8.8.8.8/')).ok, true);
  assert.equal((await validateTargetUrl('http://203.0.113.10/')).ok, true);
  for (const raw of ['http://0x7f.0.0.1/', 'http://2130706433/', 'http://0177.0.0.1/', 'http://127.0.0.1./']) {
    assert.equal((await validateTargetUrl(raw)).ok, false, raw);
  }
});
