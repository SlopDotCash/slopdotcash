import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { acceptWebSocket } from "../server.ts";

const maskedFrame = (opcode: number, payload: Buffer): Buffer => {
  const mask = Buffer.from([1, 2, 3, 4]);
  const masked = Buffer.from(payload.map((byte, i) => byte ^ mask[i % 4]!));
  return Buffer.concat([Buffer.from([0x80 | opcode, 0x80 | payload.byteLength]), mask, masked]);
};

const connect = () => {
  const socket = new EventEmitter() as EventEmitter & {
    destroyed: boolean; written: Buffer[]; write: (chunk: Buffer) => boolean; end: () => void; destroy: () => void;
  };
  socket.destroyed = false;
  socket.written = [];
  socket.write = (chunk: Buffer) => { socket.written.push(Buffer.from(chunk)); return true; };
  socket.end = () => {};
  socket.destroy = () => { socket.destroyed = true; };
  const texts: string[] = [];
  const closes: Array<{ code: number; reason: string }> = [];
  acceptWebSocket(
    { headers: { "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" } } as never,
    socket as never,
    { onText: (text) => { texts.push(text); }, onClose: (code, reason) => { closes.push({ code, reason }); } },
  );
  socket.written.length = 0;
  return { socket, texts, closes };
};

describe("acceptWebSocket", () => {
  it("fails a text message that is not UTF-8 instead of delivering replacement characters", () => {
    const bad = connect();
    bad.socket.emit("data", maskedFrame(0x1, Buffer.from([0xff, 0xfe])));
    expect(bad.texts).toEqual([]);
    expect(bad.closes).toEqual([{ code: 1007, reason: "invalid_utf8" }]);
    expect(bad.socket.written[0]?.[0]).toBe(0x88);
    expect(bad.socket.written[0]?.readUInt16BE(2)).toBe(1007);

    const good = connect();
    good.socket.emit("data", maskedFrame(0x1, Buffer.from("héllo", "utf8")));
    expect(good.texts).toEqual(["héllo"]);
    expect(good.closes).toEqual([]);
  });
});
