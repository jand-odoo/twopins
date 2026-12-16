// POST the image bytes, ?max=<px> -> WebP bytes, with X-Width / X-Height headers.
interface Env { IMAGES: ImagesBinding }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST' || !request.body) return new Response('POST image bytes', { status: 405 });
    const max = Math.min(4000, Math.max(64, Number(new URL(request.url).searchParams.get('max')) || 1600));
    try {
      const result = await env.IMAGES.input(request.body)
        .transform({ width: max, height: max, fit: 'scale-down' })
        .output({ format: 'image/webp', quality: 80, anim: false });
      const webp = await new Response(result.image()).arrayBuffer();
      const info = await env.IMAGES.info(new Response(webp).body!);
      const headers = new Headers({ 'content-type': 'image/webp' });
      if ('width' in info) { headers.set('x-width', String(info.width)); headers.set('x-height', String(info.height)); }
      return new Response(webp, { headers });
    } catch (e) {
      return new Response(String((e as Error).message || e), { status: 422 });
    }
  },
};
