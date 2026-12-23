import React, { useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { buildSocialShareLinks } from '../shared/growthSeo';

interface SocialShareBarProps {
  url: string;
  caption: string;
  compact?: boolean;
}

export const SocialShareBar: React.FC<SocialShareBarProps> = ({ url, caption, compact = false }) => {
  const [copied, setCopied] = useState(false);
  const links = buildSocialShareLinks(url, caption);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${caption} ${url}`.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${compact ? 'text-[11px]' : 'text-xs'}`}>
      <span className="inline-flex items-center gap-1 font-medium text-[#64748B] dark:text-[#94A3B8]">
        <Share2 className="h-3.5 w-3.5" />
        Share:
      </span>
      <a
        href={links.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className="border border-[#0B132B]/15 px-2.5 py-1 font-medium hover:border-[#D4AF37] dark:border-white/15"
      >
        WhatsApp
      </a>
      <a
        href={links.telegram}
        target="_blank"
        rel="noopener noreferrer"
        className="border border-[#0B132B]/15 px-2.5 py-1 font-medium hover:border-[#D4AF37] dark:border-white/15"
      >
        Telegram
      </a>
      <a
        href={links.facebook}
        target="_blank"
        rel="noopener noreferrer"
        className="border border-[#0B132B]/15 px-2.5 py-1 font-medium hover:border-[#D4AF37] dark:border-white/15"
      >
        Facebook
      </a>
      <a
        href={links.x}
        target="_blank"
        rel="noopener noreferrer"
        className="border border-[#0B132B]/15 px-2.5 py-1 font-medium hover:border-[#D4AF37] dark:border-white/15"
      >
        X
      </a>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 border border-[#0B132B]/15 px-2.5 py-1 font-medium hover:border-[#D4AF37] dark:border-white/15"
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? 'Copied' : 'Copy Link'}
      </button>
    </div>
  );
};
