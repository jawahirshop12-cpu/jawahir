/* ==========================================================================
   FashionFlow Pro — Pure Vanilla JavaScript Application
   ========================================================================== */

(function () {
  'use strict';

  var Store = window.FashionFlowStore;

  var ICONS = {
    bag: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    lock: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    search: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    x: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    trash: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    arrowRight: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
    arrowLeft: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>',
    chevronLeft: '<svg class="icon icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    chevronRight: '<svg class="icon icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    eye: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    check: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    truck: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>',
    shield: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>',
    packageSearch: '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" x2="12" y1="22" y2="12"/><circle cx="18.5" cy="15.5" r="2.5"/><path d="M20.27 17.27 22 19"/></svg>'
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var state = {
    viewMode: 'store', // 'store' | 'checkout' | 'admin'
    selectedCategoryId: 'all',
    searchQuery: '',
    sortBy: 'featured',
    cart: Store.getCart(),
    cartDrawerOpen: false,
    cardSelections: {}, // productId -> { size, color, imageIdx }
    detailModal: null, // { productId, size, color, qty, imageIdx }
    orderLookupOpen: false,
    lookupInput: '',
    lookupResult: null,
    lookupError: null,
    heroIdx: 1,
    heroTransitioning: true,
    heroTimer: null,
    // Checkout state
    checkoutItems: [],
    checkoutSource: 'buy_now',
    checkoutForm: {
      name: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      postalCode: '',
      notes: '',
      deliveryZone: 'in_dhaka'
    },
    checkoutFieldErrors: {},
    checkoutError: null,
    confirmedOrder: null,
    idempotencyKey: 'idem-' + Date.now(),
    // Admin state
    adminToken: null,
    adminUser: null,
    adminLoginError: null,
    adminTab: 'overview', // overview | products | categories | orders | settings | security
    adminMobileOpen: false,
    adminToast: null,
    adminProductSearch: '',
    adminEditingProduct: null,
    adminEditingCategory: null,
    adminSelectedOrderId: null,
    adminOrderSearch: '',
    adminOrderStatus: 'ALL',
    adminSettingsDraft: null
  };

  function getCardSelection(prod) {
    if (!state.cardSelections[prod.id]) {
      state.cardSelections[prod.id] = {
        size: (prod.sizes && prod.sizes[0]) || 'Standard',
        color: (prod.colors && prod.colors[0] && prod.colors[0].name) || 'Default',
        imageIdx: 0
      };
    }
    return state.cardSelections[prod.id];
  }

  function showAdminToast(type, message) {
    state.adminToast = { type: type, message: message };
    render();
    setTimeout(function () {
      state.adminToast = null;
      render();
    }, 3500);
  }

  function addToCart(productId, size, color, quantity) {
    var storefront = Store.getStorefront();
    var prod = storefront.products.find(function (p) { return p.id === productId; });
    if (!prod || prod.stock <= 0) return;

    var selSize = size || (prod.sizes && prod.sizes[0]) || 'Standard';
    var selColor = color || (prod.colors && prod.colors[0] && prod.colors[0].name) || 'Default';
    var qty = Math.max(1, quantity || 1);

    var existing = state.cart.find(function (it) {
      return it.productId === productId && it.size === selSize && it.color === selColor;
    });
    if (existing) {
      existing.quantity = Math.min(prod.stock, existing.quantity + qty);
    } else {
      state.cart.push({
        productId: productId,
        size: selSize,
        color: selColor,
        quantity: Math.min(prod.stock, qty)
      });
    }
    Store.saveCart(state.cart);
  }

  function startBuyNow(productId, size, color, quantity) {
    var storefront = Store.getStorefront();
    var prod = storefront.products.find(function (p) { return p.id === productId; });
    if (!prod || prod.stock <= 0) return;

    state.detailModal = null;
    state.checkoutItems = [{
      productId: prod.id,
      size: size || (prod.sizes && prod.sizes[0]) || 'Standard',
      color: color || (prod.colors && prod.colors[0] && prod.colors[0].name) || 'Default',
      quantity: Math.max(1, quantity || 1)
    }];
    state.checkoutSource = 'buy_now';
    state.confirmedOrder = null;
    state.checkoutError = null;
    state.checkoutFieldErrors = {};
    state.idempotencyKey = 'idem-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    state.viewMode = 'checkout';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Hero slideshow management
  function setupHeroCarouselTimer() {
    if (state.heroTimer) {
      clearInterval(state.heroTimer);
      state.heroTimer = null;
    }
    if (state.viewMode !== 'store') return;
    var settings = Store.getStorefront().settings;
    var slides = (settings.heroImages && settings.heroImages.length > 0)
      ? settings.heroImages
      : [settings.heroImage];
    if (slides.length <= 1 || settings.heroAutoplay === false) return;

    var intervalSec = (settings.heroIntervalSeconds && settings.heroIntervalSeconds > 0)
      ? settings.heroIntervalSeconds
      : 3;

    state.heroTimer = setInterval(function () {
      var track = document.getElementById('hero-track');
      if (!track) return;
      state.heroTransitioning = true;
      state.heroIdx += 1;
      updateHeroTrackDOM(slides.length);
    }, intervalSec * 1000);
  }

  function updateHeroTrackDOM(slideCount) {
    var track = document.getElementById('hero-track');
    if (!track) return;
    track.style.transition = state.heroTransitioning
      ? 'transform 1000ms cubic-bezier(0.25, 1, 0.5, 1)'
      : 'none';
    track.style.transform = 'translate3d(-' + (state.heroIdx * 100) + '%, 0, 0)';

    var dots = document.querySelectorAll('.hero-dot');
    var activeDot = slideCount > 1 ? ((state.heroIdx - 1 + slideCount) % slideCount) : 0;
    dots.forEach(function (dot, idx) {
      dot.className = 'hero-dot ' + (idx === activeDot ? 'active' : 'inactive');
    });
  }

  function bindHeroTrackEvents(slideCount) {
    var track = document.getElementById('hero-track');
    if (!track || slideCount <= 1) return;
    track.addEventListener('transitionend', function () {
      if (state.heroIdx >= slideCount + 1) {
        state.heroTransitioning = false;
        state.heroIdx = 1;
        updateHeroTrackDOM(slideCount);
      } else if (state.heroIdx <= 0) {
        state.heroTransitioning = false;
        state.heroIdx = slideCount;
        updateHeroTrackDOM(slideCount);
      }
    });
  }

  // ========================================================================
  // RENDERERS
  // ========================================================================

  function renderStorefront() {
    var data = Store.getStorefront();
    var settings = data.settings;
    var categories = data.categories;
    var products = data.products;
    var currency = settings.currencySymbol || '$';

    if (settings.shopName) {
      document.title = settings.shopName + ' — Fashion Storefront';
    }

    var heroImages = (settings.heroImages && settings.heroImages.length > 0)
      ? settings.heroImages.filter(Boolean)
      : [settings.heroImage];
    if (heroImages.length === 0) heroImages = ['./assets/images/hero_fashion_atelier_1791716726410.jpg'];

    var extendedSlides = heroImages.length > 1
      ? [heroImages[heroImages.length - 1]].concat(heroImages, [heroImages[0]])
      : heroImages;
    if (heroImages.length <= 1) state.heroIdx = 0;

    // Filter & sort products
    var q = state.searchQuery.trim().toLowerCase();
    var displayedProducts = products.filter(function (p) {
      var matchesCat = state.selectedCategoryId === 'all' || p.categoryIds.indexOf(state.selectedCategoryId) !== -1;
      var matchesSearch = !q ||
        p.name.toLowerCase().indexOf(q) !== -1 ||
        p.description.toLowerCase().indexOf(q) !== -1 ||
        p.sku.toLowerCase().indexOf(q) !== -1;
      return matchesCat && matchesSearch;
    }).slice().sort(function (a, b) {
      if (state.sortBy === 'price-asc') return a.price - b.price;
      if (state.sortBy === 'price-desc') return b.price - a.price;
      if (state.sortBy === 'newest') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return 0;
    });

    var activeCategory = categories.find(function (c) { return c.id === state.selectedCategoryId; }) || null;
    var totalCartCount = state.cart.reduce(function (s, it) { return s + it.quantity; }, 0);

    var headerHtml =
      '<header class="site-header">' +
        '<div class="header-inner">' +
          '<a href="#top" class="brand-link" data-action="go-home">' +
            (settings.logoUrl
              ? '<img src="' + esc(settings.logoUrl) + '" alt="' + esc(settings.shopName) + '" class="brand-logo-img" />'
              : esc(settings.shopName)) +
          '</a>' +
          '<nav class="main-nav" aria-label="Main navigation">' +
            '<a href="#shop" class="nav-link ' + (state.selectedCategoryId === 'all' ? 'active' : '') + '" data-action="select-cat" data-cat-id="all">All Collections</a>' +
            categories.slice(0, 3).map(function (cat) {
              return '<a href="#shop" class="nav-link ' + (state.selectedCategoryId === cat.id ? 'active' : '') + '" data-action="select-cat" data-cat-id="' + esc(cat.id) + '">' + esc(cat.name) + '</a>';
            }).join('') +
            '<button type="button" class="nav-btn" data-action="open-track-order">Track Order</button>' +
          '</nav>' +
          '<button type="button" class="bag-btn" data-action="open-cart">' +
            ICONS.bag +
            '<span>Bag</span>' +
            '<span class="font-mono-tabular">(' + totalCartCount + ')</span>' +
          '</button>' +
        '</div>' +
      '</header>';

    var heroHtml =
      '<section id="top" class="hero-section" aria-label="Hero Showcase">' +
        '<div class="hero-track-wrap">' +
          '<div id="hero-track" class="hero-track" style="transform: translate3d(-' + (state.heroIdx * 100) + '%, 0, 0);">' +
            extendedSlides.map(function (src, idx) {
              return '<div class="hero-slide"><img src="' + esc(src) + '" alt="' + esc(settings.heroHeadline) + ' - Slide ' + (idx + 1) + '" style="object-position:' + esc(settings.heroImagePosition || 'center') + ';" /></div>';
            }).join('') +
          '</div>' +
          '<div class="hero-scrim" style="opacity:' + ((settings.heroOverlayOpacity || 40) / 100) + ';"></div>' +
          '<div class="hero-gradient"></div>' +
        '</div>' +
        '<div class="hero-content">' +
          '<div class="hero-layout">' +
            '<div class="hero-copy">' +
              '<p class="hero-kicker">' + esc(settings.shopName) + ' · AUTUMN ARCHIVE</p>' +
              '<h1 class="hero-title">' + esc(settings.heroHeadline) + '</h1>' +
              '<p class="hero-subtitle">' + esc(settings.heroSubtitle) + '</p>' +
              '<div class="hero-actions">' +
                '<a href="' + esc(settings.heroPrimaryButtonLink || '#shop') + '" class="hero-btn-primary">' +
                  '<span>' + esc(settings.heroPrimaryButtonText || 'Shop Collection') + '</span>' + ICONS.arrowRight +
                '</a>' +
                (settings.showSecondaryButton && settings.heroSecondaryButtonText
                  ? '<a href="#shop" class="hero-btn-secondary"><span>' + esc(settings.heroSecondaryButtonText) + '</span></a>'
                  : '') +
              '</div>' +
            '</div>' +
            (heroImages.length > 1
              ? '<div class="hero-dots">' +
                  heroImages.map(function (_, i) {
                    var activeDot = (state.heroIdx - 1 + heroImages.length) % heroImages.length;
                    return '<button type="button" class="hero-dot ' + (i === activeDot ? 'active' : 'inactive') + '" data-action="hero-jump" data-slide="' + i + '" aria-label="Slide ' + (i + 1) + '"></button>';
                  }).join('') +
                '</div>'
              : '') +
          '</div>' +
        '</div>' +
        (heroImages.length > 1
          ? '<button type="button" class="hero-arrow hero-arrow-prev" data-action="hero-prev" aria-label="Previous hero image">' + ICONS.chevronLeft + '</button>' +
            '<button type="button" class="hero-arrow hero-arrow-next" data-action="hero-next" aria-label="Next hero image">' + ICONS.chevronRight + '</button>'
          : '') +
      '</section>';

    var catalogHtml =
      '<section id="shop" class="catalog-section">' +
        '<div class="catalog-header">' +
          '<div>' +
            '<h2 class="catalog-title">' + esc(activeCategory ? activeCategory.name : settings.featuredSectionTitle) + '</h2>' +
            '<p class="catalog-subtitle">' + esc(activeCategory ? activeCategory.description : settings.featuredSectionSubtitle) + '</p>' +
          '</div>' +
          '<div class="catalog-controls">' +
            '<div class="search-wrap">' +
              '<span class="search-icon">' + ICONS.search + '</span>' +
              '<input id="catalog-search" type="text" class="search-input" value="' + esc(state.searchQuery) + '" placeholder="Search garments..." aria-label="Search garments" />' +
            '</div>' +
            '<select id="catalog-sort" class="sort-select" aria-label="Sort products">' +
              '<option value="featured"' + (state.sortBy === 'featured' ? ' selected' : '') + '>Featured Pieces</option>' +
              '<option value="newest"' + (state.sortBy === 'newest' ? ' selected' : '') + '>Newest Arrivals</option>' +
              '<option value="price-asc"' + (state.sortBy === 'price-asc' ? ' selected' : '') + '>Price: Low to High</option>' +
              '<option value="price-desc"' + (state.sortBy === 'price-desc' ? ' selected' : '') + '>Price: High to Low</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<div class="category-meta">' +
            '<span>Category Navigation</span>' +
            '<span class="font-mono-tabular">' + displayedProducts.length + ' of ' + products.length + ' garments available</span>' +
          '</div>' +
          '<div class="category-tabs" role="tablist">' +
            '<button type="button" class="cat-tab ' + (state.selectedCategoryId === 'all' ? 'active' : '') + '" data-action="select-cat" data-cat-id="all">All Products (' + products.length + ')</button>' +
            categories.map(function (cat) {
              var count = products.filter(function (p) { return p.categoryIds.indexOf(cat.id) !== -1; }).length;
              return '<button type="button" class="cat-tab ' + (state.selectedCategoryId === cat.id ? 'active' : '') + '" data-action="select-cat" data-cat-id="' + esc(cat.id) + '">' + esc(cat.name) + ' (' + count + ')</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        (displayedProducts.length === 0
          ? '<div class="empty-state">' +
              '<h3 style="font-family:var(--font-display);font-size:1.35rem;font-weight:600;margin-bottom:0.75rem;">No Pieces in this Category</h3>' +
              '<p style="font-size:0.75rem;color:var(--stone-500);margin-bottom:1.25rem;">' + esc(activeCategory ? 'There are no garments currently assigned to "' + activeCategory.name + '".' : 'No products match your search query.') + '</p>' +
              '<button type="button" class="btn-primary-full" style="width:auto;padding:0.625rem 1.25rem;" data-action="reset-filters">Reset to All Products</button>' +
            '</div>'
          : '<div class="product-grid">' +
              displayedProducts.map(function (prod) {
                var sel = getCardSelection(prod);
                var imgs = (prod.images && prod.images.length > 0) ? prod.images : ['./assets/images/hero_fashion_atelier_1791716726410.jpg'];
                var activeImg = imgs[sel.imageIdx % imgs.length];
                var discount = (prod.originalPrice && prod.originalPrice > prod.price)
                  ? Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)
                  : null;
                var oos = prod.stock <= 0;
                var catObj = categories.find(function (c) { return prod.categoryIds.indexOf(c.id) !== -1; });
                var badge = oos ? 'Sold Out' : discount ? ('Save ' + discount + '%') : prod.newArrival ? 'New Arrival' : prod.featured ? 'Featured Piece' : (catObj ? catObj.name : 'Collection');

                return '<article class="product-card">' +
                  '<div class="product-media" data-action="view-details" data-prod-id="' + esc(prod.id) + '">' +
                    '<img src="' + esc(activeImg) + '" alt="' + esc(prod.name) + '" loading="lazy" />' +
                    '<div class="product-badge">' + esc(badge) + '</div>' +
                    (imgs.length > 1
                      ? '<button type="button" class="card-nav-btn card-nav-prev" data-action="card-img-prev" data-prod-id="' + esc(prod.id) + '" aria-label="Previous image">' + ICONS.chevronLeft + '</button>' +
                        '<button type="button" class="card-nav-btn card-nav-next" data-action="card-img-next" data-prod-id="' + esc(prod.id) + '" aria-label="Next image">' + ICONS.chevronRight + '</button>' +
                        '<div class="card-dots">' + imgs.map(function (_, idx) {
                          return '<button type="button" class="card-dot ' + ((sel.imageIdx % imgs.length) === idx ? 'active' : 'inactive') + '" data-action="card-img-set" data-prod-id="' + esc(prod.id) + '" data-idx="' + idx + '"></button>';
                        }).join('') + '</div>'
                      : '') +
                  '</div>' +
                  '<div class="product-body">' +
                    '<div>' +
                      '<h3 class="product-title" data-action="view-details" data-prod-id="' + esc(prod.id) + '">' + esc(prod.name) + '</h3>' +
                      '<div class="price-row font-mono-tabular">' +
                        '<span class="price-current">' + esc(currency) + prod.price.toFixed(2) + '</span>' +
                        (discount
                          ? '<span class="price-original">' + esc(currency) + prod.originalPrice.toFixed(2) + '</span>' +
                            '<span class="price-discount">-' + discount + '%</span>'
                          : '') +
                      '</div>' +
                    '</div>' +
                    '<div class="variants-box">' +
                      '<div class="variant-row">' +
                        '<span class="variant-label">Size</span>' +
                        '<div class="size-list">' +
                          prod.sizes.map(function (sz) {
                            return '<button type="button" class="size-btn ' + (sel.size === sz ? 'active' : '') + '" data-action="card-size" data-prod-id="' + esc(prod.id) + '" data-size="' + esc(sz) + '">' + esc(sz) + '</button>';
                          }).join('') +
                        '</div>' +
                      '</div>' +
                      '<div class="variant-row">' +
                        '<span class="variant-label">Color: <strong style="color:var(--stone-800);">' + esc(sel.color) + '</strong></span>' +
                        '<div class="color-list">' +
                          prod.colors.map(function (clr) {
                            return '<button type="button" class="swatch-btn ' + (sel.color === clr.name ? 'active' : '') + '" style="background-color:' + esc(clr.hex) + ';" title="' + esc(clr.name) + '" data-action="card-color" data-prod-id="' + esc(prod.id) + '" data-color="' + esc(clr.name) + '"></button>';
                          }).join('') +
                        '</div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="card-actions">' +
                      '<div class="card-actions-grid">' +
                        '<button type="button" class="btn-secondary-sm" data-action="view-details" data-prod-id="' + esc(prod.id) + '">' + ICONS.eye + '<span>View Details</span></button>' +
                        '<button type="button" class="btn-outline-sm" ' + (oos ? 'disabled' : '') + ' data-action="card-add-cart" data-prod-id="' + esc(prod.id) + '">' + ICONS.bag + '<span>Add to Cart</span></button>' +
                      '</div>' +
                      '<button type="button" class="btn-primary-full" ' + (oos ? 'disabled' : '') + ' data-action="card-buy-now" data-prod-id="' + esc(prod.id) + '">' +
                        '<span>' + (oos ? 'Unavailable' : 'Buy Now') + '</span>' + (oos ? '' : ICONS.arrowRight) +
                      '</button>' +
                    '</div>' +
                  '</div>' +
                '</article>';
              }).join('') +
            '</div>') +
      '</section>';

    var footerHtml =
      '<footer class="site-footer">' +
        '<div class="footer-grid">' +
          '<div class="footer-col">' +
            '<span class="footer-brand">' + esc(settings.shopName) + '</span>' +
            '<p style="line-height:1.6;">' + esc(settings.featuredSectionSubtitle) + '</p>' +
          '</div>' +
          '<div class="footer-col">' +
            '<h3>Collections</h3>' +
            '<ul class="footer-list">' +
              categories.slice(0, 6).map(function (cat) {
                return '<li><a href="#shop" class="footer-link" data-action="select-cat" data-cat-id="' + esc(cat.id) + '">' + esc(cat.name) + '</a></li>';
              }).join('') +
            '</ul>' +
          '</div>' +
          '<div class="footer-col">' +
            '<h3>Client Concierge</h3>' +
            '<p style="margin-bottom:0.5rem;">' + esc(settings.contactAddress) + '</p>' +
            '<p class="font-mono-tabular" style="margin-bottom:0.5rem;">' + esc(settings.contactPhone) + '</p>' +
            '<p style="margin-bottom:0.5rem;">' + esc(settings.contactEmail) + '</p>' +
            '<button type="button" class="footer-track-btn" data-action="open-track-order">' + ICONS.packageSearch + '<span>Track Order Receipt</span></button>' +
          '</div>' +
          '<div class="footer-col">' +
            '<h3>Editorial &amp; Social</h3>' +
            '<div style="display:flex;flex-direction:column;gap:0.4rem;">' +
              (settings.instagramUrl ? '<a href="' + esc(settings.instagramUrl) + '" target="_blank" rel="noopener noreferrer" class="footer-link">Instagram</a>' : '') +
              (settings.facebookUrl ? '<a href="' + esc(settings.facebookUrl) + '" target="_blank" rel="noopener noreferrer" class="footer-link">Facebook</a>' : '') +
              (settings.pinterestUrl ? '<a href="' + esc(settings.pinterestUrl) + '" target="_blank" rel="noopener noreferrer" class="footer-link">Pinterest</a>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="footer-bottom">' +
          '<div class="footer-bottom-inner">' +
            '<p>' + esc(settings.footerText) + '</p>' +
            '<button type="button" class="admin-lock-btn" data-action="open-admin" aria-label="Admin Login" title="Admin Login">' + ICONS.lock + '</button>' +
          '</div>' +
        '</div>' +
      '</footer>';

    document.getElementById('app').innerHTML =
      '<div class="storefront-shell">' + headerHtml + heroHtml + catalogHtml + footerHtml + '</div>';

    bindHeroTrackEvents(heroImages.length);
    setupHeroCarouselTimer();
    renderOverlays();
  }

  function renderCheckout() {
    var data = Store.getStorefront();
    var settings = data.settings;
    var products = data.products;
    var currency = settings.currencySymbol || '$';

    if (state.confirmedOrder) {
      var ord = state.confirmedOrder;
      document.getElementById('app').innerHTML =
        '<div class="checkout-page">' +
          '<div class="checkout-container" style="max-width:48rem;">' +
            '<div class="checkout-box">' +
              '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:1rem;padding-bottom:1.5rem;border-bottom:1px solid var(--stone-200);">' +
                '<div>' +
                  '<div style="display:flex;align-items:center;gap:0.5rem;color:var(--emerald-800);font-size:0.75rem;font-weight:600;margin-bottom:0.375rem;">' + ICONS.check + '<span>Order Verified &amp; Inventory Reserved</span></div>' +
                  '<h1 style="font-size:1.875rem;font-weight:600;">Thank you, ' + esc(ord.customerName) + '</h1>' +
                  '<p style="font-size:0.875rem;color:var(--stone-600);margin-top:0.25rem;">Your order has been registered and is being prepared for fulfillment.</p>' +
                '</div>' +
                '<div style="background:var(--stone-100);border:1px solid var(--stone-200);padding:0.875rem;text-align:right;">' +
                  '<span style="font-size:11px;color:var(--stone-500);display:block;">Order Reference</span>' +
                  '<strong class="font-mono-tabular" style="font-size:1rem;">' + esc(ord.orderNumber) + '</strong>' +
                '</div>' +
              '</div>' +
              '<div class="form-grid-2" style="font-size:0.875rem;">' +
                '<div>' +
                  '<h2 style="font-size:0.75rem;color:var(--stone-500);font-weight:600;margin-bottom:0.25rem;">Customer &amp; Contact</h2>' +
                  '<p style="font-weight:500;">' + esc(ord.customerName) + '</p>' +
                  '<p class="font-mono-tabular" style="color:var(--stone-600);">' + esc(ord.customerPhone) + '</p>' +
                  (ord.customerEmail ? '<p style="color:var(--stone-600);">' + esc(ord.customerEmail) + '</p>' : '') +
                '</div>' +
                '<div>' +
                  '<h2 style="font-size:0.75rem;color:var(--stone-500);font-weight:600;margin-bottom:0.25rem;">Delivery Destination</h2>' +
                  '<p style="font-weight:500;">' + esc(ord.deliveryAddress) + '</p>' +
                  '<p style="color:var(--stone-600);">' + esc(ord.city) + (ord.postalCode ? ', ' + esc(ord.postalCode) : '') + '</p>' +
                  '<p style="font-size:0.75rem;font-weight:600;color:var(--stone-700);margin-top:0.25rem;">Delivery Region: ' + esc(ord.deliveryZone) + ' (' + (ord.shippingFee === 0 ? 'Free' : esc(currency) + ord.shippingFee.toFixed(2)) + ')</p>' +
                '</div>' +
              '</div>' +
              '<div style="border-top:1px solid var(--stone-200);padding-top:1rem;">' +
                '<h2 style="font-size:0.875rem;font-weight:600;margin-bottom:0.75rem;">Verified Order Items</h2>' +
                ord.items.map(function (it) {
                  return '<div style="display:flex;align-items:center;justify-content:space-between;padding:0.75rem 0;border-bottom:1px solid var(--stone-200);">' +
                    '<div style="display:flex;align-items:center;gap:1rem;">' +
                      '<img src="' + esc(it.image) + '" alt="' + esc(it.productName) + '" style="width:4rem;height:4rem;object-fit:cover;border:1px solid var(--stone-200);" />' +
                      '<div><p style="font-size:0.875rem;font-weight:600;">' + esc(it.productName) + '</p><p style="font-size:0.75rem;color:var(--stone-500);">Size: ' + esc(it.size) + ' · Color: ' + esc(it.color) + ' · Qty: ' + it.quantity + '</p></div>' +
                    '</div>' +
                    '<span class="font-mono-tabular" style="font-size:0.875rem;font-weight:600;">' + esc(currency) + it.lineTotal.toFixed(2) + '</span>' +
                  '</div>';
                }).join('') +
              '</div>' +
              '<div class="font-mono-tabular" style="max-width:18rem;margin-left:auto;width:100%;font-size:0.875rem;display:flex;flex-direction:column;gap:0.4rem;">' +
                '<div style="display:flex;justify-content:space-between;color:var(--stone-600);"><span>Subtotal</span><span>' + esc(currency) + ord.subtotal.toFixed(2) + '</span></div>' +
                '<div style="display:flex;justify-content:space-between;color:var(--stone-600);"><span>Shipping Fee</span><span>' + (ord.shippingFee === 0 ? 'Complimentary' : esc(currency) + ord.shippingFee.toFixed(2)) + '</span></div>' +
                '<div style="display:flex;justify-content:space-between;font-weight:700;padding-top:0.5rem;border-top:1px solid var(--stone-200);"><span>Total</span><span>' + esc(currency) + ord.total.toFixed(2) + '</span></div>' +
              '</div>' +
              '<div style="border-top:1px solid var(--stone-200);padding-top:1.25rem;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:1rem;">' +
                '<span style="font-size:0.75rem;color:var(--stone-500);">' + esc(settings.deliveryInfo) + '</span>' +
                '<button type="button" class="btn-primary-full" style="width:auto;padding:0.75rem 1.5rem;" data-action="return-to-shop">Continue Shopping</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    var validation = Store.validateCheckout(state.checkoutItems, state.checkoutForm.deliveryZone);
    var isFeeEnabled = settings.enableDeliveryFee !== false;
    var f = state.checkoutForm;
    var fe = state.checkoutFieldErrors;

    document.getElementById('app').innerHTML =
      '<div class="checkout-page">' +
        '<div class="checkout-container">' +
          '<div class="checkout-topbar">' +
            '<button type="button" class="nav-btn" style="display:inline-flex;align-items:center;gap:0.5rem;font-size:0.75rem;font-weight:500;" data-action="return-to-shop">' + ICONS.arrowLeft + '<span>Back to ' + esc(settings.shopName) + '</span></button>' +
            '<div style="display:flex;align-items:center;gap:0.5rem;font-size:0.75rem;color:var(--stone-600);">' + ICONS.shield + '<span>Verified Secure Checkout</span></div>' +
          '</div>' +
          '<div class="checkout-grid">' +
            '<form id="checkout-form" class="checkout-box" novalidate>' +
              '<div>' +
                '<h1 style="font-size:1.75rem;font-weight:600;">Delivery &amp; Contact Details</h1>' +
                '<p style="font-size:0.75rem;color:var(--stone-500);margin-top:0.25rem;">Enter your delivery address below. Available stock and live catalog prices are validated in real time.</p>' +
              '</div>' +
              (state.checkoutError ? '<div class="alert-error" role="alert"><span>' + esc(state.checkoutError) + '</span></div>' : '') +
              (isFeeEnabled
                ? '<div>' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">' +
                      '<label class="form-label" style="margin:0;">Delivery Option <span style="color:var(--red-600);">*</span></label>' +
                      '<span style="font-size:11px;color:var(--stone-500);">Choose delivery destination</span>' +
                    '</div>' +
                    '<div class="delivery-zone-grid">' +
                      '<button type="button" class="delivery-zone-btn ' + (f.deliveryZone === 'in_dhaka' ? 'active' : '') + '" data-action="set-delivery-zone" data-zone="in_dhaka">' +
                        '<div style="display:flex;align-items:center;gap:0.625rem;">' +
                          '<div class="radio-circle">' + (f.deliveryZone === 'in_dhaka' ? '<div class="radio-dot"></div>' : '') + '</div>' +
                          '<div><strong style="font-size:0.75rem;display:block;">' + esc(settings.deliveryInDhakaLabel || 'In Dhaka') + '</strong><span style="font-size:11px;opacity:0.75;">Inside Dhaka City</span></div>' +
                        '</div>' +
                        '<span class="font-mono-tabular" style="font-size:0.75rem;font-weight:700;">' + esc(currency) + Number(settings.deliveryFeeInDhaka != null ? settings.deliveryFeeInDhaka : 100).toFixed(0) + '</span>' +
                      '</button>' +
                      '<button type="button" class="delivery-zone-btn ' + (f.deliveryZone === 'out_of_dhaka' ? 'active' : '') + '" data-action="set-delivery-zone" data-zone="out_of_dhaka">' +
                        '<div style="display:flex;align-items:center;gap:0.625rem;">' +
                          '<div class="radio-circle">' + (f.deliveryZone === 'out_of_dhaka' ? '<div class="radio-dot"></div>' : '') + '</div>' +
                          '<div><strong style="font-size:0.75rem;display:block;">' + esc(settings.deliveryOutOfDhakaLabel || 'Out of Dhaka') + '</strong><span style="font-size:11px;opacity:0.75;">Outside Dhaka / Nationwide</span></div>' +
                        '</div>' +
                        '<span class="font-mono-tabular" style="font-size:0.75rem;font-weight:700;">' + esc(currency) + Number(settings.deliveryFeeOutOfDhaka != null ? settings.deliveryFeeOutOfDhaka : 120).toFixed(0) + '</span>' +
                      '</button>' +
                    '</div>' +
                  '</div>'
                : '<div class="alert-free-delivery">' + ICONS.truck + '<span><strong>Free Delivery:</strong> All orders qualify for complimentary express delivery across all locations.</span></div>') +
              '<div class="form-grid-2">' +
                '<div class="col-span-2">' +
                  '<label class="form-label" for="co-name">Full Name <span style="color:var(--red-600);">*</span></label>' +
                  '<input id="co-name" class="form-input ' + (fe.name ? 'error' : '') + '" type="text" value="' + esc(f.name) + '" />' +
                  (fe.name ? '<p class="error-text">' + esc(fe.name) + '</p>' : '') +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="co-phone">Phone Number <span style="color:var(--red-600);">*</span></label>' +
                  '<input id="co-phone" class="form-input ' + (fe.phone ? 'error' : '') + '" type="tel" value="' + esc(f.phone) + '" />' +
                  (fe.phone ? '<p class="error-text">' + esc(fe.phone) + '</p>' : '') +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="co-email">Email Address <span style="color:var(--stone-400);font-weight:400;">(Optional)</span></label>' +
                  '<input id="co-email" class="form-input" type="email" value="' + esc(f.email) + '" />' +
                '</div>' +
                '<div class="col-span-2">' +
                  '<label class="form-label" for="co-address">Full Street Address <span style="color:var(--red-600);">*</span></label>' +
                  '<textarea id="co-address" class="form-input ' + (fe.address ? 'error' : '') + '" rows="2">' + esc(f.address) + '</textarea>' +
                  (fe.address ? '<p class="error-text">' + esc(fe.address) + '</p>' : '') +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="co-city">City / District <span style="color:var(--red-600);">*</span></label>' +
                  '<input id="co-city" class="form-input ' + (fe.city ? 'error' : '') + '" type="text" value="' + esc(f.city) + '" />' +
                  (fe.city ? '<p class="error-text">' + esc(fe.city) + '</p>' : '') +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="co-postal">Postal / ZIP Code <span style="color:var(--stone-400);font-weight:400;">(Optional)</span></label>' +
                  '<input id="co-postal" class="form-input" type="text" value="' + esc(f.postalCode) + '" />' +
                '</div>' +
                '<div class="col-span-2">' +
                  '<label class="form-label" for="co-notes">Delivery Notes <span style="color:var(--stone-400);font-weight:400;">(Optional)</span></label>' +
                  '<input id="co-notes" class="form-input" type="text" value="' + esc(f.notes) + '" />' +
                '</div>' +
              '</div>' +
              '<div style="border-top:1px solid var(--stone-200);padding-top:1rem;display:flex;justify-content:flex-end;">' +
                '<button type="submit" class="btn-primary-full" style="width:auto;padding:0.875rem 2rem;" ' + (validation.items.length === 0 ? 'disabled' : '') + '>Confirm &amp; Place Order (' + esc(currency) + validation.total.toFixed(2) + ')</button>' +
              '</div>' +
            '</form>' +
            '<div class="checkout-box">' +
              '<div style="border-bottom:1px solid var(--stone-200);padding-bottom:1rem;"><h2 style="font-size:1.125rem;font-weight:600;">Order Summary</h2></div>' +
              validation.items.map(function (vItem, idx) {
                var raw = products.find(function (p) { return p.id === vItem.productId; });
                return '<div style="padding:0.75rem 0;border-bottom:1px solid var(--stone-200);">' +
                  '<div style="display:flex;gap:1rem;align-items:flex-start;">' +
                    '<img src="' + esc(vItem.image) + '" alt="' + esc(vItem.productName) + '" style="width:4.5rem;height:4.5rem;object-fit:cover;border:1px solid var(--stone-200);" />' +
                    '<div style="flex:1;min-width:0;">' +
                      '<h3 style="font-size:0.875rem;font-weight:600;">' + esc(vItem.productName) + '</h3>' +
                      '<p class="font-mono-tabular" style="font-size:0.75rem;color:var(--stone-500);">SKU: ' + esc(vItem.sku) + ' · ' + esc(currency) + vItem.unitPrice.toFixed(2) + '</p>' +
                      (raw ? '<div style="display:flex;gap:0.5rem;margin-top:0.5rem;">' +
                        '<select data-action="co-variant" data-idx="' + idx + '" data-field="size" style="padding:0.25rem 0.5rem;font-size:0.75rem;border:1px solid var(--stone-300);background:var(--stone-50);">' +
                          raw.sizes.map(function (s) { return '<option value="' + esc(s) + '"' + (s === vItem.size ? ' selected' : '') + '>Size: ' + esc(s) + '</option>'; }).join('') +
                        '</select>' +
                        '<select data-action="co-variant" data-idx="' + idx + '" data-field="color" style="padding:0.25rem 0.5rem;font-size:0.75rem;border:1px solid var(--stone-300);background:var(--stone-50);">' +
                          raw.colors.map(function (c) { return '<option value="' + esc(c.name) + '"' + (c.name === vItem.color ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') +
                        '</select>' +
                      '</div>' : '') +
                    '</div>' +
                    '<strong class="font-mono-tabular" style="font-size:0.875rem;">' + esc(currency) + vItem.lineTotal.toFixed(2) + '</strong>' +
                  '</div>' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:0.75rem;font-size:0.75rem;">' +
                    '<span style="color:var(--stone-500);">Quantity (Available: ' + (raw ? raw.stock : vItem.quantity) + ')</span>' +
                    '<div style="display:flex;align-items:center;border:1px solid var(--stone-300);">' +
                      '<button type="button" data-action="co-qty" data-idx="' + idx + '" data-delta="-1" style="width:1.75rem;height:1.75rem;border:none;background:none;">-</button>' +
                      '<span class="font-mono-tabular" style="width:2rem;text-align:center;font-weight:600;">' + vItem.quantity + '</span>' +
                      '<button type="button" data-action="co-qty" data-idx="' + idx + '" data-delta="1" style="width:1.75rem;height:1.75rem;border:none;background:none;">+</button>' +
                    '</div>' +
                  '</div>' +
                '</div>';
              }).join('') +
              '<div class="font-mono-tabular" style="display:flex;flex-direction:column;gap:0.5rem;font-size:0.875rem;">' +
                '<div style="display:flex;justify-content:space-between;color:var(--stone-600);"><span>Subtotal</span><span>' + esc(currency) + validation.subtotal.toFixed(2) + '</span></div>' +
                '<div style="display:flex;justify-content:space-between;color:var(--stone-600);"><span>' + (isFeeEnabled ? 'Delivery (' + esc(validation.deliveryZone) + ')' : 'Delivery') + '</span><span>' + (validation.shippingFee === 0 ? 'Free' : esc(currency) + validation.shippingFee.toFixed(2)) + '</span></div>' +
                '<div style="display:flex;justify-content:space-between;font-size:1rem;font-weight:700;padding-top:0.75rem;border-top:1px solid var(--stone-200);"><span>Total Due</span><span>' + esc(currency) + validation.total.toFixed(2) + '</span></div>' +
              '</div>' +
              '<div style="padding:0.875rem;background:var(--stone-50);border:1px solid var(--stone-200);font-size:0.75rem;color:var(--stone-600);">' +
                '<strong style="display:block;color:var(--stone-800);margin-bottom:0.25rem;">Authentic Material &amp; Sizing Guarantee</strong>' +
                '<p>' + esc(settings.returnPolicy) + '</p>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    // Bind checkout input listeners directly to keep state in sync without losing focus
    var fields = ['name', 'phone', 'email', 'address', 'city', 'postalCode', 'notes'];
    var idMap = { name: 'co-name', phone: 'co-phone', email: 'co-email', address: 'co-address', city: 'co-city', postalCode: 'co-postal', notes: 'co-notes' };
    fields.forEach(function (key) {
      var el = document.getElementById(idMap[key]);
      if (el) {
        el.addEventListener('input', function (e) {
          state.checkoutForm[key] = e.target.value;
        });
      }
    });
  }

  function renderAdmin() {
    if (!state.adminToken || !state.adminUser) {
      document.getElementById('app').innerHTML =
        '<div class="admin-login-screen">' +
          '<div class="admin-login-card">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--slate-800);padding-bottom:1rem;">' +
              '<div style="display:flex;align-items:center;gap:0.625rem;">' +
                '<div style="width:2.25rem;height:2.25rem;background:var(--slate-800);border:1px solid var(--slate-700);display:flex;align-items:center;justify-content:center;color:var(--amber-400);">' + ICONS.lock + '</div>' +
                '<div><h1 style="font-family:var(--font-sans);font-size:1.125rem;font-weight:600;color:#fff;">Administrator Sign In</h1><p style="font-size:0.75rem;color:var(--slate-400);">FashionFlow Pro Management Portal</p></div>' +
              '</div>' +
              '<button type="button" data-action="exit-admin" style="background:none;border:none;color:var(--slate-400);font-size:0.75rem;">Back to Store</button>' +
            '</div>' +
            (state.adminLoginError ? '<div style="padding:0.875rem;background:rgba(69,10,10,0.7);border:1px solid var(--red-800);font-size:0.75rem;color:#fecaca;">' + esc(state.adminLoginError) + '</div>' : '') +
            '<form id="admin-login-form" style="display:flex;flex-direction:column;gap:1rem;">' +
              '<div>' +
                '<label for="adm-user" style="display:block;font-size:0.75rem;font-weight:500;color:var(--slate-300);margin-bottom:0.375rem;">Administrator ID / Username</label>' +
                '<input id="adm-user" type="text" required autocomplete="username" class="admin-input-dark" placeholder="Enter Administrator ID" />' +
              '</div>' +
              '<div>' +
                '<label for="adm-pass" style="display:block;font-size:0.75rem;font-weight:500;color:var(--slate-300);margin-bottom:0.375rem;">Password</label>' +
                '<input id="adm-pass" type="password" required autocomplete="current-password" class="admin-input-dark" placeholder="••••••••" />' +
              '</div>' +
              '<button type="submit" style="padding:0.75rem;background:#fff;color:var(--slate-950);border:none;font-size:0.75rem;font-weight:600;">Sign In to Management Console</button>' +
            '</form>' +
            '<div style="padding-top:0.5rem;border-top:1px solid var(--slate-800);text-align:center;font-size:11px;color:var(--slate-400);">' +
              '<span data-action="exit-admin" style="cursor:pointer;">I think you came to the wrong area. Please go to the home page. </span>' +
            '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    var dash = Store.adminGetDashboard();
    var currency = dash.settings.currencySymbol || '$';
    var stats = dash.statistics;
    if (!state.adminSettingsDraft) {
      state.adminSettingsDraft = JSON.parse(JSON.stringify(dash.settings));
    }
    var draft = state.adminSettingsDraft;

    var tabContent = '';
    if (state.adminTab === 'overview') {
      tabContent =
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">' +
          '<div><h1 style="font-family:var(--font-sans);font-size:1.25rem;font-weight:700;">Business Analytics &amp; Inventory Overview</h1><p style="font-size:0.75rem;color:var(--slate-500);">Real orders are distinct from sample demo orders.</p></div>' +
          (stats.demoOrdersCount > 0 ? '<button type="button" data-action="admin-clear-demo" style="padding:0.5rem 0.875rem;font-size:0.75rem;font-weight:500;background:var(--amber-100);border:1px solid var(--amber-300);color:var(--amber-900);">Clear Demo Orders (' + stats.demoOrdersCount + ')</button>' : '') +
        '</div>' +
        '<div class="stats-grid">' +
          '<div class="admin-card"><span style="font-size:0.75rem;color:var(--slate-500);">Real Customer Sales</span><strong class="font-mono-tabular" style="display:block;font-size:1.5rem;margin-top:0.25rem;">' + esc(currency) + stats.realSales.toFixed(2) + '</strong></div>' +
          '<div class="admin-card"><span style="font-size:0.75rem;color:var(--slate-500);">Total Orders</span><strong class="font-mono-tabular" style="display:block;font-size:1.5rem;margin-top:0.25rem;">' + stats.totalOrders + '</strong></div>' +
          '<div class="admin-card"><span style="font-size:0.75rem;color:var(--slate-500);">Pending Orders</span><strong class="font-mono-tabular" style="display:block;font-size:1.5rem;margin-top:0.25rem;color:var(--amber-700);">' + stats.pendingOrders + '</strong></div>' +
          '<div class="admin-card"><span style="font-size:0.75rem;color:var(--slate-500);">Catalog Products</span><strong class="font-mono-tabular" style="display:block;font-size:1.5rem;margin-top:0.25rem;">' + stats.totalProducts + '</strong></div>' +
        '</div>' +
        '<div class="admin-card" style="padding:0;overflow-x:auto;">' +
          '<div style="padding:1rem 1.25rem;border-bottom:1px solid var(--slate-200);font-size:0.875rem;font-weight:600;">Recent Orders</div>' +
          '<table class="admin-table"><thead><tr><th>Order #</th><th>Customer</th><th>Type</th><th>Status</th><th style="text-align:right;">Total</th></tr></thead><tbody>' +
            stats.recentOrders.map(function (o) {
              return '<tr style="cursor:pointer;" data-action="admin-goto-order" data-order-id="' + esc(o.id) + '">' +
                '<td class="font-mono-tabular" style="font-weight:600;">' + esc(o.orderNumber) + '</td>' +
                '<td>' + esc(o.customerName) + '</td>' +
                '<td>' + (o.isDemo ? '<span style="color:var(--amber-700);">Demo</span>' : '<span style="color:var(--emerald-700);">Real</span>') + '</td>' +
                '<td>' + esc(o.status) + '</td>' +
                '<td class="font-mono-tabular" style="text-align:right;font-weight:600;">' + esc(currency) + o.total.toFixed(2) + '</td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>' +
        '</div>';
    } else if (state.adminTab === 'products') {
      tabContent =
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">' +
          '<h1 style="font-family:var(--font-sans);font-size:1.25rem;font-weight:700;">Product Management</h1>' +
          '<button type="button" class="btn-primary-full" style="width:auto;padding:0.625rem 1rem;" data-action="admin-new-product">+ Add Product</button>' +
        '</div>' +
        '<div class="admin-card" style="padding:0;overflow-x:auto;">' +
          '<table class="admin-table"><thead><tr><th>Product</th><th>SKU</th><th style="text-align:right;">Price</th><th style="text-align:right;">Stock</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead><tbody>' +
            dash.products.map(function (p) {
              return '<tr>' +
                '<td><strong>' + esc(p.name) + '</strong></td>' +
                '<td class="font-mono-tabular">' + esc(p.sku) + '</td>' +
                '<td class="font-mono-tabular" style="text-align:right;">' + esc(currency) + p.price.toFixed(2) + '</td>' +
                '<td class="font-mono-tabular" style="text-align:right;">' + p.stock + '</td>' +
                '<td><button type="button" data-action="admin-toggle-publish" data-id="' + esc(p.id) + '" style="padding:0.25rem 0.5rem;font-size:11px;border:1px solid var(--slate-300);background:#fff;">' + (p.published ? 'Published' : 'Draft') + '</button></td>' +
                '<td style="text-align:right;white-space:nowrap;">' +
                  '<button type="button" data-action="admin-edit-product" data-id="' + esc(p.id) + '" style="padding:0.25rem 0.5rem;font-size:11px;margin-right:0.25rem;border:1px solid var(--slate-300);background:#fff;">Edit</button>' +
                  '<button type="button" data-action="admin-delete-product" data-id="' + esc(p.id) + '" style="padding:0.25rem 0.5rem;font-size:11px;border:1px solid var(--red-200);background:var(--red-50);color:var(--red-700);">Delete</button>' +
                '</td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>' +
        '</div>';
    } else if (state.adminTab === 'categories') {
      tabContent =
        '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          '<h1 style="font-family:var(--font-sans);font-size:1.25rem;font-weight:700;">Category Hierarchy</h1>' +
          '<button type="button" class="btn-primary-full" style="width:auto;padding:0.625rem 1rem;" data-action="admin-new-category">+ Add Category</button>' +
        '</div>' +
        '<div class="admin-card" style="padding:0;overflow-x:auto;">' +
          '<table class="admin-table"><thead><tr><th>Order</th><th>Category</th><th>Slug</th><th style="text-align:right;">Actions</th></tr></thead><tbody>' +
            dash.categories.map(function (c, i) {
              return '<tr>' +
                '<td>#' + (i + 1) + '</td>' +
                '<td><strong>' + esc(c.name) + '</strong></td>' +
                '<td class="font-mono-tabular">' + esc(c.slug) + '</td>' +
                '<td style="text-align:right;">' +
                  '<button type="button" data-action="admin-edit-category" data-id="' + esc(c.id) + '" style="padding:0.25rem 0.5rem;font-size:11px;margin-right:0.25rem;border:1px solid var(--slate-300);background:#fff;">Edit</button>' +
                  '<button type="button" data-action="admin-delete-category" data-id="' + esc(c.id) + '" style="padding:0.25rem 0.5rem;font-size:11px;border:1px solid var(--red-200);background:var(--red-50);color:var(--red-700);">Delete</button>' +
                '</td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>' +
        '</div>';
    } else if (state.adminTab === 'orders') {
      var selOrder = dash.orders.find(function (o) { return o.id === state.adminSelectedOrderId; }) || dash.orders[0] || null;
      tabContent =
        '<h1 style="font-family:var(--font-sans);font-size:1.25rem;font-weight:700;">Order Management &amp; Fulfillment</h1>' +
        '<div class="checkout-grid">' +
          '<div class="admin-card" style="padding:0;overflow-x:auto;">' +
            '<table class="admin-table"><thead><tr><th>Order #</th><th>Customer</th><th>Status</th><th style="text-align:right;">Total</th></tr></thead><tbody>' +
              dash.orders.map(function (o) {
                return '<tr style="cursor:pointer;' + (selOrder && selOrder.id === o.id ? 'background:var(--slate-100);' : '') + '" data-action="admin-select-order" data-id="' + esc(o.id) + '">' +
                  '<td class="font-mono-tabular" style="font-weight:600;">' + esc(o.orderNumber) + '</td>' +
                  '<td>' + esc(o.customerName) + '<br><span style="color:var(--slate-500);font-size:11px;">' + esc(o.customerPhone) + '</span></td>' +
                  '<td>' + esc(o.status) + '</td>' +
                  '<td class="font-mono-tabular" style="text-align:right;font-weight:600;">' + esc(currency) + o.total.toFixed(2) + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table>' +
          '</div>' +
          '<div class="admin-card">' +
            (selOrder
              ? '<div style="display:flex;flex-direction:column;gap:0.875rem;font-size:0.75rem;">' +
                  '<div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--slate-200);padding-bottom:0.5rem;">' +
                    '<strong class="font-mono-tabular" style="font-size:1rem;">' + esc(selOrder.orderNumber) + '</strong>' +
                    '<span style="padding:0.2rem 0.5rem;background:var(--slate-100);border:1px solid var(--slate-300);font-weight:600;">' + esc(selOrder.status) + '</span>' +
                  '</div>' +
                  '<div><strong>Update Status:</strong><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.375rem;margin-top:0.375rem;">' +
                    ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].map(function (st) {
                      return '<button type="button" data-action="admin-order-status" data-id="' + esc(selOrder.id) + '" data-status="' + st + '" style="padding:0.35rem;font-size:11px;border:1px solid var(--slate-300);' + (selOrder.status === st ? 'background:var(--slate-900);color:#fff;' : 'background:#fff;') + '">' + st + '</button>';
                    }).join('') +
                  '</div></div>' +
                  '<div><strong>Recipient:</strong><p>' + esc(selOrder.customerName) + ' · ' + esc(selOrder.customerPhone) + '</p><p>' + esc(selOrder.deliveryAddress) + ', ' + esc(selOrder.city) + '</p>' +
                    (selOrder.deliveryZone ? '<p style="margin-top:0.25rem;">Zone: <strong>' + esc(selOrder.deliveryZone) + '</strong> (' + esc(currency) + selOrder.shippingFee.toFixed(2) + ')</p>' : '') +
                  '</div>' +
                  '<div><strong>Items:</strong>' + selOrder.items.map(function (it) {
                    return '<div style="display:flex;justify-content:space-between;padding:0.25rem 0;"><span>' + esc(it.productName) + ' (' + esc(it.size) + ') × ' + it.quantity + '</span><span class="font-mono-tabular">' + esc(currency) + it.lineTotal.toFixed(2) + '</span></div>';
                  }).join('') + '</div>' +
                '</div>'
              : '<p style="font-size:0.75rem;color:var(--slate-400);">Select an order to inspect details.</p>') +
          '</div>' +
        '</div>';
    } else if (state.adminTab === 'settings') {
      var feeOn = draft.enableDeliveryFee !== false;
      tabContent =
        '<form id="admin-settings-form" style="display:flex;flex-direction:column;gap:1.25rem;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">' +
            '<h1 style="font-family:var(--font-sans);font-size:1.25rem;font-weight:700;">Website &amp; Storefront Settings</h1>' +
            '<button type="submit" class="btn-primary-full" style="width:auto;padding:0.625rem 1.5rem;">Save Settings</button>' +
          '</div>' +
          '<div class="admin-card" style="display:flex;flex-direction:column;gap:1rem;">' +
            '<h2 style="font-family:var(--font-sans);font-size:0.875rem;font-weight:700;border-bottom:1px solid var(--slate-200);padding-bottom:0.5rem;">Branding &amp; Hero</h2>' +
            '<div class="form-grid-2">' +
              '<div><label class="form-label">Shop Name</label><input id="set-shopName" class="admin-input" value="' + esc(draft.shopName) + '" /></div>' +
              '<div><label class="form-label">Currency Symbol</label><input id="set-currency" class="admin-input" value="' + esc(draft.currencySymbol) + '" /></div>' +
              '<div class="col-span-2"><label class="form-label">Hero Headline</label><input id="set-headline" class="admin-input" value="' + esc(draft.heroHeadline) + '" /></div>' +
              '<div class="col-span-2"><label class="form-label">Hero Subtitle</label><textarea id="set-subtitle" class="admin-input" rows="2">' + esc(draft.heroSubtitle) + '</textarea></div>' +
              '<div><label class="form-label">Slideshow Interval (Seconds)</label><input id="set-interval" type="number" min="1" max="30" class="admin-input" value="' + Number(draft.heroIntervalSeconds || 3) + '" /></div>' +
              '<div><label class="form-label">Auto-Repeat Slideshow</label><select id="set-autoplay" class="admin-input"><option value="true"' + (draft.heroAutoplay !== false ? ' selected' : '') + '>Enabled</option><option value="false"' + (draft.heroAutoplay === false ? ' selected' : '') + '>Disabled</option></select></div>' +
            '</div>' +
          '</div>' +
          '<div class="admin-card" style="display:flex;flex-direction:column;gap:1rem;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--slate-200);padding-bottom:0.75rem;">' +
              '<div><h2 style="font-family:var(--font-sans);font-size:0.875rem;font-weight:700;">Delivery Fee &amp; Regional Options</h2><p style="font-size:0.75rem;color:var(--slate-500);">Turn off for Free Delivery; turn on for In Dhaka / Out of Dhaka options.</p></div>' +
              '<button type="button" class="toggle-switch ' + (feeOn ? 'on' : 'off') + '" data-action="admin-toggle-delivery-fee"><span class="toggle-knob"></span></button>' +
            '</div>' +
            (feeOn
              ? '<div class="form-grid-2">' +
                  '<div style="padding:1rem;background:var(--slate-50);border:1px solid var(--slate-200);">' +
                    '<strong style="font-size:0.75rem;display:block;margin-bottom:0.5rem;">Option 1: In Dhaka</strong>' +
                    '<label class="form-label">Label</label><input id="set-dhaka-label" class="admin-input" style="margin-bottom:0.5rem;" value="' + esc(draft.deliveryInDhakaLabel || 'In Dhaka') + '" />' +
                    '<label class="form-label">Fee (' + esc(currency) + ')</label><input id="set-dhaka-fee" type="number" min="0" class="admin-input font-mono-tabular" value="' + Number(draft.deliveryFeeInDhaka != null ? draft.deliveryFeeInDhaka : 100) + '" />' +
                  '</div>' +
                  '<div style="padding:1rem;background:var(--slate-50);border:1px solid var(--slate-200);">' +
                    '<strong style="font-size:0.75rem;display:block;margin-bottom:0.5rem;">Option 2: Out of Dhaka</strong>' +
                    '<label class="form-label">Label</label><input id="set-out-label" class="admin-input" style="margin-bottom:0.5rem;" value="' + esc(draft.deliveryOutOfDhakaLabel || 'Out of Dhaka') + '" />' +
                    '<label class="form-label">Fee (' + esc(currency) + ')</label><input id="set-out-fee" type="number" min="0" class="admin-input font-mono-tabular" value="' + Number(draft.deliveryFeeOutOfDhaka != null ? draft.deliveryFeeOutOfDhaka : 120) + '" />' +
                  '</div>' +
                '</div>'
              : '<div class="alert-free-delivery">Free Delivery Mode is active (0 shipping fee at checkout).</div>') +
          '</div>' +
          '<div class="admin-card" style="display:flex;flex-direction:column;gap:1rem;">' +
            '<h2 style="font-family:var(--font-sans);font-size:0.875rem;font-weight:700;border-bottom:1px solid var(--slate-200);padding-bottom:0.5rem;">Contact &amp; Footer</h2>' +
            '<div class="form-grid-2">' +
              '<div><label class="form-label">Phone</label><input id="set-phone" class="admin-input" value="' + esc(draft.contactPhone) + '" /></div>' +
              '<div><label class="form-label">Email</label><input id="set-email" class="admin-input" value="' + esc(draft.contactEmail) + '" /></div>' +
              '<div class="col-span-2"><label class="form-label">Address</label><input id="set-address" class="admin-input" value="' + esc(draft.contactAddress) + '" /></div>' +
              '<div class="col-span-2"><label class="form-label">Footer Copyright</label><input id="set-footer" class="admin-input" value="' + esc(draft.footerText) + '" /></div>' +
            '</div>' +
          '</div>' +
        '</form>';
    } else if (state.adminTab === 'security') {
      tabContent =
        '<div class="admin-card" style="max-width:32rem;">' +
          '<h2 style="font-family:var(--font-sans);font-size:1rem;font-weight:700;margin-bottom:1rem;">Update Administrator Credentials</h2>' +
          '<form id="admin-security-form" style="display:flex;flex-direction:column;gap:0.875rem;">' +
            '<div><label class="form-label">Current Password</label><input id="sec-curr" type="password" required class="admin-input" /></div>' +
            '<div><label class="form-label">New Username (Optional)</label><input id="sec-user" type="text" class="admin-input" placeholder="' + esc(state.adminUser.username) + '" /></div>' +
            '<div><label class="form-label">New Password (Min 6 chars)</label><input id="sec-new" type="password" required class="admin-input" /></div>' +
            '<button type="submit" class="btn-primary-full" style="width:auto;padding:0.625rem 1.25rem;">Save Credentials</button>' +
          '</form>' +
        '</div>';
    }

    document.getElementById('app').innerHTML =
      '<div class="admin-layout">' +
        '<aside class="admin-sidebar ' + (state.adminMobileOpen ? 'open' : 'admin-sidebar-mobile-hide') + '">' +
          '<div>' +
            '<div style="padding:1.25rem;border-bottom:1px solid var(--slate-800);display:flex;justify-content:space-between;align-items:center;">' +
              '<div><strong style="font-size:0.875rem;color:#fff;display:block;">' + esc(dash.settings.shopName) + '</strong><span style="font-size:11px;color:var(--slate-400);">Admin Console</span></div>' +
            '</div>' +
            '<nav style="padding:0.75rem;display:flex;flex-direction:column;gap:0.25rem;">' +
              [
                { id: 'overview', label: 'Dashboard Overview' },
                { id: 'products', label: 'Product Catalog' },
                { id: 'categories', label: 'Category Hierarchy' },
                { id: 'orders', label: 'Orders & Fulfillment' },
                { id: 'settings', label: 'Website Settings' },
                { id: 'security', label: 'Security & Access' }
              ].map(function (t) {
                return '<button type="button" class="admin-nav-btn ' + (state.adminTab === t.id ? 'active' : '') + '" data-action="admin-tab" data-tab="' + t.id + '">' + t.label + '</button>';
              }).join('') +
            '</nav>' +
          '</div>' +
          '<div style="padding:1rem;border-top:1px solid var(--slate-800);display:flex;flex-direction:column;gap:0.5rem;">' +
            '<div style="font-size:0.75rem;color:var(--slate-400);padding:0 0.5rem;">User: <strong style="color:#fff;">' + esc(state.adminUser.username) + '</strong></div>' +
            '<button type="button" class="admin-nav-btn" data-action="exit-admin">View Storefront</button>' +
            '<button type="button" class="admin-nav-btn" style="color:var(--red-400);" data-action="admin-logout">Sign Out</button>' +
          '</div>' +
        '</aside>' +
        '<div class="admin-main">' +
          '<header class="admin-header">' +
            '<div style="font-size:0.875rem;font-weight:500;color:var(--slate-600);">Admin Console / <strong style="color:var(--slate-900);text-transform:capitalize;">' + esc(state.adminTab) + '</strong></div>' +
            '<button type="button" class="btn-primary-full" style="width:auto;padding:0.5rem 1rem;" data-action="exit-admin">View Storefront</button>' +
          '</header>' +
          (state.adminToast ? '<div class="toast-banner ' + state.adminToast.type + '"><span>' + esc(state.adminToast.message) + '</span></div>' : '') +
          '<main class="admin-content">' + tabContent + '</main>' +
        '</div>' +
      '</div>';

    renderAdminModals();
  }

  function renderAdminModals() {
    var modalRoot = document.getElementById('modal-root');
    if (state.adminEditingProduct) {
      var p = state.adminEditingProduct;
      var cats = Store.adminGetDashboard().categories;
      modalRoot.innerHTML =
        '<div class="backdrop-overlay">' +
          '<div class="modal-card modal-sm" style="max-width:36rem;">' +
            '<h3 style="font-size:1rem;font-weight:700;margin-bottom:1rem;">' + (p.id ? 'Edit Product' : 'Add Product') + '</h3>' +
            '<form id="admin-product-form" style="display:flex;flex-direction:column;gap:0.75rem;">' +
              '<div><label class="form-label">Product Name</label><input id="ep-name" class="admin-input" required value="' + esc(p.name) + '" /></div>' +
              '<div class="form-grid-2">' +
                '<div><label class="form-label">SKU</label><input id="ep-sku" class="admin-input" value="' + esc(p.sku) + '" /></div>' +
                '<div><label class="form-label">Stock</label><input id="ep-stock" type="number" class="admin-input" value="' + Number(p.stock) + '" /></div>' +
                '<div><label class="form-label">Price</label><input id="ep-price" type="number" step="0.01" class="admin-input" value="' + Number(p.price) + '" /></div>' +
                '<div><label class="form-label">Original Price</label><input id="ep-orig" type="number" step="0.01" class="admin-input" value="' + (p.originalPrice || '') + '" /></div>' +
              '</div>' +
              '<div><label class="form-label">Sizes (comma separated)</label><input id="ep-sizes" class="admin-input" value="' + esc((p.sizes || []).join(', ')) + '" /></div>' +
              '<div><label class="form-label">Image URL</label><input id="ep-img" class="admin-input" value="' + esc((p.images && p.images[0]) || '') + '" /></div>' +
              '<div><label class="form-label">Description</label><textarea id="ep-desc" rows="2" class="admin-input">' + esc(p.description) + '</textarea></div>' +
              '<div><label class="form-label">Primary Category</label><select id="ep-cat" class="admin-input">' +
                cats.map(function (c) {
                  return '<option value="' + esc(c.id) + '"' + (p.categoryIds && p.categoryIds.indexOf(c.id) !== -1 ? ' selected' : '') + '>' + esc(c.name) + '</option>';
                }).join('') +
              '</select></div>' +
              '<div style="display:flex;justify-content:flex-end;gap:0.5rem;padding-top:0.5rem;">' +
                '<button type="button" data-action="admin-close-modal" style="padding:0.5rem 1rem;border:1px solid var(--slate-300);background:#fff;font-size:0.75rem;">Cancel</button>' +
                '<button type="submit" class="btn-primary-full" style="width:auto;padding:0.5rem 1.25rem;">Save Product</button>' +
              '</div>' +
            '</form>' +
          '</div>' +
        '</div>';
    } else if (state.adminEditingCategory) {
      var c = state.adminEditingCategory;
      modalRoot.innerHTML =
        '<div class="backdrop-overlay">' +
          '<div class="modal-card modal-sm">' +
            '<h3 style="font-size:1rem;font-weight:700;margin-bottom:1rem;">' + (c.id ? 'Edit Category' : 'Add Category') + '</h3>' +
            '<form id="admin-category-form" style="display:flex;flex-direction:column;gap:0.75rem;">' +
              '<div><label class="form-label">Category Name</label><input id="ec-name" class="admin-input" required value="' + esc(c.name) + '" /></div>' +
              '<div><label class="form-label">Description</label><textarea id="ec-desc" rows="2" class="admin-input">' + esc(c.description) + '</textarea></div>' +
              '<div style="display:flex;justify-content:flex-end;gap:0.5rem;padding-top:0.5rem;">' +
                '<button type="button" data-action="admin-close-modal" style="padding:0.5rem 1rem;border:1px solid var(--slate-300);background:#fff;font-size:0.75rem;">Cancel</button>' +
                '<button type="submit" class="btn-primary-full" style="width:auto;padding:0.5rem 1.25rem;">Save Category</button>' +
              '</div>' +
            '</form>' +
          '</div>' +
        '</div>';
    } else {
      modalRoot.innerHTML = '';
    }
  }

  function renderOverlays() {
    var data = Store.getStorefront();
    var settings = data.settings;
    var products = data.products;
    var currency = settings.currencySymbol || '$';

    // Shopping Bag Drawer
    var drawerRoot = document.getElementById('cart-drawer-root');
    if (state.cartDrawerOpen) {
      var totalCount = state.cart.reduce(function (s, it) { return s + it.quantity; }, 0);
      var subtotal = state.cart.reduce(function (s, it) {
        var prod = products.find(function (p) { return p.id === it.productId; });
        return s + (prod ? prod.price * it.quantity : 0);
      }, 0);

      drawerRoot.innerHTML =
        '<div class="drawer-overlay" role="dialog" aria-modal="true" aria-label="Shopping bag">' +
          '<div class="drawer-panel">' +
            '<div>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--stone-200);padding-bottom:1rem;margin-bottom:1rem;">' +
                '<div style="display:flex;align-items:center;gap:0.5rem;">' + ICONS.bag + '<h2 style="font-size:1.125rem;font-weight:600;">Shopping Bag (' + totalCount + ')</h2></div>' +
                '<button type="button" data-action="close-cart" style="background:none;border:none;color:var(--stone-500);">' + ICONS.x + '</button>' +
              '</div>' +
              (state.cart.length === 0
                ? '<div style="padding:4rem 0;text-align:center;">' +
                    '<p style="font-size:0.875rem;color:var(--stone-500);margin-bottom:1rem;">Your bag is currently empty.</p>' +
                    '<button type="button" class="btn-primary-full" style="width:auto;padding:0.625rem 1.25rem;" data-action="close-cart">Browse Collection</button>' +
                  '</div>'
                : '<div>' +
                    state.cart.map(function (it, idx) {
                      var prod = products.find(function (p) { return p.id === it.productId; });
                      if (!prod) return '';
                      return '<div style="padding:1rem 0;border-bottom:1px solid var(--stone-200);display:flex;gap:1rem;">' +
                        '<img src="' + esc(prod.images[0] || '') + '" alt="' + esc(prod.name) + '" style="width:4rem;height:5rem;object-fit:cover;border:1px solid var(--stone-200);flex-shrink:0;" />' +
                        '<div style="flex:1;min-width:0;">' +
                          '<div style="display:flex;justify-content:space-between;gap:0.5rem;">' +
                            '<strong style="font-size:0.75rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(prod.name) + '</strong>' +
                            '<button type="button" data-action="cart-remove" data-idx="' + idx + '" style="background:none;border:none;color:var(--stone-400);">' + ICONS.trash + '</button>' +
                          '</div>' +
                          '<p style="font-size:11px;color:var(--stone-500);margin-top:0.2rem;">Size: ' + esc(it.size) + ' · Color: ' + esc(it.color) + '</p>' +
                          '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:0.75rem;">' +
                            '<div style="display:flex;align-items:center;border:1px solid var(--stone-300);font-size:0.75rem;">' +
                              '<button type="button" data-action="cart-qty" data-idx="' + idx + '" data-delta="-1" style="width:1.5rem;height:1.5rem;border:none;background:none;">-</button>' +
                              '<span class="font-mono-tabular" style="width:1.75rem;text-align:center;">' + it.quantity + '</span>' +
                              '<button type="button" data-action="cart-qty" data-idx="' + idx + '" data-delta="1" style="width:1.5rem;height:1.5rem;border:none;background:none;">+</button>' +
                            '</div>' +
                            '<strong class="font-mono-tabular" style="font-size:0.75rem;">' + esc(currency) + (prod.price * it.quantity).toFixed(2) + '</strong>' +
                          '</div>' +
                        '</div>' +
                      '</div>';
                    }).join('') +
                  '</div>') +
            '</div>' +
            (state.cart.length > 0
              ? '<div style="border-top:1px solid var(--stone-200);padding-top:1rem;display:flex;flex-direction:column;gap:0.75rem;">' +
                  '<div style="display:flex;justify-content:space-between;font-size:0.875rem;"><span>Subtotal</span><strong class="font-mono-tabular">' + esc(currency) + subtotal.toFixed(2) + '</strong></div>' +
                  '<button type="button" class="btn-primary-full" style="padding:0.875rem;" data-action="cart-checkout">Proceed to Checkout</button>' +
                '</div>'
              : '') +
          '</div>' +
        '</div>';
    } else {
      drawerRoot.innerHTML = '';
    }

    // Modals (Product Details or Order Lookup)
    var modalRoot = document.getElementById('modal-root');
    if (state.detailModal) {
      var dm = state.detailModal;
      var prod = products.find(function (p) { return p.id === dm.productId; });
      if (prod) {
        var imgs = (prod.images && prod.images.length > 0) ? prod.images : ['./assets/images/hero_fashion_atelier_1791716726410.jpg'];
        var oos = prod.stock <= 0;
        var discount = (prod.originalPrice && prod.originalPrice > prod.price)
          ? Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)
          : null;
        modalRoot.innerHTML =
          '<div class="backdrop-overlay" role="dialog" aria-modal="true">' +
            '<div class="modal-card modal-lg">' +
              '<button type="button" class="modal-close-btn" data-action="close-modal" aria-label="Close product details">' + ICONS.x + '</button>' +
              '<div class="pdp-grid">' +
                '<div class="pdp-gallery">' +
                  '<div class="pdp-main-img"><img src="' + esc(imgs[dm.imageIdx % imgs.length]) + '" alt="' + esc(prod.name) + '" /></div>' +
                  (imgs.length > 1
                    ? '<div class="pdp-thumbs">' + imgs.map(function (im, i) {
                        return '<button type="button" class="pdp-thumb ' + ((dm.imageIdx % imgs.length) === i ? 'active' : '') + '" data-action="pdp-img" data-idx="' + i + '"><img src="' + esc(im) + '" alt="" /></button>';
                      }).join('') + '</div>'
                    : '') +
                '</div>' +
                '<div class="pdp-info">' +
                  '<div style="display:flex;flex-direction:column;gap:1rem;">' +
                    '<h2 style="font-size:1.75rem;font-weight:600;">' + esc(prod.name) + '</h2>' +
                    '<div class="price-row font-mono-tabular">' +
                      '<span style="font-size:1.25rem;font-weight:600;">' + esc(currency) + prod.price.toFixed(2) + '</span>' +
                      (discount ? '<span class="price-original">' + esc(currency) + prod.originalPrice.toFixed(2) + '</span><span class="price-discount">Save ' + discount + '%</span>' : '') +
                    '</div>' +
                    '<p style="font-size:0.875rem;color:var(--stone-600);line-height:1.6;">' + esc(prod.description) + '</p>' +
                    '<div>' +
                      '<label class="form-label">Select Size: <span style="font-weight:400;color:var(--stone-600);">' + esc(dm.size) + '</span></label>' +
                      '<div style="display:flex;flex-wrap:wrap;gap:0.5rem;">' +
                        prod.sizes.map(function (s) {
                          return '<button type="button" class="cat-tab ' + (dm.size === s ? 'active' : '') + '" data-action="pdp-size" data-size="' + esc(s) + '">' + esc(s) + '</button>';
                        }).join('') +
                      '</div>' +
                    '</div>' +
                    '<div>' +
                      '<label class="form-label">Select Color: <span style="font-weight:400;color:var(--stone-600);">' + esc(dm.color) + '</span></label>' +
                      '<div style="display:flex;flex-wrap:wrap;gap:0.5rem;">' +
                        prod.colors.map(function (c) {
                          return '<button type="button" class="cat-tab ' + (dm.color === c.name ? 'active' : '') + '" style="display:inline-flex;align-items:center;gap:0.5rem;" data-action="pdp-color" data-color="' + esc(c.name) + '"><span style="width:0.875rem;height:0.875rem;border-radius:9999px;background:' + esc(c.hex) + ';border:1px solid var(--stone-300);"></span><span>' + esc(c.name) + '</span></button>';
                        }).join('') +
                      '</div>' +
                    '</div>' +
                    (!oos
                      ? '<div style="display:flex;align-items:center;gap:1rem;">' +
                          '<span style="font-size:0.75rem;font-weight:600;">Quantity</span>' +
                          '<div style="display:flex;align-items:center;border:1px solid var(--stone-300);">' +
                            '<button type="button" data-action="pdp-qty" data-delta="-1" style="width:2.25rem;height:2.25rem;border:none;background:none;">-</button>' +
                            '<span class="font-mono-tabular" style="width:2.5rem;text-align:center;font-size:0.75rem;font-weight:600;">' + dm.qty + '</span>' +
                            '<button type="button" data-action="pdp-qty" data-delta="1" style="width:2.25rem;height:2.25rem;border:none;background:none;">+</button>' +
                          '</div>' +
                        '</div>'
                      : '') +
                  '</div>' +
                  '<div class="card-actions-grid" style="border-top:1px solid var(--stone-200);padding-top:1rem;">' +
                    '<button type="button" class="btn-outline-sm" style="padding:0.75rem;" ' + (oos ? 'disabled' : '') + ' data-action="pdp-add">' + ICONS.bag + '<span>Add to Cart</span></button>' +
                    '<button type="button" class="btn-primary-full" style="padding:0.75rem;" ' + (oos ? 'disabled' : '') + ' data-action="pdp-buy"><span>Buy Now</span>' + ICONS.arrowRight + '</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>';
        return;
      }
    }

    if (state.orderLookupOpen) {
      modalRoot.innerHTML =
        '<div class="backdrop-overlay" role="dialog" aria-modal="true">' +
          '<div class="modal-card modal-sm" style="display:flex;flex-direction:column;gap:1rem;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--stone-200);padding-bottom:0.75rem;">' +
              '<h2 style="font-size:1rem;font-weight:600;">Look Up Order Status</h2>' +
              '<button type="button" data-action="close-modal" style="background:none;border:none;color:var(--stone-400);">' + ICONS.x + '</button>' +
            '</div>' +
            '<form id="lookup-order-form" style="display:flex;gap:0.5rem;">' +
              '<input id="lookup-input" type="text" required class="form-input font-mono-tabular" style="font-size:0.75rem;" placeholder="Order # (e.g. FFP-2026-1001)" value="' + esc(state.lookupInput) + '" />' +
              '<button type="submit" class="btn-primary-full" style="width:auto;padding:0.5rem 1rem;">Check</button>' +
            '</form>' +
            (state.lookupError ? '<p class="alert-error">' + esc(state.lookupError) + '</p>' : '') +
            (state.lookupResult
              ? '<div style="padding:1rem;background:var(--stone-50);border:1px solid var(--stone-200);font-size:0.75rem;display:flex;flex-direction:column;gap:0.5rem;">' +
                  '<div style="display:flex;justify-content:space-between;" class="font-mono-tabular"><strong>' + esc(state.lookupResult.orderNumber) + '</strong><strong style="color:var(--emerald-800);">' + esc(state.lookupResult.status) + '</strong></div>' +
                  '<p style="color:var(--stone-600);">Recipient: ' + esc(state.lookupResult.customerName) + ' (' + esc(state.lookupResult.city) + ')</p>' +
                  '<div style="border-top:1px solid var(--stone-200);padding-top:0.5rem;">' +
                    state.lookupResult.items.map(function (it) {
                      return '<div style="display:flex;justify-content:space-between;"><span>' + esc(it.productName) + ' (' + esc(it.size) + ') × ' + it.quantity + '</span><span class="font-mono-tabular">' + esc(currency) + it.lineTotal.toFixed(2) + '</span></div>';
                    }).join('') +
                  '</div>' +
                  '<div style="display:flex;justify-content:space-between;font-weight:700;border-top:1px solid var(--stone-200);padding-top:0.5rem;" class="font-mono-tabular"><span>Total</span><span>' + esc(currency) + state.lookupResult.total.toFixed(2) + '</span></div>' +
                '</div>'
              : '') +
          '</div>' +
        '</div>';
      return;
    }

    modalRoot.innerHTML = '';
  }

  function render() {
    if (state.viewMode === 'admin') {
      renderAdmin();
    } else if (state.viewMode === 'checkout') {
      renderCheckout();
    } else {
      renderStorefront();
    }
  }

  // ========================================================================
  // GLOBAL EVENT DELEGATION
  // ========================================================================
  document.addEventListener('click', function (e) {
    var target = e.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');

    if (action === 'go-home') {
      e.preventDefault();
      state.selectedCategoryId = 'all';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'select-cat') {
      state.selectedCategoryId = target.getAttribute('data-cat-id') || 'all';
      render();
    } else if (action === 'reset-filters') {
      state.selectedCategoryId = 'all';
      state.searchQuery = '';
      render();
    } else if (action === 'hero-prev' || action === 'hero-next' || action === 'hero-jump') {
      var settings = Store.getStorefront().settings;
      var imgs = (settings.heroImages && settings.heroImages.length > 0) ? settings.heroImages : [settings.heroImage];
      if (imgs.length <= 1) return;
      state.heroTransitioning = true;
      if (action === 'hero-prev') state.heroIdx -= 1;
      else if (action === 'hero-next') state.heroIdx += 1;
      else state.heroIdx = Number(target.getAttribute('data-slide')) + 1;
      updateHeroTrackDOM(imgs.length);
      setupHeroCarouselTimer();
    } else if (action === 'card-size') {
      var pid = target.getAttribute('data-prod-id');
      var sz = target.getAttribute('data-size');
      var prod = Store.getStorefront().products.find(function (p) { return p.id === pid; });
      if (prod) {
        getCardSelection(prod).size = sz;
        render();
      }
    } else if (action === 'card-color') {
      var cPid = target.getAttribute('data-prod-id');
      var clr = target.getAttribute('data-color');
      var cProd = Store.getStorefront().products.find(function (p) { return p.id === cPid; });
      if (cProd) {
        getCardSelection(cProd).color = clr;
        render();
      }
    } else if (action === 'card-img-prev' || action === 'card-img-next' || action === 'card-img-set') {
      e.stopPropagation();
      var iPid = target.getAttribute('data-prod-id');
      var iProd = Store.getStorefront().products.find(function (p) { return p.id === iPid; });
      if (iProd) {
        var sel = getCardSelection(iProd);
        var len = (iProd.images && iProd.images.length) || 1;
        if (action === 'card-img-prev') sel.imageIdx = (sel.imageIdx - 1 + len) % len;
        else if (action === 'card-img-next') sel.imageIdx = (sel.imageIdx + 1) % len;
        else sel.imageIdx = Number(target.getAttribute('data-idx')) || 0;
        render();
      }
    } else if (action === 'view-details') {
      var dPid = target.getAttribute('data-prod-id');
      var dProd = Store.getStorefront().products.find(function (p) { return p.id === dPid; });
      if (dProd) {
        var dSel = getCardSelection(dProd);
        state.detailModal = {
          productId: dProd.id,
          size: dSel.size,
          color: dSel.color,
          qty: 1,
          imageIdx: dSel.imageIdx
        };
        renderOverlays();
      }
    } else if (action === 'card-add-cart') {
      var aPid = target.getAttribute('data-prod-id');
      var aProd = Store.getStorefront().products.find(function (p) { return p.id === aPid; });
      if (aProd) {
        var aSel = getCardSelection(aProd);
        addToCart(aProd.id, aSel.size, aSel.color, 1);
        render();
      }
    } else if (action === 'card-buy-now') {
      var bPid = target.getAttribute('data-prod-id');
      var bProd = Store.getStorefront().products.find(function (p) { return p.id === bPid; });
      if (bProd) {
        var bSel = getCardSelection(bProd);
        startBuyNow(bProd.id, bSel.size, bSel.color, 1);
      }
    } else if (action === 'open-cart') {
      state.cartDrawerOpen = true;
      renderOverlays();
    } else if (action === 'close-cart') {
      state.cartDrawerOpen = false;
      renderOverlays();
    } else if (action === 'cart-qty') {
      var cIdx = Number(target.getAttribute('data-idx'));
      var delta = Number(target.getAttribute('data-delta'));
      var item = state.cart[cIdx];
      if (item) {
        var pr = Store.getStorefront().products.find(function (p) { return p.id === item.productId; });
        var maxS = pr ? pr.stock : 99;
        item.quantity = Math.max(1, Math.min(maxS, item.quantity + delta));
        Store.saveCart(state.cart);
        render();
      }
    } else if (action === 'cart-remove') {
      var rIdx = Number(target.getAttribute('data-idx'));
      state.cart.splice(rIdx, 1);
      Store.saveCart(state.cart);
      render();
    } else if (action === 'cart-checkout') {
      if (state.cart.length === 0) return;
      state.checkoutItems = state.cart.slice();
      state.checkoutSource = 'cart';
      state.cartDrawerOpen = false;
      state.confirmedOrder = null;
      state.checkoutError = null;
      state.checkoutFieldErrors = {};
      state.idempotencyKey = 'idem-' + Date.now();
      state.viewMode = 'checkout';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'open-track-order') {
      state.orderLookupOpen = true;
      state.lookupResult = null;
      state.lookupError = null;
      renderOverlays();
    } else if (action === 'close-modal') {
      state.detailModal = null;
      state.orderLookupOpen = false;
      renderOverlays();
    } else if (action === 'pdp-img') {
      if (state.detailModal) {
        state.detailModal.imageIdx = Number(target.getAttribute('data-idx')) || 0;
        renderOverlays();
      }
    } else if (action === 'pdp-size') {
      if (state.detailModal) {
        state.detailModal.size = target.getAttribute('data-size');
        renderOverlays();
      }
    } else if (action === 'pdp-color') {
      if (state.detailModal) {
        state.detailModal.color = target.getAttribute('data-color');
        renderOverlays();
      }
    } else if (action === 'pdp-qty') {
      if (state.detailModal) {
        var dmProd = Store.getStorefront().products.find(function (p) { return p.id === state.detailModal.productId; });
        var mStock = dmProd ? dmProd.stock : 99;
        state.detailModal.qty = Math.max(1, Math.min(mStock, state.detailModal.qty + Number(target.getAttribute('data-delta'))));
        renderOverlays();
      }
    } else if (action === 'pdp-add') {
      if (state.detailModal) {
        addToCart(state.detailModal.productId, state.detailModal.size, state.detailModal.color, state.detailModal.qty);
        state.detailModal = null;
        render();
      }
    } else if (action === 'pdp-buy') {
      if (state.detailModal) {
        startBuyNow(state.detailModal.productId, state.detailModal.size, state.detailModal.color, state.detailModal.qty);
      }
    } else if (action === 'return-to-shop') {
      state.viewMode = 'store';
      state.confirmedOrder = null;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'set-delivery-zone') {
      state.checkoutForm.deliveryZone = target.getAttribute('data-zone') === 'out_of_dhaka' ? 'out_of_dhaka' : 'in_dhaka';
      renderCheckout();
    } else if (action === 'co-qty') {
      var coIdx = Number(target.getAttribute('data-idx'));
      var coDelta = Number(target.getAttribute('data-delta'));
      if (state.checkoutItems[coIdx]) {
        var coProd = Store.getStorefront().products.find(function (p) { return p.id === state.checkoutItems[coIdx].productId; });
        var coMax = coProd ? coProd.stock : 99;
        state.checkoutItems[coIdx].quantity = Math.max(1, Math.min(coMax, state.checkoutItems[coIdx].quantity + coDelta));
        renderCheckout();
      }
    } else if (action === 'open-admin') {
      state.adminToken = null;
      state.adminUser = null;
      state.adminLoginError = null;
      state.adminSettingsDraft = null;
      state.viewMode = 'admin';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'exit-admin' || action === 'admin-logout') {
      state.adminToken = null;
      state.adminUser = null;
      if (action === 'exit-admin') state.viewMode = 'store';
      render();
    } else if (action === 'admin-tab') {
      state.adminTab = target.getAttribute('data-tab');
      state.adminSettingsDraft = null;
      render();
    } else if (action === 'admin-clear-demo') {
      Store.adminClearDemoOrders();
      showAdminToast('success', 'Demo orders cleared.');
    } else if (action === 'admin-goto-order' || action === 'admin-select-order') {
      state.adminSelectedOrderId = target.getAttribute('data-order-id') || target.getAttribute('data-id');
      state.adminTab = 'orders';
      render();
    } else if (action === 'admin-order-status') {
      var oId = target.getAttribute('data-id');
      var nSt = target.getAttribute('data-status');
      Store.adminUpdateOrderStatus(oId, nSt);
      showAdminToast('success', 'Order status updated to ' + nSt);
    } else if (action === 'admin-toggle-publish') {
      var pId = target.getAttribute('data-id');
      var prodObj = Store.adminGetDashboard().products.find(function (p) { return p.id === pId; });
      if (prodObj) {
        Store.adminSaveProduct({ id: prodObj.id, published: !prodObj.published });
        render();
      }
    } else if (action === 'admin-new-product') {
      var firstCat = Store.adminGetDashboard().categories[0];
      state.adminEditingProduct = {
        name: '',
        sku: 'FFP-' + Math.floor(1000 + Math.random() * 9000),
        price: 180,
        originalPrice: null,
        stock: 15,
        sizes: ['S', 'M', 'L', 'XL'],
        images: ['./assets/images/product_mens_coat_1791716739580.jpg'],
        categoryIds: firstCat ? [firstCat.id] : [],
        description: ''
      };
      renderAdminModals();
    } else if (action === 'admin-edit-product') {
      var ep = Store.adminGetDashboard().products.find(function (p) { return p.id === target.getAttribute('data-id'); });
      if (ep) {
        state.adminEditingProduct = JSON.parse(JSON.stringify(ep));
        renderAdminModals();
      }
    } else if (action === 'admin-delete-product') {
      Store.adminDeleteProduct(target.getAttribute('data-id'));
      showAdminToast('success', 'Product deleted.');
    } else if (action === 'admin-new-category') {
      state.adminEditingCategory = { name: '', description: '' };
      renderAdminModals();
    } else if (action === 'admin-edit-category') {
      var ec = Store.adminGetDashboard().categories.find(function (c) { return c.id === target.getAttribute('data-id'); });
      if (ec) {
        state.adminEditingCategory = JSON.parse(JSON.stringify(ec));
        renderAdminModals();
      }
    } else if (action === 'admin-delete-category') {
      Store.adminDeleteCategory(target.getAttribute('data-id'), 'none');
      showAdminToast('success', 'Category deleted.');
    } else if (action === 'admin-close-modal') {
      state.adminEditingProduct = null;
      state.adminEditingCategory = null;
      renderAdminModals();
    } else if (action === 'admin-toggle-delivery-fee') {
      if (state.adminSettingsDraft) {
        state.adminSettingsDraft.enableDeliveryFee = state.adminSettingsDraft.enableDeliveryFee === false;
        renderAdmin();
      }
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'catalog-sort') {
      state.sortBy = e.target.value;
      render();
    } else if (e.target && e.target.getAttribute('data-action') === 'co-variant') {
      var idx = Number(e.target.getAttribute('data-idx'));
      var field = e.target.getAttribute('data-field');
      if (state.checkoutItems[idx]) {
        state.checkoutItems[idx][field] = e.target.value;
        renderCheckout();
      }
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'catalog-search') {
      state.searchQuery = e.target.value;
      var caret = e.target.selectionStart;
      render();
      var el = document.getElementById('catalog-search');
      if (el) {
        el.focus();
        el.setSelectionRange(caret, caret);
      }
    }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'lookup-order-form') {
      e.preventDefault();
      var val = (document.getElementById('lookup-input').value || '').trim();
      state.lookupInput = val;
      var found = Store.lookupOrder(val);
      state.lookupResult = found;
      state.lookupError = found ? null : 'No order found matching that order reference.';
      renderOverlays();
    } else if (e.target && e.target.id === 'checkout-form') {
      e.preventDefault();
      var f = state.checkoutForm;
      var errs = {};
      if (!f.name.trim()) errs.name = 'Full customer name is required.';
      if (!f.phone.trim()) errs.phone = 'Contact phone number is required.';
      if (!f.address.trim()) errs.address = 'Complete street address is required.';
      if (!f.city.trim()) errs.city = 'City or district is required.';
      if (Object.keys(errs).length > 0) {
        state.checkoutFieldErrors = errs;
        state.checkoutError = 'Please complete the highlighted delivery fields to place your order.';
        renderCheckout();
        return;
      }
      var res = Store.placeOrder({
        idempotencyKey: state.idempotencyKey,
        customerName: f.name,
        customerPhone: f.phone,
        customerEmail: f.email,
        deliveryAddress: f.address,
        city: f.city,
        postalCode: f.postalCode,
        orderNotes: f.notes,
        checkoutSource: state.checkoutSource,
        items: state.checkoutItems,
        deliveryZone: f.deliveryZone
      });
      if (!res.success) {
        state.checkoutError = res.error;
        renderCheckout();
        return;
      }
      state.confirmedOrder = res.order;
      if (state.checkoutSource === 'cart') {
        state.cart = [];
        Store.saveCart([]);
      }
      renderCheckout();
    } else if (e.target && e.target.id === 'admin-login-form') {
      e.preventDefault();
      var u = document.getElementById('adm-user').value;
      var pw = document.getElementById('adm-pass').value;
      var loginRes = Store.adminLogin(u, pw);
      if (!loginRes.success) {
        state.adminLoginError = loginRes.error;
        renderAdmin();
        return;
      }
      state.adminLoginError = null;
      state.adminToken = loginRes.token;
      state.adminUser = loginRes.user;
      renderAdmin();
    } else if (e.target && e.target.id === 'admin-settings-form') {
      e.preventDefault();
      var d = state.adminSettingsDraft || {};
      d.shopName = document.getElementById('set-shopName').value;
      d.currencySymbol = document.getElementById('set-currency').value;
      d.heroHeadline = document.getElementById('set-headline').value;
      d.heroSubtitle = document.getElementById('set-subtitle').value;
      d.heroIntervalSeconds = Math.max(1, Number(document.getElementById('set-interval').value) || 3);
      d.heroAutoplay = document.getElementById('set-autoplay').value === 'true';
      if (d.enableDeliveryFee !== false) {
        d.deliveryInDhakaLabel = document.getElementById('set-dhaka-label').value || 'In Dhaka';
        d.deliveryFeeInDhaka = Math.max(0, Number(document.getElementById('set-dhaka-fee').value));
        d.deliveryOutOfDhakaLabel = document.getElementById('set-out-label').value || 'Out of Dhaka';
        d.deliveryFeeOutOfDhaka = Math.max(0, Number(document.getElementById('set-out-fee').value));
      }
      d.contactPhone = document.getElementById('set-phone').value;
      d.contactEmail = document.getElementById('set-email').value;
      d.contactAddress = document.getElementById('set-address').value;
      d.footerText = document.getElementById('set-footer').value;
      Store.adminSaveSettings(d);
      state.adminSettingsDraft = null;
      showAdminToast('success', 'Website settings saved.');
    } else if (e.target && e.target.id === 'admin-security-form') {
      e.preventDefault();
      var sc = document.getElementById('sec-curr').value;
      var su = document.getElementById('sec-user').value;
      var sn = document.getElementById('sec-new').value;
      var sRes = Store.adminChangePassword(sc, sn, su);
      if (!sRes.success) {
        showAdminToast('error', sRes.error);
        return;
      }
      if (sRes.username) state.adminUser.username = sRes.username;
      showAdminToast('success', 'Administrator credentials updated.');
    } else if (e.target && e.target.id === 'admin-product-form') {
      e.preventDefault();
      var cur = state.adminEditingProduct;
      Store.adminSaveProduct({
        id: cur.id,
        name: document.getElementById('ep-name').value,
        sku: document.getElementById('ep-sku').value,
        stock: Number(document.getElementById('ep-stock').value),
        price: Number(document.getElementById('ep-price').value),
        originalPrice: document.getElementById('ep-orig').value ? Number(document.getElementById('ep-orig').value) : null,
        sizes: document.getElementById('ep-sizes').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
        images: [document.getElementById('ep-img').value.trim() || './assets/images/hero_fashion_atelier_1791716726410.jpg'],
        description: document.getElementById('ep-desc').value,
        categoryIds: [document.getElementById('ep-cat').value]
      });
      state.adminEditingProduct = null;
      showAdminToast('success', 'Product saved successfully.');
    } else if (e.target && e.target.id === 'admin-category-form') {
      e.preventDefault();
      var catCur = state.adminEditingCategory;
      Store.adminSaveCategory({
        id: catCur.id,
        name: document.getElementById('ec-name').value,
        description: document.getElementById('ec-desc').value
      });
      state.adminEditingCategory = null;
      showAdminToast('success', 'Category saved successfully.');
    }
  });

  function boot() {
    try {
      var appEl = document.getElementById('app');
      if (!appEl) return;
      render();
      window.__FASHIONFLOW_BOOTED__ = true;
    } catch (err) {
      console.error('FashionFlow boot error:', err);
      var el = document.getElementById('app');
      if (el) {
        el.innerHTML =
          '<div style="padding:2rem;font-family:sans-serif;max-width:600px;margin:2rem auto;border:1px solid #e7e5e4;background:#fff;">' +
            '<h2 style="margin:0 0 0.5rem;">Unable to initialize storefront</h2>' +
            '<p style="color:#57534e;font-size:14px;">' + esc(err && err.message ? err.message : String(err)) + '</p>' +
          '</div>';
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
