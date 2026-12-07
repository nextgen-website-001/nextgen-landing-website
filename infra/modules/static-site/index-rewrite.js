// CloudFront Function (viewer-request):
//   /admin        -> 301 /admin/
//   /dir/         -> /dir/index.html
//   /videos       -> /videos.html   (clean URLs for top-level pages)
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri === '/admin') {
    return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: '/admin/' } } };
  }
  if (uri.endsWith('/')) {
    request.uri = uri + 'index.html';
  } else if (uri.lastIndexOf('.') < uri.lastIndexOf('/') && uri.split('/').length === 2) {
    request.uri = uri + '.html';
  }
  return request;
}
