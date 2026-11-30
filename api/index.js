/* Vercel entry point: every /api/... request is handled by server.js (Postgres mode, set DATABASE_URL in the Vercel project). */
module.exports = require('../server.js');
