// Shared behaviour for simple pages (privacy, 404).
import { icon } from './icons.js';
import { loadContent } from './content.js';
import config from './config.js';
import { initNav, initFooterYear, setWhatsAppLinks, renderSocial } from './ui.js';

export async function initPage() {
  initNav();
  initFooterYear();
  document.querySelectorAll('.i[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
  setWhatsAppLinks({ whatsappChatUrl: config.fallbackWhatsappUrl });
  try {
    const { data } = await loadContent();
    setWhatsAppLinks(data.site);
    renderSocial(document.getElementById('footer-social'), data.site?.social);
    return data;
  } catch (e) {
    console.warn('Content failed to load:', e.message);
    return null;
  }
}

if (!document.querySelector('script[src="/js/videos.js"]')) initPage();
