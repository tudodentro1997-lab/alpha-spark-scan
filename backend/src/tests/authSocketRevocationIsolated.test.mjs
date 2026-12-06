import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import WebSocket from 'ws';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { harness } from './securityPrelaunch20261025/harness.mjs';

test('protected socket delivery checks identity and session revocation', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  let server, service;
  const sockets = [];
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function waitFor(condition) {
    const deadline = Date.now() + 5000;
    while (!condition()) { if (Date.now() > deadline) throw new Error('LOCAL_SOCKET_TIMEOUT'); await delay(10); }
  }
  try {
    const rt = await harness(db.connection);
    const { User } = await rt.ns('backend/src/models/User.js');
    const admin = await User.create({ uid: 'fixture-admin', email: rt.env.ADMIN_EMAIL });
    const regular = await User.create({ uid: 'fixture-regular', email: 'socket-user@example.invalid' });
    const token = user => jwt.sign({ userId: String(user._id), email: user.email, tokenVersion: 0, tokenUse: 'access' }, rt.env.JWT_SECRET, { expiresIn: '5m' });
    server = http.createServer(express()); server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    rt.config.corsOrigin = base; rt.config.allowedOrigin = base;
    service = (await rt.ns('backend/src/services/websocket/index.js')).webSocketService;
    service.initialize(server);
    async function connect(credential) {
      const socket = new WebSocket(base.replace('http:', 'ws:') + '/ws', { origin: base,
        headers: credential ? { Authorization: `Bearer ${credential}` } : {} });
      sockets.push(socket); const messages = []; let failure;
      socket.on('message', message => messages.push(JSON.parse(message.toString())));
      socket.on('error', error => { failure = error; });
      await waitFor(() => failure || messages.some(message => message.type === 'CONNECTED'));
      if (failure) throw failure;
      return { socket, messages };
    }
    const privileged = await connect(token(admin));
    const ordinary = await connect(token(regular));
    const anonymous = await connect();
    for (const client of [privileged, ordinary, anonymous]) client.socket.send(JSON.stringify({ type: 'SUBSCRIBE', data: { channel: 'scans' } }));
    await delay(100);
    await service.broadcast('SCAN_RESULT', { entry: 123 }, 'scans');
    await waitFor(() => privileged.messages.some(message => message.type === 'SCAN_RESULT'));
    await t.test('administrator receives permitted event', () => assert.ok(privileged.messages.some(message => message.type === 'SCAN_RESULT')));
    await t.test('ordinary account and anonymous socket do not receive protected event', () => {
      assert.equal(ordinary.messages.some(message => message.type === 'SCAN_RESULT'), false);
      assert.equal(anonymous.messages.some(message => message.type === 'SCAN_RESULT'), false);
    });
    await User.updateOne({ _id: admin._id }, { $inc: { tokenVersion: 1 } });
    await service.broadcast('SCAN_RESULT', { entry: 456 }, 'scans');
    await delay(100);
    await t.test('revoked administrator does not receive subsequent event', () => {
      assert.equal(privileged.messages.some(message => message.type === 'SCAN_RESULT' && message.data.entry === 456), false);
    });
  } finally {
    for (const socket of sockets) socket.terminate();
    if (service) { clearInterval(service.heartbeatInterval); service.wss?.close(); }
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await db.close();
  }
});
