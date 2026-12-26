import React from 'react';
import { X, Trash2, ArrowRight, ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';
import { ProductCover } from './ProductCover';
import { AppLink } from './AppLink';

export const CartDrawer: React.FC = () => {
  const { cartDrawerOpen, setCartDrawerOpen, cart, products, removeFromCart, cartChecking, cartHasHiddenItems, retryCart, removeHiddenCartItems } = useStore();

  if (!cartDrawerOpen) return null;

  const items = cart
    .map((ci) => products.find((p) => p.id === ci.productId))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const subtotalPaise = items.reduce((sum, p) => sum + (p.isFree ? 0 : p.discountedPricePaise), 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping bag">
      <div
        className="fixed inset-0 bg-[#0B132B]/45 backdrop-blur-[2px] transition-opacity"
        onClick={() => setCartDrawerOpen(false)}
      />
      <aside className="relative flex h-full w-full max-w-md flex-col bg-[#FAF9F6] shadow-2xl dark:bg-[#0B132B]">
        <div className="flex items-center justify-between border-b border-[#0B132B]/10 px-6 py-4 dark:border-white/10">
          <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Your Bag <span className="font-sans text-sm font-normal text-[#64748B] tabular-nums">({items.length})</span>
          </h2>
          <button
            type="button"
            onClick={() => setCartDrawerOpen(false)}
            aria-label="Close bag"
            className="flex h-9 w-9 items-center justify-center text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#D4AF37]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {cartChecking ? (
          <p role="status" className="p-6 text-sm">Checking your bag…</p>
        ) : cartHasHiddenItems ? (
          <div className="p-6"><div className="space-y-3 text-sm text-[#64748B] dark:text-[#94A3B8]">
          <p>Some saved editions could not be loaded. Your selections are kept until availability can be checked.</p>
          <button type="button" className="rounded border border-[#D4AF37] px-3 py-2 font-semibold" onClick={retryCart}>Retry bag</button>
          <button type="button" className="ml-2 rounded border border-current px-3 py-2 font-medium" onClick={removeHiddenCartItems}>Remove hidden items</button>
        </div></div>
        ) : items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <ShoppingBag className="h-10 w-10 text-[#0B132B]/20 dark:text-[#D4AF37]/30" />
            <p className="font-editorial mt-4 text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Your bag is empty
            </p>
            <p className="mt-1.5 text-sm text-[#64748B] dark:text-[#94A3B8]">
              Explore curated exam editions, MCQ banks, and complimentary study planners.
            </p>
            <AppLink
              to={{ page: 'products' }}
              className="mt-6 inline-block bg-[#0B132B] px-6 py-3 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              Browse Catalogue
            </AppLink>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4 subtle-scroll">
              <ul className="divide-y divide-[#0B132B]/10 dark:divide-white/10">
                {items.map((prod) => (
                  <li key={prod.id} className="flex gap-4 py-4">
                    <div className="w-16 shrink-0">
                      <ProductCover product={prod} />
                    </div>
                    <div className="flex flex-1 flex-col justify-between">
                      <div>
                        <AppLink
                          to={{ page: 'product', slug: prod.slug }}
                          className="font-editorial text-left text-base font-semibold leading-snug text-[#0B132B] hover:text-[#8C6D14] dark:text-[#FAF9F6] dark:hover:text-[#D4AF37]"
                        >
                          {prod.title}
                        </AppLink>
                        <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                          {prod.fileFormat} · Ed. {prod.version.replace('-demo', '')}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-sm font-bold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                          {formatINR(prod.isFree ? 0 : prod.discountedPricePaise)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFromCart(prod.id)}
                          className="flex items-center gap-1 text-xs text-[#64748B] hover:text-rose-600 dark:text-[#94A3B8]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-[#0B132B]/10 bg-white px-6 py-5 space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[#64748B] dark:text-[#B0BBD0]">Estimated Subtotal</span>
                <span className="font-editorial text-xl font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                  {formatINR(subtotalPaise)}
                </span>
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Coupons (WELCOME10, TRIPURA50, BUNDLE15) and totals are verified securely on our server at checkout.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <AppLink
                  to={{ page: 'cart' }}
                  className="flex items-center justify-center border border-[#0B132B]/20 px-4 py-3 text-sm font-semibold text-[#0B132B] hover:bg-[#FAF9F6] dark:border-white/20 dark:text-[#FAF9F6] dark:hover:bg-[#162440]"
                >
                  View Bag
                </AppLink>
                <AppLink
                  to={{ page: 'checkout' }}
                  className="flex items-center justify-center gap-1.5 bg-[#0B132B] px-4 py-3 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  <span>Checkout</span>
                  <ArrowRight className="h-4 w-4" />
                </AppLink>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
