// Preload for tests: sets environment before any app module (config.js reads it once at import).
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'test-client.apps.googleusercontent.com';
process.env.OWNER_EMAILS = process.env.OWNER_EMAILS || 'owner@example.com';
