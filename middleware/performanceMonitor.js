// Performance monitoring middleware to track API response times
import { performance } from 'perf_hooks';

// Size of a response body, for logging only.
//
// res.send accepts strings, Buffers and plain objects, so this cannot assume a
// string: Buffer.byteLength throws on an object, and because it ran inside the
// res.send override below, that threw from an Express internal and took the
// whole process down. express-rate-limit's `message: { error: ... }` sends an
// object, so every rate limiter in the app was one tripped limit away from
// crashing the server.
const responseSize = body => {
  if (body === null || body === undefined) return 0;
  if (typeof body === 'string') return Buffer.byteLength(body, 'utf8');
  if (Buffer.isBuffer(body)) return body.length;
  try {
    return Buffer.byteLength(JSON.stringify(body) ?? '', 'utf8');
  } catch {
    // Circular or otherwise unserialisable: logging a size is not worth an error.
    return 0;
  }
};

const performanceMonitor = (req, res, next) => {
  const startTime = performance.now();
  const originalSend = res.send;

  // Override the send method to capture completion time
  res.send = function(data) {
    const endTime = performance.now();
    const duration = Math.round(endTime - startTime);

    // Log performance metrics
    const logData = {
      method: req.method,
      url: req.originalUrl,
      duration: `${duration}ms`,
      timestamp: new Date().toISOString(),
      dataSize: responseSize(data),
      userAgent: req.get('User-Agent') || 'Unknown'
    };

    // Color code based on performance
    let color = '\x1b[32m'; // Green for fast
    if (duration > 5000) color = '\x1b[31m'; // Red for very slow
    else if (duration > 2000) color = '\x1b[33m'; // Yellow for slow

    console.log(`${color}🚀 API Performance: ${req.method} ${req.originalUrl} - ${duration}ms - ${Math.round(logData.dataSize / 1024)}KB\x1b[0m`);

    // Log detailed info for slow requests
    if (duration > 1000) {
      console.log(`⚠️  SLOW REQUEST DETECTED:`, logData);
    }

    // Set performance headers
    res.set('X-Response-Time', `${duration}ms`);
    res.set('X-Data-Size', `${logData.dataSize}`);

    return originalSend.call(this, data);
  };

  next();
};

export default performanceMonitor;
