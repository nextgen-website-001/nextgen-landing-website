// Runtime configuration. scripts/build-site.sh rewrites this file at deploy time
// with the real values from Terraform outputs. Empty values are fine for local
// development of the public site; /admin needs them (see README).
export default {
  apiUrl: '',            // Admin API base URL, used by /admin and ?preview=1
  cognitoDomain: '',     // https://<prefix>.auth.<region>.amazoncognito.com
  cognitoClientId: '',
  adminScope: '',        // custom OAuth scope required by the admin API
  contentUrl: '/content/content.json',
  fallbackWhatsappUrl: 'https://wa.me/910000000000', // used if content.json cannot load
};
