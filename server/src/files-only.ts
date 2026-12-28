// A new page can reach an older asset deployment during a rollout. The
// wildcard cache rule for hashed modules also applies to missing files.
export async function serveAsset(request: Request, assets: Fetcher): Promise<Response> {
  const asset = await assets.fetch(request);
  if (asset.status !== 404) return asset;
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/chunks/') && !path.startsWith('/offline/chunks/')) return asset;
  const miss = new Response(asset.body, asset);
  miss.headers.set('Cache-Control', 'no-store');
  return miss;
}

// The site without multiplayer (deploy/wrangler.no-rooms.jsonc).
export default {
  fetch: (request: Request, env: { ASSETS: Fetcher }): Promise<Response> => serveAsset(request, env.ASSETS),
} satisfies ExportedHandler<{ ASSETS: Fetcher }>;
