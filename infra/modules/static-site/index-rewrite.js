// CloudFront Function (viewer-request): directory URLs -> index.html
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri === '/admin') {
    return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: '/admin/' } } };
  }
  if (uri.endsWith('/')) {
    request.uri = uri + 'index.html';
  }
  return request;
}
