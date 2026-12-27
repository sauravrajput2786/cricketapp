// Both providers accept the same OpenAI-style requests.
const PROVIDERS = {
  groq: {
    keyName: 'GROQ_API_KEY',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b',
    commentaryModel: 'openai/gpt-oss-20b',
  },
  gemini: {
    keyName: 'GEMINI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-3.5-flash-lite',
    commentaryModel: 'gemini-3.1-flash-lite',
  },
};

export function loadConfig(env = process.env) {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters. See .env.example.');
  }
  const provider = env.LLM_PROVIDER || 'groq';
  if (!PROVIDERS[provider]) throw new Error(`LLM_PROVIDER must be one of: ${Object.keys(PROVIDERS).join(', ')}`);
  const preset = PROVIDERS[provider];

  return {
    production: env.NODE_ENV === 'production',
    port: Number(env.PORT || 4000),
    mongoUri: env.MONGODB_URI,
    redisUrl: env.REDIS_URL,
    jwtSecret: env.JWT_SECRET,
    admin: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
    llm: {
      apiKey: env[preset.keyName],
      baseUrl: preset.baseUrl,
      models: {
        main: env.LLM_MODEL || preset.model,
        commentary: env.LLM_COMMENTARY_MODEL || preset.commentaryModel,
      },
    },
    push: {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
      subject: env.VAPID_SUBJECT || 'mailto:admin@example.com',
    },
  };
}
