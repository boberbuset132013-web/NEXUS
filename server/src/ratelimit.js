'use strict';
/*
 * Простой in-memory rate limiter: фиксированное окно, счётчик на (ключ, маршрут).
 * Для прототипа достаточно; для продакшена — вынести в Redis/др.
 */
const buckets = new Map();

function rateLimit({ windowMs, max, keyFn }) {
  return (req, res, next) => {
    const key = `${keyFn(req)}:${req.path}`;
    const t = Date.now();
    let b = buckets.get(key);
    if (!b || t > b.reset) {
      b = { count: 0, reset: t + windowMs };
      buckets.set(key, b);
    }
    b.count += 1;
    if (b.count > max) {
      res.setHeader('retry-after', Math.ceil((b.reset - t) / 1000));
      return res.status(429).json({ error: 'Слишком много запросов, подождите минуту.' });
    }
    next();
  };
}

setInterval(() => {
  const t = Date.now();
  for (const [k, b] of buckets) if (t > b.reset) buckets.delete(k);
}, 60 * 1000).unref();

module.exports = { rateLimit };
