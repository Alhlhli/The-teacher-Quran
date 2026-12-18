'use strict';
const { createServer } = require('../tools/server.cjs');
const requests = [];
const server = createServer({ onRequest: name => requests.push(name) });
module.exports = {server, requests};
