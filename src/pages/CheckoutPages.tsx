import React, { useEffect, useState } from 'react';
import {
  Trash2,
  ArrowRight,
  Lock,
  CheckCircle2,
  XCircle,
  Download,
  Tag,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';
import { ProductCover } from '../components/ProductCover';
import { AppLink } from '../components/AppLink';
import type { Order } from '../types/store';

interface ServerQuote {
  items: { productId: string; title: string; pricePaise: number; fileFormat: string; version: string }[];
  subtotalPaise: number;
  discountPaise: number;
  appliedCoupon?: string;
  taxPaise: number;
  totalPaise: number;
}

export const CartPage: React.FC = () => {
  const { cart, products, removeFromCart } = useStore();
  const items = cart
    .map((ci) => products.find((p) => p.id === ci.productId))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const subtotalPaise = items.reduce((s, p) => s + (p.isFree ? 0 : p.discountedPricePaise), 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
        Your Selection
      </p>
      <h1 className="font-editorial mt-1.5 text-3xl font-semibold tracking-tight text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
        Shopping Bag
      </h1>

      {items.length === 0 ? (
        <div className="mt-10 border border-[#0B132B]/10 bg-white p-12 text-center dark:border-white/10 dark:bg-[#0E1833]">
          <p className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Your bag is empty
          </p>
          <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8]">
            Explore curated exam guides, MCQ banks, and complimentary study planners.
          </p>
          <AppLink
            to={{ page: 'products' }}
            className="mt-6 inline-block bg-[#0B132B] px-6 py-3 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            Browse Editions
          </AppLink>
        </div>
      ) : (
        <div className="mt-9 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8 divide-y divide-[#0B132B]/10 border-y border-[#0B132B]/10 dark:divide-white/10 dark:border-white/10">
            {items.map((prod) => (
              <div key={prod.id} className="flex gap-5 py-6">
                <div className="w-20 shrink-0">
                  <ProductCover product={prod} />
                </div>
                <div className="flex flex-1 flex-col justify-between">
                  <div>
                    <AppLink
                      to={{ page: 'product', slug: prod.slug }}
                      className="font-editorial text-left text-lg font-semibold text-[#0B132B] hover:text-[#8C6D14] dark:text-[#FAF9F6] dark:hover:text-[#D4AF37]"
                    >
                      {prod.title}
                    </AppLink>
                    <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {prod.fileFormat} · {prod.pages} pages · Ed. {prod.version.replace('-demo', '')}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-base font-bold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                      {formatINR(prod.isFree ? 0 : prod.discountedPricePaise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFromCart(prod.id)}
                      className="flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-rose-600 dark:text-[#94A3B8]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <aside className="lg:col-span-4">
            <div className="border border-[#0B132B]/12 bg-white p-6 space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
              <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                Order Summary
              </h2>
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#64748B] dark:text-[#94A3B8]">Items ({items.length})</span>
                <span className="font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                  {formatINR(subtotalPaise)}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                Apply coupons and complete server-verified Razorpay checkout on the next step.
              </p>
              <AppLink
                to={{ page: 'checkout' }}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 bg-[#0B132B] px-5 py-3 text-sm font-semibold text-[#FAF9F6] transition-colors hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
              >
                <span>Proceed to Checkout</span>
                <ArrowRight className="h-4 w-4" />
              </AppLink>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

export const CheckoutPage: React.FC = () => {
  const {
    cart,
    session,
    settings,
    clearCart,
    recordCompletedOrder,
    navigate,
    notify,
  } = useStore();

  const [name, setName] = useState(session?.displayName || '');
  const [email, setEmail] = useState(session?.email || '');
  const [phone, setPhone] = useState(session?.phone || '');
  const [stateName, setStateName] = useState(session?.state || 'Tripura');
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [quote, setQuote] = useState<ServerQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [processing, setProcessing] = useState(false);

  const [pendingDemoOrder, setPendingDemoOrder] = useState<{
    orderId: string;
    invoiceNumber: string;
    razorpayOrderId: string;
    quote: ServerQuote;
  } | null>(null);

  const productIds = cart.map((c) => c.productId);

  const fetchServerQuote = async (code?: string) => {
    if (productIds.length === 0) return;
    setQuoteLoading(true);
    setQuoteError('');
    try {
      const res = await fetch('/api/checkout/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productIds,
          couponCode: code || undefined,
          gstEnabled: settings.gstEnabled,
          gstRatePercent: settings.gstRatePercent,
        }),
      });
      const data = await res.json();
      if (data.quote) setQuote(data.quote);
      if (!res.ok) {
        setQuoteError(data.error || 'Could not apply coupon.');
      } else if (code) {
        setAppliedCoupon(code.trim().toUpperCase());
        notify(`Coupon ${code.trim().toUpperCase()} verified by server.`, 'success');
      }
    } catch {
      setQuoteError('Unable to reach server pricing validator.');
    } finally {
      setQuoteLoading(false);
    }
  };

  useEffect(() => {
    fetchServerQuote();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.length, settings.gstEnabled, settings.gstRatePercent]);

  if (cart.length === 0 && !pendingDemoOrder) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Nothing to check out
        </h1>
        <AppLink
          to={{ page: 'products' }}
          className="mt-6 inline-block bg-[#0B132B] px-6 py-3 text-sm font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          Browse Catalogue
        </AppLink>
      </div>
    );
  }

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      notify('Please accept the Terms and Digital Delivery Policy.', 'error');
      return;
    }
    setProcessing(true);
    try {
      const res = await fetch('/api/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productIds,
          couponCode: appliedCoupon || undefined,
          customerName: name.trim(),
          customerEmail: email.trim(),
          customerPhone: phone.trim() || undefined,
          customerState: stateName.trim() || undefined,
          acceptedTerms: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'Order validation failed.', 'error');
        return;
      }

      if (data.freeOrder) {
        const order: Order = {
          id: data.orderId,
          invoiceNumber: data.invoiceNumber,
          userId: session?.uid || 'demo-customer-01',
          userName: name.trim(),
          userEmail: email.trim(),
          userPhone: phone.trim() || undefined,
          userState: stateName.trim() || undefined,
          items: data.quote.items,
          subtotalPaise: 0,
          discountPaise: 0,
          taxPaise: 0,
          totalPaise: 0,
          currency: 'INR',
          paymentStatus: 'captured',
          paymentMethod: 'Free Order (Zero Value)',
          mode: data.mode,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        recordCompletedOrder(order);
        clearCart();
        navigate({ page: 'payment-status', orderId: order.id });
        return;
      }

      if (data.mode === 'demo') {
        setPendingDemoOrder({
          orderId: data.orderId,
          invoiceNumber: data.invoiceNumber,
          razorpayOrderId: data.razorpayOrderId,
          quote: data.quote,
        });
      } else {
        notify(
          `Razorpay order ${data.razorpayOrderId} created in ${data.mode} mode. Connect Razorpay Checkout script for live modal.`,
          'info'
        );
      }
    } catch {
      notify('Network error creating order.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const resolveDemoPayment = async (outcome: 'success' | 'failed') => {
    if (!pendingDemoOrder) return;
    setProcessing(true);
    try {
      const res = await fetch('/api/checkout/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: pendingDemoOrder.orderId,
          demoOutcome: outcome,
        }),
      });
      const data = await res.json();
      const order: Order = {
        id: pendingDemoOrder.orderId,
        invoiceNumber: pendingDemoOrder.invoiceNumber,
        userId: session?.uid || 'demo-customer-01',
        userName: name.trim(),
        userEmail: email.trim(),
        userPhone: phone.trim() || undefined,
        userState: stateName.trim() || undefined,
        items: pendingDemoOrder.quote.items,
        couponCode: pendingDemoOrder.quote.appliedCoupon,
        subtotalPaise: pendingDemoOrder.quote.subtotalPaise,
        discountPaise: pendingDemoOrder.quote.discountPaise,
        taxPaise: pendingDemoOrder.quote.taxPaise,
        totalPaise: pendingDemoOrder.quote.totalPaise,
        currency: 'INR',
        paymentStatus: data.paymentStatus === 'captured' ? 'captured' : 'failed',
        paymentMethod: 'Razorpay Simulator (Demo Mode)',
        razorpayOrderId: pendingDemoOrder.razorpayOrderId,
        razorpayPaymentId: data.razorpayPaymentId,
        mode: 'demo',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      recordCompletedOrder(order);
      if (outcome === 'success') clearCart();
      setPendingDemoOrder(null);
      navigate({ page: 'payment-status', orderId: order.id });
    } catch {
      notify('Verification request failed.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-9 border-b border-[#0B132B]/10 pb-6 dark:border-white/10">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Server-Validated Checkout · INR (₹)
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl font-semibold tracking-tight text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          Secure Checkout
        </h1>
      </div>

      {pendingDemoOrder ? (
        <div className="mx-auto max-w-lg border border-[#D4AF37]/45 bg-white p-8 text-center space-y-5 dark:bg-[#0E1833]">
          <Lock className="mx-auto h-8 w-8 text-[#8C6D14] dark:text-[#D4AF37]" />
          <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Demo Payment Verification
          </h2>
          <p className="text-sm text-[#64748B] dark:text-[#B0BBD0]">
            No real charge occurs. Test how NEToday confirms Razorpay signatures, unlocks private PDF entitlements, or handles incomplete payments.
          </p>
          <div className="border border-[#0B132B]/10 bg-[#FAF9F6] p-4 text-left text-xs font-mono space-y-1.5 dark:border-white/10 dark:bg-[#0B132B]">
            <p>Order ID: {pendingDemoOrder.orderId}</p>
            <p>Gateway Ref: {pendingDemoOrder.razorpayOrderId}</p>
            <p className="pt-1 text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Payable: {formatINR(pendingDemoOrder.quote.totalPaise)}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => resolveDemoPayment('success')}
              className="min-h-[44px] bg-[#059669] px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              Simulate Success
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => resolveDemoPayment('failed')}
              className="min-h-[44px] border border-rose-300 bg-white px-4 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-900 dark:bg-[#0B132B] dark:text-rose-400"
            >
              Simulate Failure
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCreateOrder} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="border border-[#0B132B]/12 bg-white p-7 space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
              <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                Reader Details
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Email address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Phone (optional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98620..."
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    State / UT
                  </label>
                  <input
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 pt-2 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 accent-[#0B132B] dark:accent-[#D4AF37]"
                />
                <span>
                  I accept the Terms &amp; Conditions and Refund Policy, and understand that digital PDFs are delivered securely inside my personal library via short-lived signed links.
                </span>
              </label>
            </div>
          </div>

          <aside className="space-y-4 lg:col-span-5">
            <div className="border border-[#0B132B]/12 bg-white p-7 space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
              <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                Order Summary
              </h2>

              <ul className="divide-y divide-[#0B132B]/10 text-sm dark:divide-white/10">
                {quote?.items.map((item) => (
                  <li key={item.productId} className="flex items-start justify-between gap-3 py-3">
                    <span className="text-[#0B132B] dark:text-[#E6DFCE]">{item.title}</span>
                    <span className="font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6] shrink-0">
                      {formatINR(item.pricePaise)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="space-y-2 border-t border-[#0B132B]/10 pt-4 dark:border-white/10">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-[#8C6D14] dark:text-[#D4AF37]" />
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="WELCOME10"
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] py-2.5 pl-9 pr-3 text-xs font-mono uppercase text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchServerQuote(couponInput)}
                    disabled={quoteLoading}
                    className="border border-[#0B132B]/25 px-4 py-2 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/25 dark:text-[#FAF9F6]"
                  >
                    Apply
                  </button>
                </div>
                {quoteError && <p className="text-xs text-rose-600 dark:text-rose-400">{quoteError}</p>}
              </div>

              <div className="space-y-2 border-t border-[#0B132B]/10 pt-4 text-sm tabular-nums dark:border-white/10">
                <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                  <span>Subtotal</span>
                  <span>{formatINR(quote?.subtotalPaise ?? 0)}</span>
                </div>
                {(quote?.discountPaise ?? 0) > 0 && (
                  <div className="flex justify-between text-[#059669] dark:text-emerald-400">
                    <span>Discount ({quote?.appliedCoupon})</span>
                    <span>-{formatINR(quote?.discountPaise ?? 0)}</span>
                  </div>
                )}
                {settings.gstEnabled && (
                  <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                    <span>GST ({settings.gstRatePercent}%)</span>
                    <span>{formatINR(quote?.taxPaise ?? 0)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#0B132B]/10 pt-3 text-base font-bold text-[#0B132B] dark:border-white/10 dark:text-[#FAF9F6]">
                  <span>Total Payable</span>
                  <span className="font-editorial text-xl">{formatINR(quote?.totalPaise ?? 0)}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={processing || quoteLoading}
                className="flex w-full min-h-[48px] items-center justify-center gap-2 bg-[#0B132B] px-5 py-3 text-sm font-semibold text-[#FAF9F6] transition-colors hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B] dark:hover:bg-[#E0C054]"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {processing
                    ? 'Preparing order...'
                    : (quote?.totalPaise ?? 0) === 0
                      ? 'Complete Free Order'
                      : 'Pay Securely with Razorpay'}
                </span>
              </button>
              <p className="text-center text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Pricing verified strictly on the server. Card and UPI details never touch our servers.
              </p>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
};

export const PaymentStatusPage: React.FC<{ orderId?: string }> = ({ orderId }) => {
  const { orders, entitlements, requestSecureDownload, navigate } = useStore();
  const order = orders.find((o) => o.id === orderId) || orders[0];

  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">Order Status</h1>
        <AppLink
          to={{ page: 'home' }}
          className="mt-5 inline-block bg-[#0B132B] px-6 py-2.5 text-sm font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          Return Home
        </AppLink>
      </div>
    );
  }

  const ok = order.paymentStatus === 'captured';
  const orderEnts = entitlements.filter((e) => e.orderId === order.id);

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <div className="border border-[#D4AF37]/40 bg-white p-9 space-y-6 text-center dark:bg-[#0E1833]">
        {ok ? (
          <CheckCircle2 className="mx-auto h-12 w-12 text-[#059669] dark:text-emerald-400" strokeWidth={1.5} />
        ) : (
          <XCircle className="mx-auto h-12 w-12 text-rose-600 dark:text-rose-400" strokeWidth={1.5} />
        )}
        <div>
          <p className="text-xs font-medium tracking-[0.14em] text-[#8C6D14] dark:text-[#D4AF37]">
            {ok ? 'Payment Verified' : 'Action Required'}
          </p>
          <h1 className="font-editorial mt-1.5 text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            {ok ? 'Your Editions Are Ready' : 'Payment Incomplete'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
            {ok
              ? 'Your purchase entitlement is now active. Download your watermarked PDF below or anytime from your Personal Library.'
              : 'The payment could not be confirmed. You may retry safely from checkout.'}
          </p>
        </div>

        <div className="border border-[#0B132B]/10 bg-[#FAF9F6] p-5 text-left text-xs font-mono space-y-2 dark:border-white/10 dark:bg-[#0B132B]">
          <div className="flex justify-between"><span className="text-[#64748B]">Order ID</span><span>{order.id}</span></div>
          <div className="flex justify-between"><span className="text-[#64748B]">Invoice</span><span>{order.invoiceNumber}</span></div>
          <div className="flex justify-between"><span className="text-[#64748B]">Total</span><span>{formatINR(order.totalPaise)}</span></div>
          <div className="flex justify-between"><span className="text-[#64748B]">Status</span><span className="capitalize">{order.paymentStatus}</span></div>
          <div className="flex justify-between"><span className="text-[#64748B]">Mode</span><span>{order.mode}</span></div>
        </div>

        {ok && orderEnts.length > 0 && (
          <div className="space-y-2.5 text-left">
            <p className="text-xs font-semibold tracking-wider text-[#8C6D14] dark:text-[#D4AF37]">
              Instant Downloads
            </p>
            {orderEnts.map((ent) => (
              <div
                key={ent.id}
                className="flex items-center justify-between gap-3 border border-[#0B132B]/10 px-4 py-3.5 dark:border-white/10"
              >
                <div>
                  <p className="font-editorial text-base font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    {ent.productTitle}
                  </p>
                  <p className="text-xs text-[#64748B] tabular-nums">
                    {ent.downloadsUsed}/{ent.downloadLimit} used · Expires {ent.expiresAt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => requestSecureDownload(ent)}
                  className="flex min-h-[38px] items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <AppLink
            to={{ page: 'dashboard', tab: 'downloads' }}
            className="bg-[#0B132B] px-6 py-3 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            Open Personal Library
          </AppLink>
          <AppLink
            to={{ page: 'products' }}
            className="border border-[#0B132B]/25 px-6 py-3 text-sm font-semibold text-[#0B132B] dark:border-white/25 dark:text-[#FAF9F6]"
          >
            Continue Browsing
          </AppLink>
        </div>
      </div>
    </div>
  );
};
