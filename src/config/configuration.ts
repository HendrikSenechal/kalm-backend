// CORS_ORIGINS as a JSON list or, since hosting panels often strip the
// quotes, a plain comma-separated list (brackets and quotes are ignored)
export function parseOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .replace(/[[\]"']/g, '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const trimSlash = (url: string | undefined) => (url ?? '').replace(/\/$/, '');

const list = (value: string | undefined, standard: string) =>
  (value || standard)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

export default () => ({
  env: process.env.NODE_ENV,
  port: parseInt(process.env.PORT || '3100'),
  webappUrl: trimSlash(process.env.WEBAPP_URL),
  apiUrl: trimSlash(process.env.API_URL),
  cors: {
    origins: parseOrigins(process.env.CORS_ORIGINS),
    maxAge: parseInt(process.env.CORS_MAX_AGE || String(3 * 60 * 60)),
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  auth: {
    maxDelay: parseInt(process.env.AUTH_MAX_DELAY || '2000'),
    hashLength: parseInt(process.env.AUTH_HASH_LENGTH || '32'),
    timeCost: parseInt(process.env.AUTH_HASH_TIME_COST || '6'),
    memoryCost: parseInt(process.env.AUTH_HASH_MEMORY_COST || '65536'),
    jwt: {
      expirationInterval:
        Number(process.env.AUTH_JWT_EXPIRATION_INTERVAL) || 12 * 3600,
      rememberInterval:
        Number(process.env.AUTH_JWT_REMEMBER_INTERVAL) || 90 * 24 * 3600,
      secret: process.env.AUTH_JWT_SECRET || '',
      audience: process.env.AUTH_JWT_AUDIENCE || 'kalm',
      issuer: process.env.AUTH_JWT_ISSUER || 'kalm',
    },
  },
  push: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || '',
  },
  ai: {
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    model: process.env.AI_MODEL || 'claude-opus-5-6',
    // The free tiers, for without a Claude key; tried in order. The light
    // models: the larger ones allow only 20 requests a day, and Mi Media, on
    // the same keys, needs those
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModels: list(
      process.env.AI_GEMINI_MODELS,
      'gemini-3.5-flash-lite,gemini-3.1-flash-lite',
    ),
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqModels: list(process.env.AI_GROQ_MODELS, 'openai/gpt-oss-120b'),
  },
  // A Cloudflare R2 bucket; without its keys: a folder here
  storage: {
    endpoint:
      trimSlash(process.env.R2_ENDPOINT) ||
      (process.env.R2_ACCOUNT_ID
        ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
        : ''),
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    bucket: process.env.R2_BUCKET || '',
    folder: process.env.STORAGE_FOLDER || 'uploads',
  },
  strava: {
    clientId: process.env.STRAVA_CLIENT_ID || '',
    clientSecret: process.env.STRAVA_CLIENT_SECRET || '',
    // Only changed by tests
    url: trimSlash(process.env.STRAVA_URL) || 'https://www.strava.com',
  },
});

export interface ServerConfig {
  env: string;
  port: number;
  webappUrl: string;
  apiUrl: string;
  cors: CorsConfig;
  database: DatabaseConfig;
  auth: AuthConfig;
  push: PushConfig;
  ai: AiConfig;
  storage: StorageConfig;
  strava: StravaConfig;
}

export interface StorageConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  folder: string;
}

export interface CorsConfig {
  origins: string[];
  maxAge: number;
}

export interface DatabaseConfig {
  url: string;
}

export interface JwtConfig {
  expirationInterval: number;
  rememberInterval: number;
  secret: string;
  audience: string;
  issuer: string;
}

export interface AuthConfig {
  maxDelay: number;
  hashLength: number;
  timeCost: number;
  memoryCost: number;
  jwt: JwtConfig;
}

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface AiConfig {
  apiKey: string;
  model: string;
  geminiApiKey: string;
  geminiModels: string[];
  groqApiKey: string;
  groqModels: string[];
}

export interface StravaConfig {
  clientId: string;
  clientSecret: string;
  url: string;
}
