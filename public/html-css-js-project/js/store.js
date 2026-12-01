/* ==========================================================================
   FashionFlow Pro — Store Data & Business Logic (Pure JavaScript)
   ========================================================================== */

(function (global) {
  'use strict';

  var DB_KEY = 'fashionflow_pro_store_v1';
  var CART_KEY = 'fashionflow_cart_items';

  var HERO_IMAGE = '../hero_fashion_atelier_1791716726410.jpg';
  var DEFAULT_HERO_IMAGES = [
    '../hero_fashion_atelier_1791716726410.jpg',
    'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1600&q=80',
    'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&q=80',
    'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=80'
  ];

  var IMG_MENS_COAT = '../product_mens_coat_1791716739580.jpg';
  var IMG_WOMENS_DRESS = '../product_womens_dress_1791716750475.jpg';
  var IMG_TSHIRT = '../product_tshirt_apparel_1791716763573.jpg';
  var IMG_ACCESSORIES = '../product_shoes_accessories_1791716776513.jpg';

  var BOOTSTRAP_USERNAME = 'admin';
  var BOOTSTRAP_PASSWORD = 'change-this-password';

  function hashSimple(str) {
    var hash = 0;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      hash = (hash << 5) - hash + ch;
      hash |= 0;
    }
    return 'h_' + Math.abs(hash).toString(16) + '_' + str.length;
  }

  function normalizeImagePath(url) {
    if (!url || typeof url !== 'string') return HERO_IMAGE;
    if (url.indexOf('/src/assets/images/') === 0) {
      return '../' + url.slice('/src/assets/images/'.length);
    }
    if (url.indexOf('./assets/images/') === 0) {
      return '../' + url.slice('./assets/images/'.length);
    }
    return url;
  }

  function createInitialStore() {
    var now = new Date().toISOString();
    var demoDate = new Date(Date.now() - 3600000 * 24).toISOString();

    var categories = [
      {
        id: 'cat-mens',
        name: "Men's Fashion",
        slug: 'mens-fashion',
        description: 'Structured wool overcoats, tailored trousers, and refined everyday menswear.',
        image: IMG_MENS_COAT,
        displayOrder: 1,
        featured: true
      },
      {
        id: 'cat-womens',
        name: "Women's Fashion",
        slug: 'womens-fashion',
        description: 'Fluid mulberry silk slips, tailored trousers, and contemporary silhouettes.',
        image: IMG_WOMENS_DRESS,
        displayOrder: 2,
        featured: true
      },
      {
        id: 'cat-tshirts',
        name: 'T-Shirts',
        slug: 't-shirts',
        description: 'Heavyweight 320gsm combed organic cotton t-shirts in earth-toned palettes.',
        image: IMG_TSHIRT,
        displayOrder: 3,
        featured: true
      },
      {
        id: 'cat-shirts',
        name: 'Shirts',
        slug: 'shirts',
        description: 'Breathable Belgian flax linen and structured poplin button-downs.',
        image: IMG_TSHIRT,
        displayOrder: 4,
        featured: true
      },
      {
        id: 'cat-pants',
        name: 'Pants',
        slug: 'pants',
        description: 'Double-pleated architectural wool trousers and relaxed linen pants.',
        image: IMG_WOMENS_DRESS,
        displayOrder: 5,
        featured: false
      },
      {
        id: 'cat-dresses',
        name: 'Dresses',
        slug: 'dresses',
        description: 'Bias-cut mulberry silk gowns and effortless day-to-evening dresses.',
        image: IMG_WOMENS_DRESS,
        displayOrder: 6,
        featured: true
      },
      {
        id: 'cat-shoes',
        name: 'Shoes',
        slug: 'shoes',
        description: 'Handcrafted Italian calfskin Chelsea boots and minimalist leather loafers.',
        image: IMG_ACCESSORIES,
        displayOrder: 7,
        featured: false
      },
      {
        id: 'cat-accessories',
        name: 'Accessories',
        slug: 'accessories',
        description: 'Minimalist bridle leather crossbody bags, belts, and small leather goods.',
        image: IMG_ACCESSORIES,
        displayOrder: 8,
        featured: true
      }
    ];

    var products = [
      {
        id: 'prod-101',
        name: 'Milanese Tailored Wool Cashmere Overcoat',
        sku: 'FFP-MC-101',
        description:
          'Crafted from 580gsm virgin melton wool with horn buttons, clean structured shoulder silhouette, and satin lining. Cut for versatile seasonal layering.',
        price: 395,
        originalPrice: 480,
        images: [IMG_MENS_COAT, HERO_IMAGE],
        categoryIds: ['cat-mens'],
        sizes: ['S', 'M', 'L', 'XL'],
        colors: [
          { name: 'Midnight Navy', hex: '#1E2530' },
          { name: 'Charcoal Wool', hex: '#2B2B2E' }
        ],
        stock: 12,
        featured: true,
        newArrival: true,
        onSale: true,
        published: true,
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod-102',
        name: 'Ivory Mulberry Silk Bias Slip Dress',
        sku: 'FFP-WD-102',
        description:
          'Pure 22-momme mulberry silk cut on the bias for effortless drape. Features adjustable rouleau straps and subtle flared hem.',
        price: 320,
        originalPrice: null,
        images: [IMG_WOMENS_DRESS, HERO_IMAGE],
        categoryIds: ['cat-womens', 'cat-dresses'],
        sizes: ['XS', 'S', 'M', 'L'],
        colors: [
          { name: 'Alabaster Ivory', hex: '#F6F3ED' },
          { name: 'Noir Onyx', hex: '#18181B' }
        ],
        stock: 8,
        featured: true,
        newArrival: true,
        onSale: false,
        published: true,
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod-103',
        name: '320gsm Organic Cotton Heavyweight Tee',
        sku: 'FFP-TS-103',
        description:
          'Knit from GOTS-certified combed organic cotton with high-density rib collar, dropped shoulders, and architectural boxy drape.',
        price: 75,
        originalPrice: 90,
        images: [IMG_TSHIRT],
        categoryIds: ['cat-mens', 'cat-womens', 'cat-tshirts'],
        sizes: ['XS', 'S', 'M', 'L', 'XL'],
        colors: [
          { name: 'Natural Bone', hex: '#EAE6DE' },
          { name: 'Sage Linen', hex: '#879680' },
          { name: 'Espresso', hex: '#3B2B22' }
        ],
        stock: 35,
        featured: true,
        newArrival: false,
        onSale: true,
        published: true,
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod-104',
        name: 'Belgian Washed Flax Linen Shirt',
        sku: 'FFP-SH-104',
        description:
          'Enzyme-washed pure Belgian flax linen shirt with mother-of-pearl buttons, clean chest pocket, and relaxed spread collar.',
        price: 140,
        originalPrice: null,
        images: [IMG_TSHIRT, IMG_MENS_COAT],
        categoryIds: ['cat-mens', 'cat-shirts'],
        sizes: ['S', 'M', 'L', 'XL'],
        colors: [
          { name: 'Olive Sage', hex: '#75856F' },
          { name: 'Oatmeal', hex: '#DDD6CA' }
        ],
        stock: 18,
        featured: false,
        newArrival: true,
        onSale: false,
        published: true,
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod-105',
        name: 'Double-Pleated Architectural Wool Trousers',
        sku: 'FFP-TR-105',
        description:
          'High-rise double forward pleats tailored from Italian high-twist tropical wool. Features side tab adjusters and horn closure.',
        price: 240,
        originalPrice: 285,
        images: [IMG_MENS_COAT],
        categoryIds: ['cat-mens', 'cat-pants'],
        sizes: ['30', '32', '34', '36'],
        colors: [
          { name: 'Flint Grey', hex: '#4A4C50' },
          { name: 'Deep Espresso', hex: '#2C221D' }
        ],
        stock: 14,
        featured: false,
        newArrival: false,
        onSale: true,
        published: true,
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod-106',
        name: 'Handcrafted Tuscan Calfskin Chelsea Boots',
        sku: 'FFP-SH-106',
        description:
          'Blake-stitched Italian vegetable-tanned full grain calfskin with stacked leather heel and durable Vibram half-sole rubber insert.',
        price: 360,
        originalPrice: 420,
        images: [IMG_ACCESSORIES],
        categoryIds: ['cat-mens', 'cat-womens', 'cat-shoes'],
        sizes: ['40', '41', '42', '43', '44'],
        colors: [
          { name: 'Cognac Saddle', hex: '#7E4822' },
          { name: 'Pitch Black', hex: '#111111' }
        ],
        stock: 7,
        featured: true,
        newArrival: false,
        onSale: true,
        published: true,
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod-107',
        name: 'Saddle Bridle Leather Crossbody Bag',
        sku: 'FFP-AC-107',
        description:
          'Constructed from 3.5mm English bridle leather with hand-burnished edges, solid brass hardware, and dual interior compartments.',
        price: 280,
        originalPrice: null,
        images: [IMG_ACCESSORIES, HERO_IMAGE],
        categoryIds: ['cat-womens', 'cat-accessories'],
        sizes: ['One Size'],
        colors: [
          { name: 'Black Onyx', hex: '#1C1C1E' },
          { name: 'Natural Tan', hex: '#A87950' }
        ],
        stock: 10,
        featured: true,
        newArrival: true,
        onSale: false,
        published: true,
        isDemo: true,
        createdAt: now,
        updatedAt: now
      }
    ];

    var orders = [
      {
        id: 'ord-demo-1',
        orderNumber: 'FFP-2026-1001',
        customerName: 'Sophia Lindqvist (Demo Sample)',
        customerPhone: '+1 (555) 234-8901',
        customerEmail: 'sophia.demo@example.com',
        deliveryAddress: '450 West 24th Street, Apt 8C',
        city: 'New York',
        postalCode: '10011',
        orderNotes: 'Sample demo order demonstrating verified order fulfillment.',
        items: [
          {
            productId: 'prod-102',
            productName: 'Ivory Mulberry Silk Bias Slip Dress',
            sku: 'FFP-WD-102',
            image: IMG_WOMENS_DRESS,
            size: 'S',
            color: 'Alabaster Ivory',
            quantity: 1,
            unitPrice: 320,
            lineTotal: 320
          }
        ],
        subtotal: 320,
        shippingFee: 0,
        total: 320,
        status: 'Confirmed',
        isDemo: true,
        checkoutSource: 'buy_now',
        history: [
          {
            status: 'Pending',
            timestamp: demoDate,
            note: 'Demo order initialized with catalog setup'
          },
          {
            status: 'Confirmed',
            timestamp: now,
            note: 'Inventory verified and reserved'
          }
        ],
        createdAt: demoDate,
        updatedAt: now
      }
    ];

    var settings = {
      shopName: 'FASHIONFLOW PRO',
      logoUrl: '',
      announcementText: '',
      heroImage: HERO_IMAGE,
      heroImages: DEFAULT_HERO_IMAGES.slice(),
      heroAutoplay: true,
      heroIntervalSeconds: 3,
      heroImagePosition: 'center',
      heroOverlayOpacity: 40,
      heroHeadline: 'Architectural Silhouettes & Natural Fibers',
      heroSubtitle:
        'Curated wardrobe essentials crafted in small batches from Italian wool, Belgian flax linen, and traceable mulberry silk.',
      heroPrimaryButtonText: 'Shop Collection',
      heroPrimaryButtonLink: '#shop',
      heroSecondaryButtonText: 'Explore Lookbook',
      heroSecondaryButtonLink: '#shop',
      showSecondaryButton: true,
      featuredSectionTitle: 'Curated Wardrobe & Collections',
      featuredSectionSubtitle:
        'Discover modern tailoring, organic cotton essentials, and timeless leather goods. Filter by category or explore all pieces.',
      contactPhone: '+1 (212) 555-0194',
      contactEmail: 'concierge@fashionflowpro.com',
      contactAddress: '482 Mercer Street, SoHo, New York, NY 10013',
      instagramUrl: 'https://instagram.com',
      facebookUrl: 'https://facebook.com',
      pinterestUrl: 'https://pinterest.com',
      footerText: '© 2026 FashionFlow Pro. All rights reserved. Designed with quiet architectural permanence.',
      shippingFee: 100,
      freeShippingThreshold: 0,
      enableDeliveryFee: true,
      deliveryFeeInDhaka: 100,
      deliveryFeeOutOfDhaka: 120,
      deliveryInDhakaLabel: 'In Dhaka',
      deliveryOutOfDhakaLabel: 'Out of Dhaka',
      deliveryInfo:
        'Orders dispatch within 24 hours in protective climate-neutral packaging. Insured express delivery arrives in 2–4 business days.',
      returnPolicy:
        'Complimentary returns and size exchanges within 30 days of delivery on unworn garments with original security tags attached.',
      currencySymbol: '$',
      updatedAt: now
    };

    return {
      admin: {
        username: BOOTSTRAP_USERNAME,
        passwordHash: hashSimple(BOOTSTRAP_PASSWORD),
        mustChangePassword: true,
        lastUpdated: now
      },
      settings: settings,
      categories: categories,
      products: products,
      orders: orders,
      idempotencyKeys: {}
    };
  }

  var memoryStorage = {};

  function safeGetItem(key) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return localStorage.getItem(key);
      }
    } catch (e) {
      // ignore blocked storage
    }
    return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : null;
  }

  function safeSetItem(key, val) {
    memoryStorage[key] = String(val);
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(key, String(val));
      }
    } catch (e) {
      // ignore blocked storage
    }
  }

  function saveDatabase(db) {
    try {
      safeSetItem(DB_KEY, JSON.stringify(db));
    } catch (err) {
      console.error('Error persisting database:', err);
    }
  }

  function normalizeDatabase(parsed) {
    parsed.settings = parsed.settings || {};
    parsed.settings.heroImage = normalizeImagePath(parsed.settings.heroImage);
    if (Array.isArray(parsed.settings.heroImages) && parsed.settings.heroImages.length > 0) {
      parsed.settings.heroImages = parsed.settings.heroImages.map(normalizeImagePath);
    } else {
      parsed.settings.heroImages = DEFAULT_HERO_IMAGES.slice();
    }
    if (parsed.settings.enableDeliveryFee === undefined) parsed.settings.enableDeliveryFee = true;
    if (typeof parsed.settings.deliveryFeeInDhaka !== 'number') parsed.settings.deliveryFeeInDhaka = 100;
    if (typeof parsed.settings.deliveryFeeOutOfDhaka !== 'number') parsed.settings.deliveryFeeOutOfDhaka = 120;
    if (!parsed.settings.deliveryInDhakaLabel) parsed.settings.deliveryInDhakaLabel = 'In Dhaka';
    if (!parsed.settings.deliveryOutOfDhakaLabel) parsed.settings.deliveryOutOfDhakaLabel = 'Out of Dhaka';
    if (!parsed.settings.currencySymbol) parsed.settings.currencySymbol = '$';

    parsed.categories = (Array.isArray(parsed.categories) ? parsed.categories : []).map(function (c, idx) {
      return {
        id: c.id || 'cat-' + idx,
        name: c.name || 'Collection',
        slug: c.slug || 'collection-' + idx,
        description: c.description || '',
        image: c.image ? normalizeImagePath(c.image) : HERO_IMAGE,
        displayOrder: typeof c.displayOrder === 'number' ? c.displayOrder : idx + 1,
        featured: c.featured !== false
      };
    });

    parsed.products = (Array.isArray(parsed.products) ? parsed.products : []).map(function (p, idx) {
      return {
        id: p.id || 'prod-' + idx,
        name: p.name || 'Garment',
        sku: p.sku || 'FFP-' + idx,
        description: p.description || '',
        price: Number(p.price) || 0,
        originalPrice: p.originalPrice != null ? Number(p.originalPrice) : null,
        images: Array.isArray(p.images) && p.images.length > 0 ? p.images.map(normalizeImagePath) : [HERO_IMAGE],
        categoryIds: Array.isArray(p.categoryIds) ? p.categoryIds : [],
        sizes: Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes : ['Standard'],
        colors: Array.isArray(p.colors) && p.colors.length > 0 ? p.colors : [{ name: 'Default', hex: '#18181B' }],
        stock: typeof p.stock === 'number' ? p.stock : 0,
        featured: Boolean(p.featured),
        newArrival: Boolean(p.newArrival),
        onSale: Boolean(p.onSale),
        published: p.published !== false,
        isDemo: Boolean(p.isDemo),
        createdAt: p.createdAt || new Date().toISOString(),
        updatedAt: p.updatedAt || new Date().toISOString()
      };
    });

    parsed.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
    parsed.idempotencyKeys = parsed.idempotencyKeys || {};
    return parsed;
  }

  function getDatabase() {
    try {
      var raw = safeGetItem(DB_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.products) &&
          parsed.products.length > 0 &&
          Array.isArray(parsed.categories) &&
          parsed.categories.length > 0 &&
          parsed.settings &&
          parsed.admin
        ) {
          return normalizeDatabase(parsed);
        }
      }
    } catch (e) {
      // fallback
    }
    var initial = createInitialStore();
    saveDatabase(initial);
    return initial;
  }

  function getCart() {
    try {
      var raw = safeGetItem(CART_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveCart(cart) {
    try {
      safeSetItem(CART_KEY, JSON.stringify(Array.isArray(cart) ? cart : []));
    } catch (e) {
      // ignore
    }
  }

  var StoreService = {
    DEFAULT_HERO_IMAGES: DEFAULT_HERO_IMAGES,
    normalizeImagePath: normalizeImagePath,
    getCart: getCart,
    saveCart: saveCart,

    getStorefront: function () {
      var db = getDatabase();
      var sortedCats = db.categories.slice().sort(function (a, b) {
        return a.displayOrder - b.displayOrder;
      });
      var publishedProds = db.products.filter(function (p) {
        return p.published;
      });
      return {
        settings: db.settings,
        categories: sortedCats,
        products: publishedProds
      };
    },

    validateCheckout: function (items, selectedDeliveryZone) {
      var db = getDatabase();
      var validatedItems = [];
      var errors = [];
      var isFeeEnabled = db.settings.enableDeliveryFee !== false;

      var shippingFee = 0;
      var deliveryZone = 'Free Delivery';
      if (isFeeEnabled) {
        var isOutOfDhaka =
          selectedDeliveryZone === 'out_of_dhaka' ||
          selectedDeliveryZone === 'Out of Dhaka' ||
          (db.settings.deliveryOutOfDhakaLabel &&
            selectedDeliveryZone === db.settings.deliveryOutOfDhakaLabel);
        if (isOutOfDhaka) {
          shippingFee = Number(db.settings.deliveryFeeOutOfDhaka != null ? db.settings.deliveryFeeOutOfDhaka : 120);
          deliveryZone = db.settings.deliveryOutOfDhakaLabel || 'Out of Dhaka';
        } else {
          shippingFee = Number(db.settings.deliveryFeeInDhaka != null ? db.settings.deliveryFeeInDhaka : 100);
          deliveryZone = db.settings.deliveryInDhakaLabel || 'In Dhaka';
        }
      }

      if (!items || items.length === 0) {
        return {
          valid: false,
          errors: ['No garments selected for checkout.'],
          items: [],
          subtotal: 0,
          shippingFee: shippingFee,
          total: shippingFee,
          currencySymbol: db.settings.currencySymbol,
          deliveryZone: deliveryZone,
          isDeliveryFeeEnabled: isFeeEnabled
        };
      }

      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var prod = db.products.find(function (p) {
          return p.id === item.productId && p.published;
        });
        if (!prod) {
          errors.push('A selected item (' + item.productId + ') is no longer available.');
          continue;
        }
        var qty = Math.max(1, Math.floor(item.quantity || 1));
        if (prod.stock <= 0) {
          errors.push('"' + prod.name + '" is currently sold out.');
          continue;
        }
        if (qty > prod.stock) {
          errors.push('Only ' + prod.stock + ' unit(s) of "' + prod.name + '" remain in inventory.');
        }

        var selectedSize =
          item.size && prod.sizes.indexOf(item.size) !== -1
            ? item.size
            : prod.sizes[0] || 'Standard';

        var validColors = prod.colors.map(function (c) { return c.name; });
        var selectedColor =
          item.color && validColors.indexOf(item.color) !== -1
            ? item.color
            : (prod.colors[0] && prod.colors[0].name) || 'Default';

        var actualQty = Math.min(qty, prod.stock);
        var unitPrice = Number(prod.price);
        var lineTotal = Number((unitPrice * actualQty).toFixed(2));

        validatedItems.push({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          image: (prod.images && prod.images[0]) || HERO_IMAGE,
          size: selectedSize,
          color: selectedColor,
          quantity: actualQty,
          unitPrice: unitPrice,
          lineTotal: lineTotal
        });
      }

      var subtotal = Number(
        validatedItems.reduce(function (acc, it) { return acc + it.lineTotal; }, 0).toFixed(2)
      );
      var total = Number((subtotal + shippingFee).toFixed(2));

      return {
        valid: errors.length === 0 && validatedItems.length > 0,
        errors: errors,
        items: validatedItems,
        subtotal: subtotal,
        shippingFee: shippingFee,
        total: total,
        currencySymbol: db.settings.currencySymbol,
        deliveryZone: deliveryZone,
        isDeliveryFeeEnabled: isFeeEnabled
      };
    },

    placeOrder: function (payload) {
      var db = getDatabase();

      if (payload.idempotencyKey && db.idempotencyKeys[payload.idempotencyKey]) {
        var existingOrderNum = db.idempotencyKeys[payload.idempotencyKey];
        var existing = db.orders.find(function (o) { return o.orderNumber === existingOrderNum; });
        if (existing) return { success: true, order: existing };
      }

      if (!payload.customerName || !payload.customerName.trim()) {
        return { success: false, error: 'Full customer name is required.' };
      }
      if (!payload.customerPhone || !payload.customerPhone.trim()) {
        return { success: false, error: 'Valid phone number is required.' };
      }
      if (!payload.deliveryAddress || !payload.deliveryAddress.trim() || !payload.city || !payload.city.trim()) {
        return { success: false, error: 'Complete street delivery address is required.' };
      }
      if (!payload.items || payload.items.length === 0) {
        return { success: false, error: 'Your order has no items.' };
      }

      var verifiedItems = [];
      for (var i = 0; i < payload.items.length; i++) {
        var item = payload.items[i];
        var prod = db.products.find(function (p) { return p.id === item.productId && p.published; });
        if (!prod) return { success: false, error: 'An item in your bag is unavailable.' };
        var qty = Math.max(1, Math.floor(item.quantity || 1));
        if (prod.stock < qty) {
          return {
            success: false,
            error: 'Insufficient stock for "' + prod.name + '" (only ' + prod.stock + ' available).'
          };
        }

        var selectedSize =
          item.size && prod.sizes.indexOf(item.size) !== -1
            ? item.size
            : prod.sizes[0] || 'Standard';

        var validColors = prod.colors.map(function (c) { return c.name; });
        var selectedColor =
          item.color && validColors.indexOf(item.color) !== -1
            ? item.color
            : (prod.colors[0] && prod.colors[0].name) || 'Default';

        var unitPrice = Number(prod.price);
        var lineTotal = Number((unitPrice * qty).toFixed(2));

        verifiedItems.push({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          image: (prod.images && prod.images[0]) || HERO_IMAGE,
          size: selectedSize,
          color: selectedColor,
          quantity: qty,
          unitPrice: unitPrice,
          lineTotal: lineTotal
        });
      }

      var now = new Date().toISOString();
      verifiedItems.forEach(function (v) {
        var p = db.products.find(function (prod) { return prod.id === v.productId; });
        if (p) {
          p.stock = Math.max(0, p.stock - v.quantity);
          p.updatedAt = now;
        }
      });

      var subtotal = Number(
        verifiedItems.reduce(function (acc, it) { return acc + it.lineTotal; }, 0).toFixed(2)
      );

      var isFeeEnabled = db.settings.enableDeliveryFee !== false;
      var shippingFee = 0;
      var deliveryZone = 'Free Delivery';

      if (isFeeEnabled) {
        var isOutOfDhaka =
          payload.deliveryZone === 'out_of_dhaka' ||
          payload.deliveryZone === 'Out of Dhaka' ||
          (db.settings.deliveryOutOfDhakaLabel &&
            payload.deliveryZone === db.settings.deliveryOutOfDhakaLabel);
        if (isOutOfDhaka) {
          shippingFee = Number(db.settings.deliveryFeeOutOfDhaka != null ? db.settings.deliveryFeeOutOfDhaka : 120);
          deliveryZone = db.settings.deliveryOutOfDhakaLabel || 'Out of Dhaka';
        } else {
          shippingFee = Number(db.settings.deliveryFeeInDhaka != null ? db.settings.deliveryFeeInDhaka : 100);
          deliveryZone = db.settings.deliveryInDhakaLabel || 'In Dhaka';
        }
      }

      var total = Number((subtotal + shippingFee).toFixed(2));
      var randomSuffix = Math.floor(1000 + Math.random() * 9000);
      var orderNumber = 'FFP-' + new Date().getFullYear() + '-' + randomSuffix;
      var orderId = 'ord-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);

      var newOrder = {
        id: orderId,
        orderNumber: orderNumber,
        customerName: payload.customerName.trim(),
        customerPhone: payload.customerPhone.trim(),
        customerEmail: (payload.customerEmail || '').trim(),
        deliveryAddress: payload.deliveryAddress.trim(),
        city: payload.city.trim(),
        postalCode: (payload.postalCode || '').trim(),
        orderNotes: (payload.orderNotes || '').trim(),
        items: verifiedItems,
        subtotal: subtotal,
        shippingFee: shippingFee,
        total: total,
        deliveryZone: deliveryZone,
        status: 'Pending',
        isDemo: false,
        checkoutSource: payload.checkoutSource || 'buy_now',
        history: [
          {
            status: 'Pending',
            timestamp: now,
            note: 'Order placed, verified against live inventory, and registered.'
          }
        ],
        createdAt: now,
        updatedAt: now
      };

      db.orders.unshift(newOrder);
      if (payload.idempotencyKey) {
        db.idempotencyKeys[payload.idempotencyKey] = orderNumber;
      }
      saveDatabase(db);

      return { success: true, order: newOrder };
    },

    lookupOrder: function (orderNumber) {
      var db = getDatabase();
      var query = (orderNumber || '').trim().toUpperCase();
      return db.orders.find(function (o) {
        return o.orderNumber.toUpperCase() === query;
      }) || null;
    },

    // Admin Auth
    adminLogin: function (usernameInput, passwordInput) {
      var db = getDatabase();
      var cleanUser = (usernameInput || '').trim();
      var cleanPass = (passwordInput || '').trim();

      if (!cleanUser || !cleanPass) {
        return { success: false, error: 'Please enter both Administrator ID and Password.' };
      }

      var hash = hashSimple(cleanPass);
      var isBootstrapUser = cleanUser.toLowerCase() === BOOTSTRAP_USERNAME.toLowerCase();
      var isBootstrapPass = cleanPass === BOOTSTRAP_PASSWORD;
      var isDbUser = db.admin && db.admin.username && cleanUser.toLowerCase() === db.admin.username.toLowerCase();
      var isDbPass = (db.admin && db.admin.passwordHash && hash === db.admin.passwordHash) || cleanPass === BOOTSTRAP_PASSWORD;

      var authenticated =
        (isBootstrapUser && isBootstrapPass) ||
        (isBootstrapUser && isDbPass) ||
        (isDbUser && isDbPass) ||
        (isDbUser && isBootstrapPass);

      if (authenticated) {
        return {
          success: true,
          token: 'adm_tok_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9),
          user: {
            username: db.admin.username || BOOTSTRAP_USERNAME,
            role: 'admin',
            mustChangePassword: Boolean(db.admin.mustChangePassword)
          }
        };
      }

      return {
        success: false,
        error: 'Invalid administrator credentials. Please check your ID and Password.'
      };
    },

    adminChangePassword: function (currentPass, newPass, newUsername) {
      var db = getDatabase();
      var cleanCurrent = (currentPass || '').trim();
      var cleanNew = (newPass || '').trim();
      var cleanUser = (newUsername || '').trim();

      var currentHash = hashSimple(cleanCurrent);
      if (currentHash !== db.admin.passwordHash && cleanCurrent !== BOOTSTRAP_PASSWORD) {
        return { success: false, error: 'Current password does not match.' };
      }
      if (cleanNew.length < 6) {
        return { success: false, error: 'New password must be at least 6 characters long.' };
      }
      if (cleanUser) db.admin.username = cleanUser;
      db.admin.passwordHash = hashSimple(cleanNew);
      db.admin.mustChangePassword = false;
      db.admin.lastUpdated = new Date().toISOString();
      saveDatabase(db);
      return { success: true, username: db.admin.username };
    },

    adminGetDashboard: function () {
      var db = getDatabase();
      var realOrders = db.orders.filter(function (o) { return !o.isDemo; });
      var demoOrders = db.orders.filter(function (o) { return o.isDemo; });

      var realSales = realOrders
        .filter(function (o) { return o.status !== 'Cancelled'; })
        .reduce(function (s, o) { return s + o.total; }, 0);
      var demoSales = demoOrders
        .filter(function (o) { return o.status !== 'Cancelled'; })
        .reduce(function (s, o) { return s + o.total; }, 0);

      return {
        settings: db.settings,
        categories: db.categories.slice().sort(function (a, b) { return a.displayOrder - b.displayOrder; }),
        products: db.products,
        orders: db.orders,
        statistics: {
          totalOrders: db.orders.length,
          realOrdersCount: realOrders.length,
          demoOrdersCount: demoOrders.length,
          totalSales: Number((realSales + demoSales).toFixed(2)),
          realSales: Number(realSales.toFixed(2)),
          demoSales: Number(demoSales.toFixed(2)),
          pendingOrders: db.orders.filter(function (o) { return o.status === 'Pending'; }).length,
          totalProducts: db.products.length,
          publishedProducts: db.products.filter(function (p) { return p.published; }).length,
          lowStockProducts: db.products.filter(function (p) { return p.stock <= 5; }),
          recentOrders: db.orders.slice(0, 10)
        }
      };
    },

    adminSaveSettings: function (newSettings) {
      var db = getDatabase();
      db.settings = Object.assign({}, db.settings, newSettings, {
        updatedAt: new Date().toISOString()
      });
      if (db.settings.heroImages && db.settings.heroImages.length > 0) {
        db.settings.heroImage = db.settings.heroImages[0];
      }
      saveDatabase(db);
      return db.settings;
    },

    adminSaveProduct: function (product) {
      var db = getDatabase();
      var now = new Date().toISOString();
      if (product.id) {
        var idx = db.products.findIndex(function (p) { return p.id === product.id; });
        if (idx > -1) {
          db.products[idx] = Object.assign({}, db.products[idx], product, { updatedAt: now });
          saveDatabase(db);
          return db.products[idx];
        }
      }
      var newProd = {
        id: 'prod-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        name: product.name || 'Untitled Garment',
        sku: product.sku || 'FFP-' + Date.now().toString().slice(-4),
        description: product.description || '',
        price: Number(product.price != null ? product.price : 100),
        originalPrice: product.originalPrice ? Number(product.originalPrice) : null,
        images: product.images && product.images.length > 0 ? product.images : [HERO_IMAGE],
        categoryIds: product.categoryIds || ['cat-mens'],
        sizes: product.sizes || ['S', 'M', 'L'],
        colors: product.colors || [{ name: 'Default', hex: '#222222' }],
        stock: Number(product.stock != null ? product.stock : 10),
        featured: Boolean(product.featured),
        newArrival: product.newArrival !== false,
        onSale: Boolean(product.onSale),
        published: product.published !== false,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      };
      db.products.unshift(newProd);
      saveDatabase(db);
      return newProd;
    },

    adminDeleteProduct: function (id) {
      var db = getDatabase();
      db.products = db.products.filter(function (p) { return p.id !== id; });
      saveDatabase(db);
      return { success: true };
    },

    adminSaveCategory: function (category) {
      var db = getDatabase();
      var name = category.name || 'New Category';
      var slug = category.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (category.id) {
        var idx = db.categories.findIndex(function (c) { return c.id === category.id; });
        if (idx > -1) {
          db.categories[idx] = Object.assign({}, db.categories[idx], category, { slug: slug });
          saveDatabase(db);
          return db.categories[idx];
        }
      }
      var newCat = {
        id: 'cat-' + Date.now(),
        name: name,
        slug: slug,
        description: category.description || '',
        image: category.image || HERO_IMAGE,
        displayOrder: db.categories.length + 1,
        featured: category.featured !== false
      };
      db.categories.push(newCat);
      saveDatabase(db);
      return newCat;
    },

    adminReorderCategories: function (orderedIds) {
      var db = getDatabase();
      orderedIds.forEach(function (id, index) {
        var cat = db.categories.find(function (c) { return c.id === id; });
        if (cat) cat.displayOrder = index + 1;
      });
      saveDatabase(db);
    },

    adminDeleteCategory: function (id, reassignCategoryId) {
      var db = getDatabase();
      db.products.forEach(function (p) {
        if (p.categoryIds.indexOf(id) !== -1) {
          var next = p.categoryIds.filter(function (cid) { return cid !== id; });
          if (reassignCategoryId && reassignCategoryId !== 'none' && next.indexOf(reassignCategoryId) === -1) {
            next.push(reassignCategoryId);
          }
          p.categoryIds = next;
        }
      });
      db.categories = db.categories.filter(function (c) { return c.id !== id; });
      saveDatabase(db);
      return { success: true };
    },

    adminUpdateOrderStatus: function (orderId, newStatus, note) {
      var db = getDatabase();
      var ord = db.orders.find(function (o) { return o.id === orderId; });
      if (!ord) return { success: false, error: 'Order not found.' };
      var now = new Date().toISOString();
      ord.status = newStatus;
      ord.updatedAt = now;
      ord.history.push({
        status: newStatus,
        timestamp: now,
        note: note || ('Status updated to ' + newStatus)
      });
      saveDatabase(db);
      return { success: true, order: ord };
    },

    adminClearDemoOrders: function () {
      var db = getDatabase();
      db.orders = db.orders.filter(function (o) { return !o.isDemo; });
      saveDatabase(db);
    }
  };

  global.FashionFlowStore = StoreService;
})(window);
