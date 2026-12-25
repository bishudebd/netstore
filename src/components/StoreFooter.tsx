import React, { useState } from 'react';
import { IS_PRODUCTION_STORE, useStore } from '../context/StoreContext';
import { PWAInstallButton } from './PWAInstallButton';
import { AppLink } from './AppLink';

export const StoreFooter: React.FC = () => {
  const { settings, siteConfig, notify, route } = useStore();
  const compactPageFooter = route.page === 'home' || route.page === 'checkout';
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !consent) {
      notify('Enter your email and confirm consent for exam updates.', 'error');
      return;
    }
    if (IS_PRODUCTION_STORE) { notify('Email subscriptions are not available yet.', 'info'); return; }
    notify('Subscribed to NEToday Study Dispatch (Demo Mode — no emails sent).', 'success');
    setEmail('');
    setConsent(false);
  };

  return (
    <footer className={`${compactPageFooter ? 'mt-4' : 'mt-16'} sm:mt-20 border-t border-[#E8B73E]/30 bg-[#071426] pb-nav-safe text-[#E2E8F0] md:pb-0`}>
      <div className={`mx-auto max-w-7xl px-4 ${compactPageFooter ? 'pt-5 pb-16 sm:py-16' : 'py-16'} sm:px-6 lg:px-8`}>
        <div className="grid grid-cols-1 gap-12 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <h3 className="font-editorial text-xl font-extrabold text-[#FFFFFF]">
              {siteConfig.appearance.brandName || 'NEToday'}{' '}
              <span className="text-[#F9D978]">{siteConfig.appearance.brandHighlight || 'Store'}</span>
            </h3>
            <p className="text-sm font-medium text-[#F9D978]">
              {siteConfig.appearance.tagline || settings.tagline}
            </p>
            <p className="text-sm leading-relaxed text-[#CBD5E1]">
              Curated digital study editions, syllabus guides, MCQ banks, and executive career templates for Tripura, Northeast India, and India.
            </p>
            <p className="text-xs text-[#94A3B8]">
              A publishing initiative of {settings.parentCompany} · {siteConfig.system.address || settings.address}
            </p>
            {(siteConfig.system.socialLinks.telegram || siteConfig.system.socialLinks.youtube || siteConfig.system.socialLinks.instagram) && (
              <div className="flex flex-wrap gap-3 text-xs text-[#CBD5E1]">
                {siteConfig.system.socialLinks.telegram && (
                  <a href={siteConfig.system.socialLinks.telegram} target="_blank" rel="noopener noreferrer" className="hover:text-[#F9D978]">Telegram</a>
                )}
                {siteConfig.system.socialLinks.youtube && (
                  <a href={siteConfig.system.socialLinks.youtube} target="_blank" rel="noopener noreferrer" className="hover:text-[#F9D978]">YouTube</a>
                )}
                {siteConfig.system.socialLinks.instagram && (
                  <a href={siteConfig.system.socialLinks.instagram} target="_blank" rel="noopener noreferrer" className="hover:text-[#F9D978]">Instagram</a>
                )}
              </div>
            )}
            <div className="pt-1">
              <PWAInstallButton variant="footer" />
            </div>
          </div>

          <div>
            <h4 className="mb-4 text-xs font-semibold tracking-wider uppercase text-[#F9D978]">
              Collections
            </h4>
            <ul className="space-y-2.5 text-sm text-[#CBD5E1]">
              <li><AppLink to={{ page: 'products' }} className="transition-colors hover:text-[#F9D978]">All Digital Editions</AppLink></li>
              <li><AppLink to={{ page: 'categories' }} className="transition-colors hover:text-[#F9D978]">Exam Categories</AppLink></li>
              <li><AppLink to={{ page: 'products', filter: 'bundles' }} className="transition-colors hover:text-[#F9D978]">Study Bundles</AppLink></li>
              <li><AppLink to={{ page: 'mock-tests' }} className="transition-colors hover:text-[#F9D978]">Online Mock Tests</AppLink></li>
              <li><AppLink to={{ page: 'products', filter: 'free' }} className="transition-colors hover:text-[#F9D978]">Free Resources</AppLink></li>
              <li><AppLink to={{ page: 'blog' }} className="transition-colors hover:text-[#F9D978]">Study Journal</AppLink></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-4 text-xs font-semibold tracking-wider uppercase text-[#F9D978]">
              Reader Care &amp; Policies
            </h4>
            <ul className="space-y-2.5 text-sm text-[#CBD5E1]">
              <li><AppLink to={{ page: 'verify-order' }} className="transition-colors hover:text-[#F9D978]">Verify Order Status</AppLink></li>
              <li><AppLink to={{ page: 'help' }} className="transition-colors hover:text-[#F9D978]">Help Centre</AppLink></li>
              <li><AppLink to={{ page: 'contact' }} className="transition-colors hover:text-[#F9D978]">Contact Us</AppLink></li>
              <li><AppLink to={{ page: 'about' }} className="transition-colors hover:text-[#F9D978]">About BorokFy</AppLink></li>
              <li><AppLink to={{ page: 'policy', type: 'privacy' }} className="transition-colors hover:text-[#F9D978]">Privacy Policy</AppLink></li>
              <li><AppLink to={{ page: 'policy', type: 'terms' }} className="transition-colors hover:text-[#F9D978]">Terms &amp; Conditions</AppLink></li>
              <li><AppLink to={{ page: 'policy', type: 'refund' }} className="transition-colors hover:text-[#F9D978]">Refund Policy</AppLink></li>
              <li><AppLink to={{ page: 'policy', type: 'delivery' }} className="transition-colors hover:text-[#F9D978]">Digital Delivery Policy</AppLink></li>
            </ul>
          </div>

          <div className="space-y-4">
            <h4 className="text-xs font-semibold tracking-wider uppercase text-[#F9D978]">
              Study Dispatch
            </h4>
            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              Occasional release notices for newly verified exam guides and free syllabus checklists. Unsubscribe anytime.
            </p>
            <form onSubmit={handleSubscribe} className="space-y-3">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-md border border-white/20 bg-[#102B50] px-3.5 py-2.5 text-sm text-[#FFFFFF] placeholder:text-[#94A3B8] focus:border-[#E8B73E] focus:outline-none"
              />
              <label className="flex items-start gap-2.5 text-xs text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 accent-[#E8B73E]"
                />
                <span>I agree to receive exam release notices.</span>
              </label>
              <button
                type="submit"
                className="btn-gold-gradient w-full rounded-md px-4 py-2.5 text-sm font-bold cursor-pointer"
              >
                Subscribe
              </button>
            </form>
          </div>
        </div>

        <div className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-white/12 pt-6 text-xs text-[#94A3B8] sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} {settings.parentCompany}. All rights reserved. Prices listed in INR (₹).
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <a href={settings.mainWebsiteUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-[#F9D978]">
              netoday.in
            </a>
            <AppLink to={{ page: 'policy', type: 'grievance' }} className="transition-colors hover:text-[#F9D978]">
              Grievance Officer
            </AppLink>
            <AppLink to={{ page: 'policy', type: 'copyright' }} className="transition-colors hover:text-[#F9D978]">
              Copyright
            </AppLink>
            <AppLink to={{ page: 'admin', section: 'overview' }} className="transition-colors hover:text-[#F9D978]">
              Admin
            </AppLink>
          </div>
        </div>
      </div>
    </footer>
  );
};
