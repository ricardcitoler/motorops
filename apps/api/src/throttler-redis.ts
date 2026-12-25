import { type ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { Redis } from 'ioredis';

const HIT = `local n = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) ttl = tonumber(ARGV[1]) end
return { n, ttl }`;

/**
 * Rate limit counters in Redis (docs/adr/0080): every server shares them and they are not reset on restart.
 * Keys already arrive hashed, so no email is left there. If Redis does not answer, each server counts in its own memory:
 * better a limit per server than none, or than locking everyone out.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly memory = new ThrottlerStorageService();

  constructor(readonly redis: Redis) {
    redis.on('error', () => {}); // ioredis reconnects on its own; without this, each failed attempt would surface as an unhandled error
  }

  static connect(url: string) {
    return new RedisThrottlerStorage(new Redis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 0, commandTimeout: 500 }));
  }

  async increment(key: string, ttl: number, limit: number, blockDuration: number, name: string) {
    let hit: [number, number];
    try {
      hit = (await this.redis.eval(HIT, 1, `throttle:${name}:${key}`, ttl)) as [number, number];
    } catch {
      return this.memory.increment(key, ttl, limit, blockDuration, name);
    }
    const [totalHits, left] = hit;
    const timeToExpire = Math.ceil(left / 1000);
    const isBlocked = totalHits > limit;
    return { totalHits, timeToExpire, isBlocked, timeToBlockExpire: isBlocked ? timeToExpire : 0 };
  }
}
