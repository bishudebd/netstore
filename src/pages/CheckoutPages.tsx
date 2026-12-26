import React, { useEffect, useRef, useState } from 'react';
import {
  Trash2,
  ArrowRight,
  Lock,
  CheckCircle2,
  XCircle,
  Download,
  Tag,
} from 'lucide-react';
import { IS_PRODUCTION_STORE, useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';
import { ProductCover } from '../components/ProductCover';
import { AppLink } from '../components/AppLink';
import type { Order } from '../types/store';
import {
  createCheckoutOrder,
  fetchCheckoutQuote,
  fetchOrderInvoice,
  verifyCheckoutPayment,
  type ServerQuoteResponse,
} from '../lib/commerceApi';
import { normalizeCheckoutPhone, type InvoiceRecord } from '../shared/commerce';
import { InvoiceModal } from '../components/InvoiceModal';

export const CartPage: React.FC = () => {
  const { cart, products, removeFromCart, cartChecking, cartHasHiddenItems, retryCart, removeHiddenCartItems } = useStore();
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

      {cartChecking ? (
        <p role="status" className="mt-6 text-sm">Checking your bag…</p>
      ) : cartHasHiddenItems ? (
        <div className="mt-6"><div className="space-y-3 text-sm text-[#64748B] dark:text-[#94A3B8]">
          <p>Some saved editions could not be loaded. Your selections are kept until availability can be checked.</p>
          <button type="button" className="rounded border border-[#D4AF37] px-3 py-2 font-semibold" onClick={retryCart}>Retry bag</button>
          <button type="button" className="ml-2 rounded border border-current px-3 py-2 font-medium" onClick={removeHiddenCartItems}>Remove hidden items</button>
        </div></div>
      ) : items.length === 0 ? (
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

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (res: unknown) => void) => void;
    };
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function toLegacyOrderItems(quote: ServerQuoteResponse) {
  return quote.items.map((it) => ({
    productId: it.itemId,
    title: it.title,
    pricePaise: it.unitPricePaise,
    fileFormat: it.itemType === 'product' ? 'PDF' : 'CBT',
    version: '1.0',
  }));
}

export const CheckoutPage: React.FC = () => {
  const {
    cart,
    cartChecking,
    cartHasHiddenItems,
    retryCart,
    removeHiddenCartItems,
    session,
    clearCart,
    recordCompletedOrder,
    navigate,
    notify,
  } = useStore();

  const [name, setName] = useState(session?.displayName || '');
  const [email, setEmail] = useState(session?.email || '');
  const [phone, setPhone] = useState(session?.phone || '');
  const [acceptedTerms, setAcceptedTerms] = useState(!IS_PRODUCTION_STORE);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [quote, setQuote] = useState<ServerQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const quoteRequestRef = useRef(0);
  const [quoteError, setQuoteError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [idempotencyKey] = useState(() => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

  const [pendingDemoOrder, setPendingDemoOrder] = useState<{
    orderId: string;
    invoiceNumber: string;
    razorpayOrderId: string;
    quote: ServerQuoteResponse;
  } | null>(null);

  const productIds = cart.map((c) => c.productId);

  const loadQuote = async (code?: string) => {
    const requestId = ++quoteRequestRef.current;
    if (cartChecking || cartHasHiddenItems || productIds.length === 0) {setQuoteLoading(cartChecking);setQuote(null);setQuoteError('');return;}
    setQuoteLoading(true);
    setQuoteError('');
    if (IS_PRODUCTION_STORE) setQuote(null);
    let quoteTimeout: number | undefined;
    try {
      const data = await Promise.race([fetchCheckoutQuote({
        productIds,
        couponCode: code || undefined,
        customerEmail: email.includes('@') ? email.trim() : undefined,
      }), new Promise<never>((_, reject) => { quoteTimeout = window.setTimeout(() => reject(new Error('Pricing request timed out')), 15000); })]);
      if (requestId !== quoteRequestRef.current) return;
      if (data.ok && data.quote) setQuote(data.quote);
      if (!data.ok || !data.quote) {
        setQuoteError(data.error || 'Could not check current prices. Please retry.');
      } else if (code) {
        setAppliedCoupon(code.trim().toUpperCase());
        notify(`Coupon ${code.trim().toUpperCase()} verified by server.`, 'success');
      }
    } catch {
      if (requestId === quoteRequestRef.current) setQuoteError('Unable to reach the pricing server. Please retry.');
    } finally {
      if (quoteTimeout !== undefined) window.clearTimeout(quoteTimeout);
      if (requestId === quoteRequestRef.current) setQuoteLoading(false);
    }
  };

  useEffect(() => {
    void loadQuote();
    return () => { quoteRequestRef.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productIds.join('|'), cartChecking, cartHasHiddenItems]);

  if ((cartChecking || cartHasHiddenItems) && !pendingDemoOrder) {
    return <div className="mx-auto max-w-3xl px-4 py-8 text-center">
      {cartChecking ? <p role="status" aria-live="polite">Checking your bag…</p> : <div className="space-y-3 text-sm text-[#64748B] dark:text-[#94A3B8]">
          <p>Some saved editions could not be loaded. Your selections are kept until availability can be checked.</p>
          <button type="button" className="rounded border border-[#D4AF37] px-3 py-2 font-semibold" onClick={retryCart}>Retry bag</button>
          <button type="button" className="ml-2 rounded border border-current px-3 py-2 font-medium" onClick={removeHiddenCartItems}>Remove hidden items</button>
        </div>}
    </div>;
  }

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
    if (IS_PRODUCTION_STORE && (!session?.emailVerified || !quote || quoteError || quoteLoading)) {
      notify('Sign in with a verified account and wait for the current price.', 'error');
      return;
    }
    if (!acceptedTerms) {
      notify('Please accept the Terms and Digital Delivery Policy.', 'error');
      return;
    }
    const validPhone = normalizeCheckoutPhone(phone);
    if (!validPhone) {
      notify('Enter a valid 10-digit Indian mobile number. This is required.', 'error');
      return;
    }
    setProcessing(true);
    let hostedOpen = false;
    try {
      const data = await createCheckoutOrder({
        productIds,
        couponCode: appliedCoupon || undefined,
        customerName: name.trim(),
        customerEmail: IS_PRODUCTION_STORE ? (session?.email || '').toLowerCase() : email.trim(),
        customerPhone: validPhone,
        userId: session?.uid,
        isGuest: !session,
        idempotencyKey,
        expectedTotalPaise: quote?.totalPaise,
        acceptedTerms: true,
      });
      if (!data.ok || !data.orderId || !data.invoiceNumber) {
        notify(data.error || 'Order validation failed.', 'error');
        return;
      }

      const activeQuote = data.quote || quote;
      if (data.freeOrder && activeQuote) {
        const order: Order = {
          id: data.orderId,
          invoiceNumber: data.invoiceNumber,
          userId: session?.uid || `guest:${email.trim().toLowerCase()}`,
          userName: name.trim(),
          userEmail: email.trim().toLowerCase(),
          userPhone: validPhone,
          items: toLegacyOrderItems(activeQuote),
          subtotalPaise: activeQuote.subtotalPaise,
          discountPaise: activeQuote.discountPaise,
          taxPaise: 0,
          totalPaise: 0,
          currency: 'INR',
          paymentStatus: 'captured',
          paymentMethod: 'Free Order (Zero Value)',
          mode: IS_PRODUCTION_STORE ? 'live' : 'demo',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        recordCompletedOrder(order);
        clearCart();
        navigate({ page: 'payment-status', orderId: order.id });
        return;
      }

      if (!IS_PRODUCTION_STORE && data.mode === 'demo' && activeQuote && data.razorpayOrderId) {
        setPendingDemoOrder({
          orderId: data.orderId,
          invoiceNumber: data.invoiceNumber,
          razorpayOrderId: data.razorpayOrderId,
          quote: activeQuote,
        });
        return;
      }

      // Official Razorpay Hosted Checkout (UPI, cards, net banking, wallets)
      if (data.razorpayKeyId && data.razorpayOrderId && activeQuote) {
        const loaded = await loadRazorpayCheckoutScript();
        if (!loaded || !window.Razorpay) {
          notify('Could not load Razorpay Checkout. Check your connection and try again.', 'error');
          return;
        }
        const rzp = new window.Razorpay({
          key: data.razorpayKeyId,
          amount: data.amountPaise,
          currency: 'INR',
          name: 'NEToday Store',
          description: `Order ${data.orderId}`,
          order_id: data.razorpayOrderId,
          prefill: {
            name: name.trim(),
            email: IS_PRODUCTION_STORE ? session?.email : email.trim(),
            contact: validPhone,
          },
          theme: { color: '#0B132B' },
          modal: { ondismiss: () => setProcessing(false) },
          handler: async (resp: {
            razorpay_order_id?: string;
            razorpay_payment_id?: string;
            razorpay_signature?: string;
          }) => {
            const vRes = await verifyCheckoutPayment({
              orderId: data.orderId!,
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            }).catch(() => ({ok:false,paymentStatus:'pending',razorpayPaymentId:undefined}));
            setProcessing(false);
            const order: Order = {
              id: data.orderId!,
              invoiceNumber: data.invoiceNumber!,
              userId: session?.uid || `guest:${email.trim().toLowerCase()}`,
              userName: name.trim(),
              userEmail: email.trim().toLowerCase(),
              userPhone: validPhone,
              items: toLegacyOrderItems(activeQuote),
              couponCode: activeQuote.appliedCoupon,
              subtotalPaise: activeQuote.subtotalPaise,
              discountPaise: activeQuote.discountPaise,
              taxPaise: activeQuote.taxPaise,
              totalPaise: activeQuote.totalPaise,
              currency: 'INR',
              paymentStatus: vRes.ok && vRes.paymentStatus === 'captured' ? 'captured' : IS_PRODUCTION_STORE ? 'pending' : 'failed',
              paymentMethod: 'Razorpay Hosted Checkout',
              razorpayOrderId: data.razorpayOrderId,
              razorpayPaymentId: vRes.razorpayPaymentId,
              mode: data.mode === 'live' ? 'live' : 'test',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            recordCompletedOrder(order);
            if (vRes.ok && vRes.paymentStatus === 'captured') clearCart();
            else if (IS_PRODUCTION_STORE) notify('Payment confirmation pending. Do not pay again; check your library.', 'info');
            navigate({ page: 'payment-status', orderId: order.id });
          },
        });
        rzp.open();
        hostedOpen = IS_PRODUCTION_STORE;
      } else {
        notify('Gateway keys are not configured for hosted checkout.', 'error');
      }
    } catch {
      notify('Network error creating order.', 'error');
    } finally {
      if (!hostedOpen) setProcessing(false);
    }
  };

  const resolveDemoPayment = async (outcome: 'success' | 'failed') => {
    if (!pendingDemoOrder) return;
    setProcessing(true);
    try {
      const data = await verifyCheckoutPayment({
        orderId: pendingDemoOrder.orderId,
        demoOutcome: outcome,
      });
      const order: Order = {
        id: pendingDemoOrder.orderId,
        invoiceNumber: pendingDemoOrder.invoiceNumber,
        userId: session?.uid || `guest:${email.trim().toLowerCase()}`,
        userName: name.trim(),
        userEmail: email.trim().toLowerCase(),
        userPhone: normalizeCheckoutPhone(phone) || phone.trim(),
        items: toLegacyOrderItems(pendingDemoOrder.quote),
        couponCode: pendingDemoOrder.quote.appliedCoupon,
        subtotalPaise: pendingDemoOrder.quote.subtotalPaise,
        discountPaise: pendingDemoOrder.quote.discountPaise,
        taxPaise: pendingDemoOrder.quote.taxPaise,
        totalPaise: pendingDemoOrder.quote.totalPaise,
        currency: 'INR',
        paymentStatus: data.paymentStatus === 'captured' ? 'captured' : 'failed',
        paymentMethod: 'Razorpay Simulator (Test Mode)',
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
    <div className="mx-auto max-w-5xl px-4 pt-4 pb-4 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-4 border-b border-[#0B132B]/10 pb-3 sm:mb-9 sm:pb-6 dark:border-white/10">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Instant Digital Delivery · No Shipping Address Required · INR (₹)
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl font-semibold tracking-tight text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          Secure Checkout
        </h1>
      </div>

      {IS_PRODUCTION_STORE && !session?.emailVerified && <div className="mb-5 border border-[#D4AF37]/40 p-4 rounded-lg"><p className="text-sm font-medium">Sign in with a verified email to pay and access your PDF library.</p><AppLink to={{page:'login'}} className="inline-block mt-2 font-semibold underline">Sign in / verify account</AppLink></div>}
      {pendingDemoOrder ? (
        <div className="mx-auto max-w-lg border border-[#D4AF37]/45 bg-white p-8 text-center space-y-5 dark:bg-[#0E1833]">
          <Lock className="mx-auto h-8 w-8 text-[#8C6D14] dark:text-[#D4AF37]" />
          <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Test Payment Verification
          </h2>
          <p className="text-sm text-[#64748B] dark:text-[#B0BBD0]">
            No real charge occurs. Test how NETDigital verifies payments, unlocks PDFs and mock tests, issues invoices, or handles failed payments.
          </p>
          <div className="border border-[#0B132B]/10 bg-[#FAF9F6] p-4 text-left text-xs font-mono space-y-1.5 dark:border-white/10 dark:bg-[#0B132B]">
            <p>Order ID: {pendingDemoOrder.orderId}</p>
            <p>Invoice: {pendingDemoOrder.invoiceNumber}</p>
            <p>Gateway Ref: {pendingDemoOrder.razorpayOrderId}</p>
            <p className="pt-1 text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Payable: {formatINR(pendingDemoOrder.quote.totalPaise)}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => void resolveDemoPayment('success')}
              className="min-h-[44px] bg-[#059669] px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              Simulate Success
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => void resolveDemoPayment('failed')}
              className="min-h-[44px] border border-rose-300 bg-white px-4 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-900 dark:bg-[#0B132B] dark:text-rose-400"
            >
              Simulate Failure
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCreateOrder} className="grid grid-cols-1 gap-3 sm:gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="border border-[#0B132B]/12 bg-white p-4 sm:p-7 space-y-4 sm:space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
              <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                Digital Delivery Details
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
                    Email address (receipt &amp; access)
                  </label>
                  <input
                    type="email"
                    required
                    value={IS_PRODUCTION_STORE && session ? session.email : email}
                    readOnly={IS_PRODUCTION_STORE && Boolean(session)}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Mobile number <span className="text-rose-600">*</span> (required)
                  </label>
                  <input
                    id="checkout-phone"
                    name="customerPhone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    aria-required="true"
                    maxLength={32}
                    onBlur={() => { const normalized = normalizeCheckoutPhone(phone); if (normalized) setPhone(normalized); }}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile number"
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
                  I accept the Terms &amp; Conditions and Digital Delivery Policy. Purchased PDFs unlock after server-side payment verification.
                </span>
              </label>
            </div>
          </div>

          <aside className="space-y-4 lg:col-span-5">
            <div className="border border-[#0B132B]/12 bg-white p-4 sm:p-7 space-y-4 sm:space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
              <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                Order Summary
              </h2>

              <ul className="divide-y divide-[#0B132B]/10 text-sm dark:divide-white/10">
                {quote?.items.map((item) => (
                  <li key={`${item.itemType}-${item.itemId}`} className="flex items-start justify-between gap-3 py-2.5 sm:py-3">
                    <span className="text-[#0B132B] dark:text-[#E6DFCE]">{item.title}</span>
                    <span className="font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6] shrink-0">
                      {formatINR(item.unitPricePaise)}
                    </span>
                  </li>
                ))}
              </ul>

              {!IS_PRODUCTION_STORE && <div className="space-y-2 border-t border-[#0B132B]/10 pt-4 dark:border-white/10">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-[#8C6D14] dark:text-[#D4AF37]" />
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="NETODAY10"
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] py-2.5 pl-9 pr-3 text-xs font-mono uppercase text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadQuote(couponInput)}
                    disabled={quoteLoading}
                    className="border border-[#0B132B]/25 px-4 py-2 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/25 dark:text-[#FAF9F6]"
                  >
                    Apply
                  </button>
                </div>
              </div>}
              {(quoteLoading || (!quote && !quoteError)) && <p role="status" aria-live="polite" className="text-sm">Checking current prices…</p>}
              {quoteError && <div role="alert" className="space-y-2"><p className="text-xs text-rose-600 dark:text-rose-400">{quoteError}</p><button type="button" disabled={quoteLoading || processing} onClick={() => { if (IS_PRODUCTION_STORE && quoteError.includes('unavailable for secure delivery')) retryCart(); else void loadQuote(appliedCoupon || undefined); }} className="rounded border border-[#D4AF37] px-3 py-2 text-xs font-semibold">Retry pricing</button><AppLink to={{ page: 'cart' }} className="ml-3 text-xs underline">Review bag</AppLink></div>}

              <div className="space-y-2 border-t border-[#0B132B]/10 pt-4 text-sm tabular-nums dark:border-white/10">
                <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                  <span>Subtotal</span>
                  <span>{quote && !quoteLoading ? formatINR(quote.subtotalPaise) : "—"}</span>
                </div>
                {(quote?.discountPaise ?? 0) > 0 && (
                  <div className="flex justify-between text-[#059669] dark:text-emerald-400">
                    <span>Discount ({quote?.appliedCoupon})</span>
                    <span>-{formatINR(quote?.discountPaise ?? 0)}</span>
                  </div>
                )}
                {(quote?.taxPaise ?? 0) > 0 && (
                  <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                    <span>GST ({quote?.taxRatePercent}%)</span>
                    <span>{formatINR(quote?.taxPaise ?? 0)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#0B132B]/10 pt-3 text-base font-bold text-[#0B132B] dark:border-white/10 dark:text-[#FAF9F6]">
                  <span>Total Payable</span>
                  <span className="font-editorial text-xl">{quote && !quoteLoading ? formatINR(quote.totalPaise) : "—"}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={processing || quoteLoading || (IS_PRODUCTION_STORE && (!quote || !!quoteError || !session?.emailVerified || !acceptedTerms))}
                className="btn-gold-gradient flex w-full min-h-[48px] items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-bold cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8C6D14]"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {processing
                    ? 'Preparing order...'
                    : quoteLoading || (!quote && !quoteError)
                      ? 'Checking current prices…'
                    : quote && quote.totalPaise === 0
                      ? 'Complete Free Order'
                      : 'Pay Securely with Razorpay'}
                </span>
              </button>
              <p className="text-center text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                UPI, cards, net banking &amp; wallets via Razorpay hosted checkout. Card details never touch our servers.
              </p>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
};

export const PaymentStatusPage: React.FC<{ orderId?: string }> = ({ orderId }) => {
  const { orders, entitlements, requestSecureDownload, session, notify } = useStore();
  const order = IS_PRODUCTION_STORE ? orders.find(o=>o.id===orderId && o.userId===session?.uid) : orders.find((o) => o.id === orderId) || orders[0];
  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);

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

  const openInvoice = async () => {
    const res = await fetchOrderInvoice(order.id, {
      userId: session?.uid || `guest:${order.userEmail.toLowerCase()}`,
      email: order.userEmail,
    });
    if (!res.ok || !res.invoice) {
      notify(res.error || 'Invoice not available yet.', 'error');
      return;
    }
    setInvoice(res.invoice);
  };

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
            {ok ? 'Payment Verified' : IS_PRODUCTION_STORE ? 'Payment Status' : 'Action Required'}
          </p>
          <h1 className="font-editorial mt-1.5 text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            {ok ? 'Your Digital Access Is Ready' : IS_PRODUCTION_STORE ? 'Payment Confirmation Pending' : 'Payment Incomplete'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
            {ok
              ? 'Your purchase entitlement is now active. View your receipt, download PDFs, or launch mock tests from your dashboard.'
              : IS_PRODUCTION_STORE ? 'Please refresh your library shortly. If money was debited, do not pay again; contact support with the order ID.' : 'The payment could not be confirmed. You may retry safely from checkout.'}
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
          {ok && (
            <button
              type="button"
              onClick={() => void openInvoice()}
              className="border border-[#D4AF37] px-5 py-3 text-sm font-semibold text-[#8C6D14] hover:bg-[#D4AF37]/10 dark:text-[#D4AF37]"
            >
              View Invoice
            </button>
          )}
          <AppLink
            to={{ page: 'dashboard', tab: 'downloads' }}
            className="bg-[#0B132B] px-6 py-3 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            My Downloads
          </AppLink>
          <AppLink
            to={{ page: 'dashboard', tab: 'exams' }}
            className="border border-[#0B132B]/25 px-6 py-3 text-sm font-semibold text-[#0B132B] dark:border-white/25 dark:text-[#FAF9F6]"
          >
            My Mock Tests
          </AppLink>
        </div>
      </div>

      {invoice && <InvoiceModal invoice={invoice} onClose={() => setInvoice(null)} />}
    </div>
  );
};
