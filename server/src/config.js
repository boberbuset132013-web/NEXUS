'use strict';

const path = require('path');

module.exports = {
  port: +(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  baseUrl: process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`,
  
  secureCookies: process.env.SECURE_COOKIES === 'true',
  cookieDomain: process.env.COOKIE_DOMAIN || '',
  sessionSecret: process.env.SESSION_SECRET || 'nexus-dev-secret-change-in-production',
  sessionMaxAge: +(process.env.SESSION_MAX_AGE || 2592000000),
  
  dbPath: process.env.DB_PATH || path.join(__dirname, '../data/nexus.db'),
  
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  githubClientId: process.env.GITHUB_CLIENT_ID || '',
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET || '',
  
  rateLimitWindow: +(process.env.RATE_LIMIT_WINDOW || 60000),
  rateLimitMax: +(process.env.RATE_LIMIT_MAX || 100),
  
  sessionIdleMinutes: +(process.env.SESSION_IDLE_MINUTES || 30),
  sessionMaxMinutes: +(process.env.SESSION_MAX_MINUTES || 60),
  sessionVncPort: +(process.env.SESSION_VNC_PORT || 5900),
  sessionDockerImage: process.env.SESSION_DOCKER_IMAGE || 'nexus-browser:latest',
  
  demoPurchases: process.env.DEMO_PURCHASES === 'true',
  
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV !== 'production'
};
