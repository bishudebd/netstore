import React, { useState } from 'react';
import { BookOpen, Layers, FileText } from 'lucide-react';
import type { Product } from '../types/store';

interface ProductCoverProps {
  product: Product;
  className?: string;
  priority?: boolean;
  sizes?: string;
}

export const ProductCover: React.FC<ProductCoverProps> = ({
  product,
  className = '',
  priority = false,
  sizes = '(max-width: 640px) 48vw, (max-width: 1024px) 32vw, 280px',
}) => {
  const [failed, setFailed] = useState(false);

  if (product.coverImage && !failed) {
    const isLocalWebp =
      product.coverImage.startsWith('/src/assets/images/') &&
      product.coverImage.endsWith('.webp') &&
      !product.coverImage.endsWith('-400.webp');
    const thumbSrc = isLocalWebp
      ? product.coverImage.replace(/\.webp$/, '-400.webp')
      : product.coverImage;
    const srcSet = isLocalWebp ? `${thumbSrc} 400w, ${product.coverImage} 640w` : undefined;

    return (
      <div
        className={`relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-[#EEF1F7] dark:bg-[#071426] ${className}`}
      >
        <img
          src={isLocalWebp ? thumbSrc : product.coverImage}
          srcSet={srcSet}
          sizes={srcSet ? sizes : undefined}
          alt={product.title}
          width={400}
          height={536}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          fetchPriority={priority ? 'high' : 'auto'}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 sm:h-20 bg-gradient-to-t from-[#071426]/80 via-[#071426]/25 to-transparent"
          aria-hidden="true"
        />
        <div className="pointer-events-none absolute inset-x-2.5 sm:inset-x-3 bottom-2 sm:bottom-2.5 flex items-center justify-between text-[9px] sm:text-[10px] font-semibold tracking-wider text-[#F7F8FC]">
          <span>NEToday</span>
          <span className="tabular-nums text-[#F9D978]">Ed. {product.version.replace('-demo', '')}</span>
        </div>
      </div>
    );
  }

  // Navy & Gold editorial jacket fallback for Bundles, Free Resources, and drafts
  const isBundle = product.isBundle;
  const isFree = product.isFree;

  const surfaceClasses = isFree
    ? 'bg-gradient-to-br from-[#0B3B2B] to-[#071426] text-[#F7F8FC]'
    : isBundle
      ? 'bg-gradient-to-br from-[#071426] to-[#102B50] text-[#F7F8FC]'
      : 'bg-[#102B50] text-[#F7F8FC]';

  return (
    <div
      className={`relative flex aspect-[3/4] w-full flex-col justify-between overflow-hidden rounded-lg p-4 sm:p-5 ${surfaceClasses} ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-2.5 rounded-sm border border-[#E8B73E]/45"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-[14px] rounded-sm border border-[#F9D978]/20"
        aria-hidden="true"
      />

      <div className="relative z-10 flex items-center justify-between px-2 pt-2 text-[10px] font-semibold tracking-wider text-[#F9D978]">
        <span>NEToday Store</span>
        {isBundle ? (
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
        ) : isFree ? (
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </div>

      <div className="relative z-10 space-y-2.5 px-2 text-center">
        <div className="mx-auto h-px w-10 bg-[#E8B73E]/70" aria-hidden="true" />
        <p className="text-[10px] font-semibold tracking-wider uppercase text-[#F9D978]">
          {isBundle ? 'Study Bundle' : isFree ? 'Free Resource' : product.fileFormat}
        </p>
        <h4 className="font-editorial text-base font-bold leading-snug tracking-tight text-[#FFFFFF] sm:text-lg line-clamp-4">
          {product.title}
        </h4>
        <div className="mx-auto h-px w-10 bg-[#E8B73E]/70" aria-hidden="true" />
      </div>

      <div className="relative z-10 flex items-center justify-between px-2 pb-2 text-[10px] text-[#CBD5E1] tabular-nums">
        <span>{product.pages} pages</span>
        <span>v{product.version.replace('-demo', '')}</span>
      </div>
    </div>
  );
};
