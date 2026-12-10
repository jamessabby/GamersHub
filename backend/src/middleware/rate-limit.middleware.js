// In-memory fixed-window limiter. Enough for a single Render instance; a multi-instance
// deployment would need a shared store (e.g. Redis) because each process counts separately.
const buckets = new Map();

function rateLimit({ windowMs, max, message }) {
  return (req, res, next) => {
    const key = `${req.baseUrl}${req.path}|${req.ip}`;
    const now = Date.now();
    const bucket = buckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    bucket.count += 1;
    if (bucket.count > max) {
      res.set("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ message });
    }

    return next();
  };
}

// Stops the map from growing forever with one-off visitors.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
}, 10 * 60 * 1000).unref();

const FIFTEEN_MINUTES = 15 * 60 * 1000;

module.exports = {
  loginLimiter: rateLimit({ windowMs: FIFTEEN_MINUTES, max: 10, message: "Too many login attempts. Please wait a few minutes and try again." }),
  // A 6-digit code has a million combinations; capping guesses makes the 5-minute window useless for brute force.
  mfaVerifyLimiter: rateLimit({ windowMs: FIFTEEN_MINUTES, max: 10, message: "Too many verification attempts. Please wait and request a new code." }),
  // Each request sends an email, so this also protects the Brevo sending quota.
  emailSendLimiter: rateLimit({ windowMs: FIFTEEN_MINUTES, max: 5, message: "Too many code requests. Please wait a few minutes before trying again." }),
  registerLimiter: rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: "Too many sign-ups from this network. Please try again later." }),
};
