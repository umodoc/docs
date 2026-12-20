// 由指定区域的 Worker 读取资源，避免静态资源默认路由绕过 placement。
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { ...cors, Allow: 'GET, HEAD, OPTIONS' } })
    }

    // 静态资源服务会把 @2x 重定向到 %402x，在内部完成编码以省去一次往返。
    const url = new URL(request.url)
    if (url.pathname.includes('@')) {
      url.pathname = url.pathname.replaceAll('@', '%40')
      request = new Request(url, request)
    }
    const asset = await env.ASSETS.fetch(request)
    const response = new Response(asset.body, asset)
    response.headers.set('Access-Control-Allow-Origin', '*')
    response.headers.set(
      'Cache-Control',
      asset.ok || asset.status === 304
        ? 'public, max-age=86400, stale-while-revalidate=604800'
        : 'no-store',
    )
    return response
  },
}
