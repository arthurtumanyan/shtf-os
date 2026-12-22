#!/usr/bin/env python3
# SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
"""Minimal STUN server for SHTF OS direct links (RFC 5389, Binding requests only).

A STUN server tells a browser its public address and port as seen from the internet, so two browsers
behind home routers can connect directly. It carries no messages and stores nothing.

    python3 stun-server.py                       # UDP 3478 on all IPv4 addresses
    python3 stun-server.py --port 3478 --bind ::  # IPv4 and IPv6

Standard library only, Python 3.8 or later. See stun-server.md for set-up.
"""
import argparse
import asyncio
import ipaddress
import socket
import struct
import time

MAGIC = 0x2112A442
BINDING_REQUEST, BINDING_SUCCESS = 0x0001, 0x0101
XOR_MAPPED_ADDRESS = 0x0020
RATE, BURST, MAX_TRACKED = 10.0, 20.0, 50000      # per source address: requests per second, burst, table size


def build_response(data, addr):
    """Return the Binding success response for a valid Binding request, else None."""
    if len(data) < 20 or data[0] & 0xC0:
        return None
    mtype, mlen, cookie = struct.unpack('!HHI', data[:8])
    if mtype != BINDING_REQUEST or cookie != MAGIC or mlen != len(data) - 20 or mlen % 4:
        return None
    txid = data[8:20]
    ip = ipaddress.ip_address(addr[0])
    if ip.version == 6 and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    port = addr[1] ^ (MAGIC >> 16)
    if ip.version == 4:
        value = struct.pack('!BBH', 0, 1, port) + struct.pack('!I', int(ip) ^ MAGIC)
    else:
        mask = struct.pack('!I', MAGIC) + txid
        value = struct.pack('!BBH', 0, 2, port) + bytes(a ^ b for a, b in zip(ip.packed, mask))
    attr = struct.pack('!HH', XOR_MAPPED_ADDRESS, len(value)) + value
    return struct.pack('!HHI', BINDING_SUCCESS, len(attr), MAGIC) + txid + attr


class Limiter:
    """Token bucket per source address, so the server cannot be used to flood a third party."""
    def __init__(self):
        self.t = {}

    def allow(self, key, now=None):
        now = time.monotonic() if now is None else now
        tok, last = self.t.get(key, (BURST, now))
        tok = min(BURST, tok + (now - last) * RATE)
        ok = tok >= 1.0
        if len(self.t) >= MAX_TRACKED and key not in self.t:
            self.t = {k: v for k, v in self.t.items() if now - v[1] < 10}
            if len(self.t) >= MAX_TRACKED:
                return False
        self.t[key] = (tok - 1.0 if ok else tok, now)
        return ok


class Stun(asyncio.DatagramProtocol):
    def __init__(self):
        self.lim, self.served, self.dropped = Limiter(), 0, 0

    def connection_made(self, transport):
        self.transport = transport

    def datagram_received(self, data, addr):
        resp = build_response(data, addr) if self.lim.allow(addr[0]) else None
        if resp:
            self.served += 1
            self.transport.sendto(resp, addr)
        else:
            self.dropped += 1


async def serve(bind, port, report):
    loop = asyncio.get_running_loop()
    fam = socket.AF_INET6 if ':' in bind else socket.AF_INET
    sock = socket.socket(fam, socket.SOCK_DGRAM)
    if fam == socket.AF_INET6:
        sock.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
    sock.bind((bind, port))
    proto = Stun()
    await loop.create_datagram_endpoint(lambda: proto, sock=sock)
    print('STUN server listening on UDP %s:%d' % (bind, sock.getsockname()[1]), flush=True)
    while True:
        await asyncio.sleep(report or 3600)
        if report:
            print('served %d, dropped %d' % (proto.served, proto.dropped), flush=True)


def main():
    ap = argparse.ArgumentParser(description='Minimal STUN server (Binding requests only).')
    ap.add_argument('--bind', default='0.0.0.0', help='address to listen on (default 0.0.0.0; use :: for IPv4 and IPv6)')
    ap.add_argument('--port', type=int, default=3478, help='UDP port (default 3478)')
    ap.add_argument('--report', type=int, default=0, metavar='SECONDS', help='print request counts every N seconds (no addresses are logged)')
    a = ap.parse_args()
    try:
        asyncio.run(serve(a.bind, a.port, a.report))
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
