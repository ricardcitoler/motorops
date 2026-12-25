import { randomUUID } from 'node:crypto';
import { RedisThrottlerStorage } from '../src/throttler-redis.js';

describe('Shared request limit (e2e)', () => {
  const open: RedisThrottlerStorage[] = [];
  const connect = async (url = process.env.REDIS_URL ?? 'redis://localhost:6379') => {
    const s = RedisThrottlerStorage.connect(url);
    open.push(s);
    await new Promise((r) => (s.redis.status === 'ready' ? r(null) : s.redis.once('ready', r).once('error', r)));
    return s;
  };
  afterAll(() => open.forEach((s) => s.redis.disconnect()));

  it('two servers count together, and once the window passes it starts again', async () => {
    const [a, b] = [await connect(), await connect()];
    const key = randomUUID();
    const hit = (s: RedisThrottlerStorage) => s.increment(key, 1500, 2, 1500, 'account');
    expect(await hit(a)).toMatchObject({ totalHits: 1, isBlocked: false });
    expect(await hit(b)).toMatchObject({ totalHits: 2, isBlocked: false });
    expect(await hit(a)).toMatchObject({ totalHits: 3, isBlocked: true });
    // Another limit with the same key counts separately.
    expect(await a.increment(key, 1500, 2, 1500, 'default')).toMatchObject({ totalHits: 1 });
    await new Promise((r) => setTimeout(r, 1700));
    expect(await hit(b)).toMatchObject({ totalHits: 1, isBlocked: false });
  });

  it('without Redis there is still a limit, counted on each server', async () => {
    const s = await connect('redis://127.0.0.1:1');
    const hit = () => s.increment('x', 60_000, 2, 60_000, 'account');
    expect((await hit()).isBlocked).toBe(false);
    expect((await hit()).isBlocked).toBe(false);
    expect((await hit()).isBlocked).toBe(true);
  });
});
