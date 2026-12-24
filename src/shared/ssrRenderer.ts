import { isSafeHrefOrUrl } from './siteBuilder.ts';
import type { AppRoute } from '../types/store.ts';
import {
  SEO_BLOG_ARTICLES,
  SEO_CATEGORIES,
  SEO_FAQS,
  SEO_POLICIES,
  SEO_PRODUCTS,
  SEO_STORE,
  formatSeoINR,
} from './seoCatalog.ts';
import {
  buildSeoHeadTags,
  escapeHtml,
  getGoneSeoMeta,
  getRouteSeoMeta,
  type SeoCatalogSource,
} from './seo.ts';
import { POLICY_PATH_MAP } from './routes.ts';
import { INITIAL_MOCK_TESTS } from '../data/mockTests.ts';

function renderHeaderHtml(): string {
  return `<header style="border-bottom:1px solid rgba(232,183,62,0.25);background:#071426;">
    <div style="max-width:80rem;margin:0 auto;padding:1rem 1.5rem;display:flex;align-items:center;justify-content:space-between;gap:1rem;">
      <a href="/" style="font-family:'Manrope','Plus Jakarta Sans',sans-serif;font-weight:800;font-size:1.15rem;color:#FFFFFF;text-decoration:none;">NEToday <span style="color:#F9D978;">Store</span></a>
      <nav aria-label="Primary navigation" style="display:flex;gap:1.25rem;font-size:0.85rem;">
        <a href="/products" style="color:#E2E8F0;text-decoration:none;">Study Bundles</a>
        <a href="/categories" style="color:#E2E8F0;text-decoration:none;">Exams</a>
        <a href="/mock-tests" style="color:#E2E8F0;text-decoration:none;">Mock Tests</a>
        <a href="/free-resources" style="color:#E2E8F0;text-decoration:none;">Free Resources</a>
        <a href="/about" style="color:#E2E8F0;text-decoration:none;">About</a>
        <a href="/contact" style="color:#E2E8F0;text-decoration:none;">Contact</a>
      </nav>
    </div>
  </header>`;
}

function renderFooterHtml(): string {
  return `<footer style="margin-top:4rem;background:#071426;color:#E2E8F0;padding:2.5rem 1.5rem;border-top:1px solid rgba(232,183,62,0.3);">
    <div style="max-width:80rem;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:1.5rem;font-size:0.875rem;">
      <div>
        <strong style="font-family:'Manrope','Plus Jakarta Sans',sans-serif;color:#FFFFFF;">${escapeHtml(SEO_STORE.name)}</strong>
        <p style="margin:0.5rem 0 0;color:#94A3B8;">${escapeHtml(SEO_STORE.parentCompany)} · ${escapeHtml(SEO_STORE.address)}</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:1rem;">
        <a href="/about" style="color:#CBD5E1;text-decoration:none;">About</a>
        <a href="/help" style="color:#CBD5E1;text-decoration:none;">Help Centre</a>
        <a href="/contact" style="color:#CBD5E1;text-decoration:none;">Contact</a>
        <a href="/privacy-policy" style="color:#CBD5E1;text-decoration:none;">Privacy</a>
        <a href="/terms-and-conditions" style="color:#CBD5E1;text-decoration:none;">Terms</a>
        <a href="/refund-policy" style="color:#CBD5E1;text-decoration:none;">Refunds</a>
      </div>
    </div>
  </footer>`;
}

/**
 * Generates semantic, crawlable HTML for the initial HTTP response so Googlebot,
 * link unfurlers, and non-JS clients receive complete page & product content.
 */
export function renderSsrBodyContent(route: AppRoute, catalog?: SeoCatalogSource): string {
  const products = (catalog?.products ?? SEO_PRODUCTS).filter((p) => p.status === 'published');
  const categories = (catalog?.categories ?? SEO_CATEGORIES).filter((c) => c.status === 'active');
  const blogArticles = catalog?.blogArticles ?? SEO_BLOG_ARTICLES;

  let main = '';

  if (catalog?.cmsPage) {
    const p=catalog.cmsPage;
    main = `<article style="max-width:55rem;margin:auto;padding:2rem 1.25rem"><h1>${escapeHtml(p.title)}</h1><p>${escapeHtml(p.summary)}</p>${p.sections.filter(s=>s.enabled!==false&&!s.deleted).map(s=>`<section><h2>${escapeHtml(s.title)}</h2><p style="white-space:pre-wrap">${escapeHtml(s.subtitle)}</p>${s.ctaLabel&&s.ctaHref&&isSafeHrefOrUrl(s.ctaHref)?`<a href="${escapeHtml(s.ctaHref)}">${escapeHtml(s.ctaLabel)}</a>`:''}</section>`).join('')}</article>`;
  } else if (route.page === 'home') {
    const productLinks = products
      .map(
        (p) =>
          `<article style="border:1px solid rgba(11,19,43,0.1);padding:1rem;background:#fff;">
            <p style="font-size:0.75rem;color:#64748B;margin:0;">${escapeHtml(p.categoryName)} · ${p.pages} pages</p>
            <h3 style="margin:0.5rem 0;font-family:'Playfair Display',Georgia,serif;"><a href="/product/${escapeHtml(p.slug)}" style="color:#0B132B;text-decoration:none;">${escapeHtml(p.title)}</a></h3>
            <p style="font-size:0.875rem;color:#64748B;">${escapeHtml(p.shortDescription)}</p>
            <p style="font-weight:700;color:#0B132B;">${escapeHtml(formatSeoINR(p.isFree ? 0 : p.discountedPricePaise))}</p>
          </article>`
      )
      .join('');
    const catLinks = categories
      .map((c) => `<li><a href="/category/${escapeHtml(c.slug)}" style="color:#0B132B;">${escapeHtml(c.name)}</a></li>`)
      .join('');
    const faqHtml = (catalog?.faqs ?? SEO_FAQS).map(
      (f) => `<div style="padding:0.75rem 0;border-bottom:1px solid rgba(11,19,43,0.1);"><h3>${escapeHtml(f.q)}</h3><p style="color:#64748B;">${escapeHtml(f.a)}</p></div>`
    ).join('');

    main = `<section style="background:linear-gradient(135deg,#071426 0%,#102B50 100%);color:#FFFFFF;padding:3rem 1.5rem;">
      <div style="max-width:80rem;margin:0 auto;">
        <p style="font-size:0.75rem;color:#F9D978;letter-spacing:0.12em;text-transform:uppercase;">NEToday Store · Tripura &amp; Northeast India</p>
        <h1 style="font-family:'Manrope','Plus Jakarta Sans',sans-serif;font-weight:800;font-size:2.4rem;color:#FFFFFF;margin:0.5rem 0 1rem;">Premium Study Materials for Govt. &amp; Competitive Exams</h1>
        <p style="max-width:42rem;color:#E2E8F0;line-height:1.6;">Exam-focused PDF bundles, topic-wise notes and MCQs, updated study materials, and instant download after successful payment.</p>
        <p style="margin-top:1.25rem;"><a href="/bundles" style="color:#F9D978;font-weight:700;">Explore Study Bundles</a> · <a href="/free-resources" style="color:#FFFFFF;font-weight:600;">Get Free Sample</a></p>
      </div>
    </section>
    <section style="max-width:80rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h2>Digital Study Editions</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:1rem;">${productLinks}</div>
      <h2>Exam Categories</h2>
      <ul>${catLinks}</ul>
      <h2>Frequently Asked Questions</h2>
      ${faqHtml}
    </section>`;
  } else if (route.page === 'product') {
    const product = products.find((p) => p.slug === route.slug);
    if (!product) {
      main = renderNotFoundInner(`/product/${route.slug}`);
    } else {
      const toc = product.tableOfContents.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
      const sampleQs = (product.sampleQuestions || [])
        .map(
          (sq, i) =>
            `<div><p><strong>Q${i + 1}. ${escapeHtml(sq.q)}</strong></p><ul>${sq.options
              .map((opt, oi) => `<li>(${String.fromCharCode(65 + oi)}) ${escapeHtml(opt)}</li>`)
              .join('')}</ul><p>Answer: ${String.fromCharCode(65 + sq.answerIndex)} — ${escapeHtml(sq.explanation)}</p></div>`
        )
        .join('');
      const related = products
        .filter((p) => p.id !== product.id)
        .slice(0, 3)
        .map((r) => `<li><a href="/product/${escapeHtml(r.slug)}">${escapeHtml(r.title)}</a> — ${escapeHtml(formatSeoINR(r.isFree ? 0 : r.discountedPricePaise))}</li>`)
        .join('');

      main = `<article style="max-width:64rem;margin:0 auto;padding:2.5rem 1.5rem;">
        <nav aria-label="Breadcrumb" style="font-size:0.875rem;color:#64748B;margin-bottom:1.5rem;">
          <a href="/">Home</a> / <a href="/category/${escapeHtml(product.categorySlug)}">${escapeHtml(product.categoryName)}</a> / <span>${escapeHtml(product.title)}</span>
        </nav>
        <p style="font-size:0.75rem;color:#8C6D14;">${escapeHtml(product.categoryName)} · ${escapeHtml(product.fileFormat)} · Edition ${escapeHtml(product.version.replace('-demo', ''))}</p>
        <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">${escapeHtml(product.title)}</h1>
        <p style="font-size:1.125rem;color:#64748B;line-height:1.6;">${escapeHtml(product.fullDescription)}</p>
        <p style="font-size:1.5rem;font-weight:700;color:#0B132B;">Price: ${escapeHtml(formatSeoINR(product.isFree ? 0 : product.discountedPricePaise))}${!product.isFree && product.regularPricePaise > product.discountedPricePaise ? ` <s>${escapeHtml(formatSeoINR(product.regularPricePaise))}</s>` : ''}</p>
        <ul>
          <li>Pages: ${product.pages}</li>
          <li>File Format: ${escapeHtml(product.fileFormat)}</li>
          <li>File Size: ${escapeHtml(product.fileSize)}</li>
          <li>Language: ${escapeHtml(product.language)}</li>
          <li>Author: ${escapeHtml(product.author)}</li>
          <li>Last Updated: ${escapeHtml(product.lastUpdated)}</li>
        </ul>
        <h2>Syllabus &amp; Table of Contents</h2>
        <ol>${toc}</ol>
        ${sampleQs ? `<h2>Sample Format Preview</h2>${sampleQs}` : ''}
        <p style="font-size:0.875rem;color:#64748B;">${escapeHtml(product.samplePreviewNote)}</p>
        <h2>Related Editions</h2>
        <ul>${related}</ul>
      </article>`;
    }
  } else if (route.page === 'products') {
    let list = products;
    let heading = 'All Digital Editions';
    let desc = 'Browse the complete catalogue of competitive exam guides, MCQ banks, and resume templates.';
    if (route.categorySlug) {
      const cat = categories.find((c) => c.slug === route.categorySlug);
      if (!cat) {
        main = renderNotFoundInner(`/category/${route.categorySlug}`);
      } else {
        list = products.filter((p) => p.categoryId === cat.id);
        heading = cat.name;
        desc = cat.description;
      }
    } else if (route.filter === 'bundles') {
      list = products.filter((p) => p.isBundle);
      heading = 'Exclusive Digital Bundles';
      desc = 'Value bundles combining multiple exam preparation guides and templates.';
    } else if (route.filter === 'free') {
      list = products.filter((p) => p.isFree);
      heading = 'Free Sample Downloads';
      desc = 'Complimentary study planners and sample competitive exam resources.';
    } else if (route.filter === 'bestsellers') {
      list = products.filter((p) => p.bestseller);
      heading = 'Bestselling Editions';
    } else if (route.filter === 'featured') {
      list = products.filter((p) => p.featured);
      heading = 'Featured Editions';
    }

    if (!main) {
      const items = list
        .map(
          (p) =>
            `<article style="border:1px solid rgba(11,19,43,0.1);padding:1rem;background:#fff;">
              <h2><a href="/product/${escapeHtml(p.slug)}" style="color:#0B132B;text-decoration:none;">${escapeHtml(p.title)}</a></h2>
              <p>${escapeHtml(p.shortDescription)}</p>
              <p><strong>${escapeHtml(formatSeoINR(p.isFree ? 0 : p.discountedPricePaise))}</strong> · ${p.pages} pages</p>
            </article>`
        )
        .join('');
      main = `<section style="max-width:80rem;margin:0 auto;padding:2.5rem 1.5rem;">
        <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">${escapeHtml(heading)}</h1>
        <p style="color:#64748B;">${escapeHtml(desc)}</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:1rem;">${items || '<p>No editions currently listed in this category. <a href="/products">View all editions</a>.</p>'}</div>
      </section>`;
    }
  } else if (route.page === 'categories') {
    const items = categories
      .map((c) => {
        const count = products.filter((p) => p.categoryId === c.id).length;
        return `<li><h2><a href="/category/${escapeHtml(c.slug)}" style="color:#0B132B;">${escapeHtml(c.name)}</a></h2><p>${escapeHtml(c.description)} (${count} editions)</p></li>`;
      })
      .join('');
    main = `<section style="max-width:80rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">Exam Categories</h1>
      <p style="color:#64748B;">Structured preparation tracks covering Tripura Government Exams, Northeast India recruitment, national competitive tests, and career templates.</p>
      <ul>${items}</ul>
    </section>`;
  } else if (route.page === 'blog') {
    if (route.slug) {
      const post = blogArticles.find((a) => a.slug === route.slug);
      if (!post) {
        main = renderNotFoundInner(`/blog/${route.slug}`);
      } else {
        main = `<article style="max-width:48rem;margin:0 auto;padding:2.5rem 1.5rem;">
          <p><a href="/blog">← All Articles</a></p>
          <p style="font-size:0.75rem;color:#8C6D14;">${escapeHtml(post.category)} · ${escapeHtml(post.publishedAt)} · ${escapeHtml(post.readTime)}</p>
          <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">${escapeHtml(post.title)}</h1>
          <p style="line-height:1.7;color:#475569;">${escapeHtml(post.content)}</p>
        </article>`;
      }
    } else {
      const list = blogArticles
        .map(
          (a) =>
            `<article style="padding:1.25rem 0;border-bottom:1px solid rgba(11,19,43,0.1);">
              <p style="font-size:0.75rem;color:#64748B;">${escapeHtml(a.category)} · ${escapeHtml(a.publishedAt)} · ${escapeHtml(a.readTime)}</p>
              <h2><a href="/blog/${escapeHtml(a.slug)}" style="color:#0B132B;">${escapeHtml(a.title)}</a></h2>
              <p style="color:#64748B;">${escapeHtml(a.excerpt)}</p>
            </article>`
        )
        .join('');
      main = `<section style="max-width:56rem;margin:0 auto;padding:2.5rem 1.5rem;">
        <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">Study Journal</h1>
        <p style="color:#64748B;">Exam strategies, career formatting guides, and platform releases.</p>
        ${list}
      </section>`;
    }
  } else if (route.page === 'mock-tests') {
    const tests = (catalog?.mockTests ?? INITIAL_MOCK_TESTS).filter((t) => t.published);
    const cards = tests
      .map(
        (t) =>
          `<article style="border:1px solid rgba(11,19,43,0.12);padding:1.25rem;background:#fff;">
            <p style="font-size:0.75rem;color:#8C6D14;margin:0;">${escapeHtml(t.examCategory)} · ${t.questions.length} MCQs · ${t.durationMinutes} min</p>
            <h2 style="margin:0.5rem 0;font-family:'Playfair Display',Georgia,serif;"><a href="/mock-test/${escapeHtml(t.slug)}" style="color:#0B132B;text-decoration:none;">${escapeHtml(t.title)}</a></h2>
            <p style="font-size:0.875rem;color:#64748B;">${escapeHtml(t.description)}</p>
            <p style="font-size:0.8rem;color:#0B132B;">+${t.marksPerQuestion} / -${t.negativeMarks} marking · ${escapeHtml(t.difficulty)}</p>
          </article>`
      )
      .join('');
    main = `<section style="max-width:80rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">Free Online Mock Tests</h1>
      <p style="color:#64748B;">Timed practice tests for Tripura GK, LDC &amp; UDC, JRBT Group D, Banking, and SSC with instant scoring and detailed explanations.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:1rem;margin-top:1.5rem;">${cards}</div>
    </section>`;
  } else if (route.page === 'mock-test') {
    const test = (catalog?.mockTests ?? INITIAL_MOCK_TESTS).find((t) => t.slug === route.slug && t.published);
    if (!test) {
      main = `<article style="max-width:56rem;margin:0 auto;padding:2.5rem 1.5rem;">
        <p><a href="/mock-tests">← All Mock Tests</a></p>
        <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2rem;color:#0B132B;">NETDigital CBT Examination</h1>
        <p style="line-height:1.7;color:#475569;">Loading examination instructions and server-verified session…</p>
      </article>`;
    } else {
      const sampleList = test.questions
        .slice(0, 3)
        .map((q, i) => `<li><strong>Q${i + 1}.</strong> ${escapeHtml(q.question)}</li>`)
        .join('');
      main = `<article style="max-width:56rem;margin:0 auto;padding:2.5rem 1.5rem;">
        <p><a href="/mock-tests">← All Mock Tests</a></p>
        <p style="font-size:0.75rem;color:#8C6D14;">${escapeHtml(test.examCategory)} · ${test.questions.length} MCQs · ${test.durationMinutes} min · +${test.marksPerQuestion}/-${test.negativeMarks}</p>
        <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">${escapeHtml(test.title)}</h1>
        <p style="line-height:1.7;color:#475569;">${escapeHtml(test.description)}</p>
        <h2>Sample Questions Included</h2>
        <ul>${sampleList}</ul>
      </article>`;
    }
  } else if (route.page === 'policy') {
    const policy = SEO_POLICIES.find((p) => p.type === route.type);
    if (!policy) {
      main = renderNotFoundInner(POLICY_PATH_MAP[route.type] || '/policy');
    } else {
      main = `<article style="max-width:48rem;margin:0 auto;padding:2.5rem 1.5rem;">
        <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">${escapeHtml(policy.title)}</h1>
        <p style="font-size:0.75rem;color:#64748B;">Updated: ${escapeHtml(policy.updated)}</p>
        ${policy.sections.map((s) => `<h2>${escapeHtml(s.heading)}</h2><p style="color:#475569;">${escapeHtml(s.body)}</p>`).join('')}
      </article>`;
    }
  } else if (route.page === 'about') {
    main = `<section style="max-width:48rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h1>About ${escapeHtml(SEO_STORE.name)}</h1>
      <p>${escapeHtml(SEO_STORE.name)} is a digital educational publishing platform crafted and managed by ${escapeHtml(SEO_STORE.parentCompany)} in ${escapeHtml(SEO_STORE.address)}.</p>
    </section>`;
  } else if (route.page === 'contact') {
    main = `<section style="max-width:48rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h1>Contact Us</h1>
      <p>Operator: ${escapeHtml(SEO_STORE.parentCompany)} · ${escapeHtml(SEO_STORE.address)}</p>
      <p>Support Email: ${escapeHtml(SEO_STORE.supportEmail)}</p>
      <p><a href="/help">Open Help Centre &amp; Ticket Form</a></p>
    </section>`;
  } else if (route.page === 'help') {
    main = `<section style="max-width:48rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h1>Help Centre</h1>
      <p>Ask a policy question or submit a support ticket for payments, downloads, or refunds.</p>
      ${(catalog?.faqs ?? SEO_FAQS).map((f) => `<h2>${escapeHtml(f.q)}</h2><p>${escapeHtml(f.a)}</p>`).join('')}
    </section>`;
  } else if (route.page === 'verify-order') {
    main = `<section style="max-width:48rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h1>Verify Order Status</h1>
      <p>Confirm the payment status of a NEToday Digital Store order ID securely.</p>
    </section>`;
  } else if (route.page === 'not-found') {
    main = renderNotFoundInner(route.path || '/404');
  } else {
    main = `<section style="max-width:48rem;margin:0 auto;padding:2.5rem 1.5rem;">
      <h1>${escapeHtml(SEO_STORE.name)}</h1>
      <p>Loading application...</p>
    </section>`;
  }

  return `<div style="min-height:100vh;display:flex;flex-direction:column;">${renderHeaderHtml()}<main style="flex:1;">${main}</main>${renderFooterHtml()}</div>`;
}

function renderNotFoundInner(path: string): string {
  return `<section style="max-width:40rem;margin:0 auto;padding:5rem 1.5rem;text-align:center;">
    <p style="font-size:0.75rem;letter-spacing:0.14em;color:#8C6D14;">ERROR 404</p>
    <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:2.25rem;color:#0B132B;">Page Not Found</h1>
    <p style="color:#64748B;">We could not find <code>${escapeHtml(path)}</code> in the NEToday Digital Store catalogue.</p>
    <p><a href="/" style="color:#0B132B;font-weight:600;">Return Home</a> · <a href="/products" style="color:#8C6D14;font-weight:600;">Browse Catalogue</a></p>
  </section>`;
}

/**
 * Inject route-specific SEO tags (title, meta description, canonical, OG, Twitter,
 * JSON-LD) and complete semantic SSR HTML into the Vite index.html shell.
 */
export function renderSsrHtml(
  htmlTemplate: string,
  route: AppRoute,
  baseUrl: string,
  catalog?: SeoCatalogSource
): { html: string; status: 200 | 404 | 410 } {
  const meta = getRouteSeoMeta(route, baseUrl, catalog);
  const seoHead = buildSeoHeadTags(meta);
  const ssrBody = renderSsrBodyContent(route, catalog);

  let html = htmlTemplate;

  // Replace marked SEO head block if present
  if (html.includes('<!--SEO_HEAD_START-->') && html.includes('<!--SEO_HEAD_END-->')) {
    html = html.replace(
      /<!--SEO_HEAD_START-->[\s\S]*?<!--SEO_HEAD_END-->/,
      `<!--SEO_HEAD_START-->\n    ${seoHead}\n    <!--SEO_HEAD_END-->`
    );
  } else {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, '');
    html = html.replace('</head>', `    ${seoHead}\n  </head>`);
  }

  // Inject crawlable semantic HTML into #root
  html = html.replace(
    /<div id="root">[\s\S]*?<\/div>/i,
    `<div id="root">${ssrBody}</div>`
  );

  // Inject initial route metadata so client avoids extra guesses on first paint
  const initialDataScript = `<script>window.__NETODAY_INITIAL_STATUS__=${meta.httpStatus};</script>`;
  html = html.replace('</body>', `${initialDataScript}\n  </body>`);

  return { html, status: meta.httpStatus };
}

/**
 * Render an HTTP 410 Gone HTML document for permanently removed URLs.
 */
export function renderGoneHtml(
  htmlTemplate: string,
  path: string,
  baseUrl: string
): { html: string; status: 410 } {
  const meta = getGoneSeoMeta(baseUrl);
  const seoHead = buildSeoHeadTags(meta);
  const ssrBody = `<div style="min-height:100vh;display:flex;flex-direction:column;">${renderHeaderHtml()}<main style="flex:1;"><section style="max-width:40rem;margin:0 auto;padding:5rem 1.5rem;text-align:center;">
    <p style="font-size:0.75rem;letter-spacing:0.14em;color:#8A6208;font-weight:700;">HTTP 410 GONE</p>
    <h1 style="font-family:'Manrope','Plus Jakarta Sans',sans-serif;font-weight:800;font-size:2.1rem;color:#101828;">Content Permanently Removed</h1>
    <p style="color:#667085;">The resource at <code>${escapeHtml(path)}</code> has been permanently retired from the NEToday Store catalogue.</p>
    <p style="margin-top:1.5rem;"><a href="/" style="color:#071426;font-weight:700;">Return Home</a> · <a href="/products" style="color:#8A6208;font-weight:700;">Browse Study Materials</a></p>
  </section></main>${renderFooterHtml()}</div>`;

  let html = htmlTemplate;
  if (html.includes('<!--SEO_HEAD_START-->') && html.includes('<!--SEO_HEAD_END-->')) {
    html = html.replace(
      /<!--SEO_HEAD_START-->[\s\S]*?<!--SEO_HEAD_END-->/,
      `<!--SEO_HEAD_START-->\n    ${seoHead}\n    <!--SEO_HEAD_END-->`
    );
  }
  html = html.replace(/<div id="root">[\s\S]*?<\/div>/i, `<div id="root">${ssrBody}</div>`);
  html = html.replace('</body>', `<script>window.__NETODAY_INITIAL_STATUS__=410;</script>\n  </body>`);
  return { html, status: 410 };
}
