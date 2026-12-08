// A stand-in for the local Claude connector (bridge/), for tests only. Listens on 127.0.0.1:<port>, accepts the
// extension's hello with <token>, then reads one JSON command per stdin line ({"cmd": "...", "args": {...}}),
// sends it to the extension and prints the reply as one JSON line. Nothing leaves the machine.
// Usage: node tests/fake_connector.mjs <port> <token>
import {createRequire} from "node:module";
import readline from "node:readline";
const require = createRequire(import.meta.url);
const {WebSocketServer} = require("../bridge/node_modules/ws");

const [port, token] = [Number(process.argv[2]), process.argv[3]];
const wss = new WebSocketServer({host: "127.0.0.1", port});
let sock = null;
let nextId = 1;
const waiting = new Map();

wss.on("connection", (ws) => {
	ws.on("message", (data) => {
		const msg = JSON.parse(String(data));
		if (msg.type === "hello") {
			if (msg.token !== token) return ws.send(JSON.stringify({type: "hello_error"}));
			sock = ws;
			ws.send(JSON.stringify({type: "hello_ok"}));
			console.log(JSON.stringify({event: "connected"}));
		} else if (typeof msg.id === "number" && waiting.has(msg.id)) {
			waiting.get(msg.id)(msg);
			waiting.delete(msg.id);
		}
	});
});
console.log(JSON.stringify({event: "listening"}));

const rl = readline.createInterface({input: process.stdin});
rl.on("line", (line) => {
	const {cmd, args = {}, timeout = 8000} = JSON.parse(line);
	if (!sock) return console.log(JSON.stringify({cmd, error: "not connected"}));
	const id = nextId++;
	const timer = setTimeout(() => {
		waiting.delete(id);
		console.log(JSON.stringify({cmd, pending: true}));
	}, timeout);
	waiting.set(id, (reply) => {
		clearTimeout(timer);
		console.log(JSON.stringify({cmd, ...reply}));
	});
	sock.send(JSON.stringify({id, cmd, args}));
});
rl.on("close", () => process.exit(0));
