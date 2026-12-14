const { WebSocketServer } = require('/tmp/wsd/node_modules/ws');
const raw = new WebSocketServer({ port: 7701 });
raw.on('connection', ws => { ws.send('\x1b[31mRED\x1b[0m \x1b[1;32mGREEN\x1b[0m \x1b[38;5;208morange\x1b[0m\r\nline2\r\n$ '); ws.on('message', m => ws.send(Buffer.concat([Buffer.from('echo:'), Buffer.from(m)]))); });
const tt = new WebSocketServer({ port: 7702, handleProtocols: p => [...p][0] });
tt.on('connection', ws => { ws.on('message', m => { const b = Buffer.from(m); if (b[0] === 123) { ws.send(Buffer.concat([Buffer.from('0'), Buffer.from('ttyd ready ' + b.toString() + '\r\n')])); } else if (b[0] === 48) ws.send(Buffer.concat([Buffer.from('0'), Buffer.from('got:'), b.subarray(1)])); }); });
