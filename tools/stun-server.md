# stun-server.py

A minimal STUN server (RFC 5389, Binding requests only) for SHTF OS direct links. It tells a browser the public address and port it is seen from, so two browsers behind home routers can connect. It carries no messages and stores nothing.

Standard library only. Python 3.8 or later.

## Run

```
python3 stun-server.py
python3 stun-server.py --bind :: --port 3478 --report 60
```

| Option | Default | Meaning |
|---|---|---|
| `--bind` | `0.0.0.0` | Address to listen on. `::` listens on IPv4 and IPv6. |
| `--port` | `3478` | UDP port. |
| `--report` | off | Print request counts every N seconds. No addresses are printed. |

## Set up

1. Run it on a machine that is always on, for example a Raspberry Pi.
2. On the router, forward UDP port 3478 to that machine.
3. Give the router's public address a name, for example with dynamic DNS.
4. In SHTF OS, open Messenger, press **Network** and enter `stun:name.example.org:3478`. Both people in a direct link can use the same server.

systemd unit (`/etc/systemd/system/shtf-stun.service`):

```
[Unit]
Description=SHTF STUN server
After=network-online.target

[Service]
ExecStart=/usr/bin/python3 /opt/shtf/stun-server.py --report 3600
User=nobody
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Port 3478 is above 1024, so no root rights are needed.

## Behaviour

- Answers Binding requests with XOR-MAPPED-ADDRESS (IPv4 and IPv6). Everything else is dropped without a reply.
- Reply is 32 bytes or less for IPv4, so it cannot be used to amplify traffic.
- Rate limit of 10 requests per second per source address, burst of 20.
- Needs no login and keeps no log of addresses.
- The operator of a STUN server sees the public address of every client that asks it. Use a server you run or trust.
- STUN only. If both people are behind routers that change the port for every destination, a direct link still fails and needs a TURN relay, which this does not provide.

## Test

```
python3 test/t22_stun.py
```

Needs `pip install aioice playwright` and Chrome.
