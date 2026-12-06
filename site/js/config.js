// Runtime configuration. Deploys overwrite this file with real values (Phase 3).
// Empty values are fine for local development.
export default {
  apiUrl: '',            // Admin API base URL, used only by ?preview=1 and /admin
  contentUrl: '/content/content.json',
  fallbackWhatsappUrl: 'https://wa.me/910000000000', // used if content.json cannot load
};
