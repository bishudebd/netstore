import React, { memo } from 'react';
import { Heart, Plus } from 'lucide-react';
import { discountPercent, formatINR } from '../data/catalog';
import { useStore } from '../context/StoreContext';
import type { Product } from '../types/store';
import { ProductCover } from './ProductCover';
import { AppLink } from './AppLink';

interface ProductCardProps {
  product: Product;
}

const ProductCardBase: React.FC<ProductCardProps> = ({ product }) => {
  const { categories, wishlist, toggleWishlist, addToCart } = useStore();
  const categoryName = categories.find((c) => c.id === product.categoryId)?.name || 'Digital Edition';
  const saved = wishlist.includes(product.id);
  const pricePaise = product.isFree ? 0 : product.discountedPricePaise;
  const offPct = product.isFree ? 0 : discountPercent(product.regularPricePaise, product.discountedPricePaise);

  return (
    <article className="group flex h-full min-w-0 flex-col rounded-xl border border-[#101828]/10 bg-[#FFFFFF] p-2.5 sm:p-4 shadow-[0_2px_10px_-6px_rgba(7,20,38,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E8B73E]/60 hover:shadow-[0_14px_32px_-16px_rgba(7,20,38,0.2)] dark:border-white/10 dark:bg-[#102B50]/65 dark:hover:border-[#E8B73E]/55">
      <div className="relative">
        <AppLink
          to={{ page: 'product', slug: product.slug }}
          className="block w-full overflow-hidden rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B73E] cursor-pointer"
          aria-label={`View ${product.title}`}
        >
          <ProductCover product={product} />
        </AppLink>
        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
          className={`absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/92 backdrop-blur-sm shadow-sm transition-colors hover:bg-white cursor-pointer dark:bg-[#071426]/90 dark:hover:bg-[#102B50] ${
            saved
              ? 'text-[#8A6208] dark:text-[#F9D978]'
              : 'text-[#101828]/70 hover:text-[#101828] dark:text-[#F7F8FC]/75 dark:hover:text-[#F9D978]'
          }`}
        >
          <Heart className="h-4 w-4" fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="mt-3 sm:mt-4 flex flex-1 flex-col min-w-0">
        {/* Clean unboxed metadata line */}
        <p className="truncate text-[10px] sm:text-xs font-medium text-[#667085] dark:text-[#CBD5E1]">
          <span>{categoryName}</span>
          <span className="hidden sm:inline">
            <span aria-hidden="true"> · </span>
            <span>{product.pages} pages</span>
            <span aria-hidden="true"> · </span>
            <span>Ed. {product.version.replace('-demo', '')}</span>
          </span>
        </p>

        <AppLink
          to={{ page: 'product', slug: product.slug }}
          className="mt-1 sm:mt-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B73E] cursor-pointer"
        >
          <h3 className="font-editorial line-clamp-2 text-[14px] sm:text-[17px] font-bold leading-snug text-[#101828] transition-colors group-hover:text-[#8A6208] dark:text-[#FFFFFF] dark:group-hover:text-[#F9D978]">
            {product.title}
          </h3>
        </AppLink>

        <p className="mt-1.5 hidden sm:line-clamp-2 text-xs sm:text-sm leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
          {product.shortDescription}
        </p>

        <div className="mt-auto flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between border-t border-[#101828]/8 pt-3 sm:pt-4 dark:border-white/10">
          <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2 tabular-nums">
            <span
              className={`text-sm sm:text-base font-extrabold ${
                product.isFree
                  ? 'text-[#16A34A] dark:text-emerald-400'
                  : 'text-[#071426] dark:text-[#FFFFFF]'
              }`}
            >
              {formatINR(pricePaise)}
            </span>
            {offPct > 0 && (
              <>
                <span className="text-[11px] sm:text-xs text-[#667085] line-through dark:text-slate-400">
                  {formatINR(product.regularPricePaise)}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-[#16A34A] dark:text-emerald-400">
                  {offPct}% off
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => addToCart(product.id)}
            className="flex min-h-[42px] sm:min-h-[38px] w-full sm:w-auto items-center justify-center gap-1 rounded-md bg-[#071426] px-3 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#102B50] dark:bg-[#E8B73E] dark:text-[#071426] dark:hover:bg-[#F9D978] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">{product.isFree ? 'Free' : 'Add'}</span>
            <span className="hidden sm:inline">{product.isFree ? 'Claim Free' : 'Add to Cart'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};

export const ProductCard = memo(ProductCardBase);
