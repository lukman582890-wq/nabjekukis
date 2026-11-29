export async function onRequest(context) {
  const url = new URL(context.request.url);
  
  // Jika pengunjung mengakses domain lama (*.pages.dev), langsung redirect 301 ke web baru
  if (url.hostname.endsWith('.pages.dev')) {
    const targetUrl = new URL(context.request.url);
    targetUrl.hostname = 'nabjekukis.x666.my.id';
    targetUrl.protocol = 'https:';
    return Response.redirect(targetUrl.toString(), 301);
  }

  return context.next();
}
