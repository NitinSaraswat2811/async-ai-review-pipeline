// Shared Redis connection options consumed by BullMQ Queue and Worker
function buildRedisConnectionOptions() {
  const redisUrl = process.env.REDIS_URL;

  if (redisUrl) {
    const parsed = new URL(redisUrl);
    const options = {
      host: parsed.hostname,
      port: Number(parsed.port) || 6379,
      maxRetriesPerRequest: null,
    };

    if (parsed.username) {
      options.username = decodeURIComponent(parsed.username);
    }
    if (parsed.password) {
      options.password = decodeURIComponent(parsed.password);
    }
    if (parsed.protocol === "rediss:") {
      options.tls = {};
    }

    return options;
  }

  return {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: Number(process.env.REDIS_PORT) || 6379,
    maxRetriesPerRequest: null,
  };
}

const redisConnectionOptions = buildRedisConnectionOptions();

module.exports = { redisConnectionOptions };
