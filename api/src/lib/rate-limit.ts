import { redis } from "./redis.js";

export const consumeRateLimit = async (input: {
  key: string;
  max: number;
  windowSeconds: number;
}) => {
  const hits = await redis.incr(input.key);
  if (hits === 1) {
    await redis.expire(input.key, input.windowSeconds);
  }

  const ttl = await redis.ttl(input.key);

  return {
    allowed: hits <= input.max,
    retryAfterSeconds: ttl > 0 ? ttl : input.windowSeconds,
  };
};
