export const dynamic = 'force-dynamic';

const requestHeaders = ['accept', 'authorization', 'content-type', 'cookie', 'idempotency-key', 'origin'];
const responseHeaders = ['cache-control', 'content-type', 'referrer-policy', 'retry-after', 'x-accel-buffering', 'x-content-type-options'];

async function forward(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const gateway = (process.env.API_INTERNAL_URL || 'http://localhost:4000').replace(/\/$/, '');
  const source = new URL(request.url);
  const destination = gateway + '/v1/' + path.map(encodeURIComponent).join('/') + source.search;
  const headers = new Headers();
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('X-Forwarded-Host', request.headers.get('host') || source.host);
  const streaming = path.join('/') === 'stock/stream';
  let body: ArrayBuffer | undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    if (Number(request.headers.get('content-length') || 0) > 262144) {
      return Response.json({ message: 'Request is too large.' }, { status: 413 });
    }
    body = await request.arrayBuffer();
    if (body.byteLength > 262144) return Response.json({ message: 'Request is too large.' }, { status: 413 });
  }
  try {
    const upstream = await fetch(destination, {
      method: request.method, headers, body, cache: 'no-store', redirect: 'manual',
      signal: streaming ? request.signal : AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
    });
    const outgoing = new Headers();
    for (const name of responseHeaders) {
      const value = upstream.headers.get(name);
      if (value) outgoing.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie()) outgoing.append('Set-Cookie', cookie);
    return new Response(upstream.body, { status: upstream.status, headers: outgoing });
  } catch {
    return Response.json({ message: 'The shop is temporarily unavailable. Try again shortly.' }, { status: 503 });
  }
}
export { forward as GET, forward as HEAD, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
