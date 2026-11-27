import type {
  Category,
  Product,
  Order,
  OrderItem,
  OrderStatus,
  WebsiteSettings,
  AdminStatistics,
  CartItem,
} from '../types';
import {
  supabase,
  isSupabaseConfigured,
  mapSupabaseSettings,
  mapSupabaseCategory,
  mapSupabaseProduct,
  mapSupabaseOrder,
} from '../lib/supabase';

const DB_KEY = 'fashionflow_pro_store_v1';
const ADMIN_SESSION_KEY = 'fashionflow_admin_session';

const HERO_IMAGE = '/src/assets/images/hero_fashion_atelier_1791716726410.jpg';
export const DEFAULT_HERO_IMAGES: string[] = [
  '/src/assets/images/hero_fashion_atelier_1791716726410.jpg',
  'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=80',
];
const IMG_MENS_COAT = '/src/assets/images/product_mens_coat_1791716739580.jpg';
const IMG_WOMENS_DRESS = '/src/assets/images/product_womens_dress_1791716750475.jpg';
const IMG_TSHIRT = '/src/assets/images/product_tshirt_apparel_1791716763573.jpg';
const IMG_ACCESSORIES = '/src/assets/images/product_shoes_accessories_1791716776513.jpg';

interface StoredDatabase {
  admin: {
    username: string;
    passwordHash: string;
    mustChangePassword: boolean;
    lastUpdated: string;
  };
  settings: WebsiteSettings;
  categories: Category[];
  products: Product[];
  orders: Order[];
  idempotencyKeys: Record<string, string>;
}

// Simple deterministic hash for bootstrap credential validation
function hashSimple(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `h_${Math.abs(hash).toString(16)}_${str.length}`;
}

const BOOTSTRAP_USERNAME = 'jakaria';
const BOOTSTRAP_PASSWORD = 'jakatia0177';

export function createInitialStore(): StoredDatabase {
  const now = new Date().toISOString();
  const demoDate = new Date(Date.now() - 3600000 * 24).toISOString();

  const categories: Category[] = [
    {
      id: 'cat-mens',
      name: "Men's Fashion",
      slug: 'mens-fashion',
      description: 'Structured wool overcoats, tailored trousers, and refined everyday menswear.',
      image: IMG_MENS_COAT,
      displayOrder: 1,
      featured: true,
    },
    {
      id: 'cat-womens',
      name: "Women's Fashion",
      slug: 'womens-fashion',
      description: 'Fluid mulberry silk slips, tailored trousers, and contemporary silhouettes.',
      image: IMG_WOMENS_DRESS,
      displayOrder: 2,
      featured: true,
    },
    {
      id: 'cat-tshirts',
      name: 'T-Shirts',
      slug: 't-shirts',
      description: 'Heavyweight 320gsm combed organic cotton t-shirts in earth-toned palettes.',
      image: IMG_TSHIRT,
      displayOrder: 3,
      featured: true,
    },
    {
      id: 'cat-shirts',
      name: 'Shirts',
      slug: 'shirts',
      description: 'Breathable Belgian flax linen and structured poplin button-downs.',
      image: IMG_TSHIRT,
      displayOrder: 4,
      featured: true,
    },
    {
      id: 'cat-pants',
      name: 'Pants',
      slug: 'pants',
      description: 'Double-pleated architectural wool trousers and relaxed linen pants.',
      image: IMG_WOMENS_DRESS,
      displayOrder: 5,
      featured: false,
    },
    {
      id: 'cat-dresses',
      name: 'Dresses',
      slug: 'dresses',
      description: 'Bias-cut mulberry silk gowns and effortless day-to-evening dresses.',
      image: IMG_WOMENS_DRESS,
      displayOrder: 6,
      featured: true,
    },
    {
      id: 'cat-shoes',
      name: 'Shoes',
      slug: 'shoes',
      description: 'Handcrafted Italian calfskin Chelsea boots and minimalist leather loafers.',
      image: IMG_ACCESSORIES,
      displayOrder: 7,
      featured: false,
    },
    {
      id: 'cat-accessories',
      name: 'Accessories',
      slug: 'accessories',
      description: 'Minimalist bridle leather crossbody bags, belts, and small leather goods.',
      image: IMG_ACCESSORIES,
      displayOrder: 8,
      featured: true,
    },
  ];

  const products: Product[] = [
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
        { name: 'Charcoal Wool', hex: '#2B2B2E' },
      ],
      stock: 12,
      featured: true,
      newArrival: true,
      onSale: true,
      published: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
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
        { name: 'Noir Onyx', hex: '#18181B' },
      ],
      stock: 8,
      featured: true,
      newArrival: true,
      onSale: false,
      published: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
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
        { name: 'Espresso', hex: '#3B2B22' },
      ],
      stock: 35,
      featured: true,
      newArrival: false,
      onSale: true,
      published: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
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
        { name: 'Oatmeal', hex: '#DDD6CA' },
      ],
      stock: 18,
      featured: false,
      newArrival: true,
      onSale: false,
      published: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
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
        { name: 'Deep Espresso', hex: '#2C221D' },
      ],
      stock: 14,
      featured: false,
      newArrival: false,
      onSale: true,
      published: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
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
        { name: 'Pitch Black', hex: '#111111' },
      ],
      stock: 7,
      featured: true,
      newArrival: false,
      onSale: true,
      published: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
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
        { name: 'Natural Tan', hex: '#A87950' },
      ],
      stock: 10,
      featured: true,
      newArrival: true,
      onSale: false,
      published: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const orders: Order[] = [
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
          lineTotal: 320,
        },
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
          note: 'Demo order initialized with catalog setup',
        },
        {
          status: 'Confirmed',
          timestamp: now,
          note: 'Inventory verified and reserved',
        },
      ],
      createdAt: demoDate,
      updatedAt: now,
    },
  ];

  const settings: WebsiteSettings = {
    shopName: 'FASHIONFLOW PRO',
    logoUrl: '',
    announcementText: '',
    heroImage: HERO_IMAGE,
    heroImages: [...DEFAULT_HERO_IMAGES],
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
    heroSecondaryButtonLink: '#craftsmanship',
    showSecondaryButton: true,
    featuredSectionTitle: 'Curated Wardrobe & Collections',
    featuredSectionSubtitle:
      'Discover modern tailoring, organic cotton essentials, and timeless leather goods. Filter by category or explore all pieces.',
    showEditorialSection: true,
    editorialTitle: 'Small-Batch Tailoring & Material Permanence',
    editorialText:
      'We reject disposable seasonal cycles in favor of enduring proportions. Each garment is finished with precision to ensure lasting structure and timeless elegance.',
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
    updatedAt: now,
  };

  return {
    admin: {
      username: BOOTSTRAP_USERNAME,
      passwordHash: hashSimple(BOOTSTRAP_PASSWORD),
      mustChangePassword: true,
      lastUpdated: now,
    },
    settings,
    categories,
    products,
    orders,
    idempotencyKeys: {},
  };
}

function getDatabase(): StoredDatabase {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.products) &&
          parsed.products.length > 0 &&
          Array.isArray(parsed.categories) &&
          parsed.categories.length > 0 &&
          parsed.settings &&
          parsed.admin
        ) {
          // Ensure admin object is healthy and recognizes bootstrap credentials
          if (!parsed.admin.username || parsed.admin.username === 'admin') {
            parsed.admin.username = BOOTSTRAP_USERNAME;
            parsed.admin.passwordHash = hashSimple(BOOTSTRAP_PASSWORD);
          }
          // Ensure hero slideshow settings are hydrated
          if (!parsed.settings.heroImages || !Array.isArray(parsed.settings.heroImages) || parsed.settings.heroImages.length === 0) {
            parsed.settings.heroImages = parsed.settings.heroImage ? [parsed.settings.heroImage, ...DEFAULT_HERO_IMAGES.slice(1)] : [...DEFAULT_HERO_IMAGES];
          }
          if (parsed.settings.heroAutoplay === undefined) {
            parsed.settings.heroAutoplay = true;
          }
          if (typeof parsed.settings.heroIntervalSeconds !== 'number' || parsed.settings.heroIntervalSeconds <= 0) {
            parsed.settings.heroIntervalSeconds = 3;
          }
          // Ensure delivery fee options are hydrated
          if (parsed.settings.enableDeliveryFee === undefined) {
            parsed.settings.enableDeliveryFee = true;
          }
          if (typeof parsed.settings.deliveryFeeInDhaka !== 'number') {
            parsed.settings.deliveryFeeInDhaka = 100;
          }
          if (typeof parsed.settings.deliveryFeeOutOfDhaka !== 'number') {
            parsed.settings.deliveryFeeOutOfDhaka = 120;
          }
          if (!parsed.settings.deliveryInDhakaLabel) {
            parsed.settings.deliveryInDhakaLabel = 'In Dhaka';
          }
          if (!parsed.settings.deliveryOutOfDhakaLabel) {
            parsed.settings.deliveryOutOfDhakaLabel = 'Out of Dhaka';
          }
          return parsed;
        }
      }
    }
  } catch {
    // fallback
  }
  const initial = createInitialStore();
  saveDatabase(initial);
  return initial;
}

function saveDatabase(db: StoredDatabase): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    }
  } catch (err) {
    console.error('Error persisting database:', err);
  }
}

export const StoreService = {
  getStorefront(): {
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
  } {
    const db = getDatabase();
    const sortedCats = [...db.categories].sort(
      (a, b) => a.displayOrder - b.displayOrder
    );
    const publishedProds = db.products.filter((p) => p.published);
    return {
      settings: db.settings,
      categories: sortedCats,
      products: publishedProds,
    };
  },

  /**
   * Asynchronous storefront loader that syncs with Supabase if configured
   */
  async getStorefrontAsync(): Promise<{
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
    source: 'supabase' | 'local';
  }> {
    if (isSupabaseConfigured() && supabase) {
      try {
        const [settingsRes, categoriesRes, productsRes] = await Promise.all([
          supabase.from('website_settings').select('*').limit(1).maybeSingle(),
          supabase.from('categories').select('*').order('display_order'),
          supabase.from('products').select('*').eq('published', true),
        ]);

        if (
          !settingsRes.error &&
          !categoriesRes.error &&
          !productsRes.error &&
          categoriesRes.data &&
          productsRes.data &&
          productsRes.data.length > 0
        ) {
          const mappedSettings = settingsRes.data
            ? mapSupabaseSettings(settingsRes.data)
            : getDatabase().settings;
          const mappedCategories = categoriesRes.data.map(mapSupabaseCategory);
          const mappedProducts = productsRes.data.map(mapSupabaseProduct);

          // Update local cache
          const db = getDatabase();
          db.settings = mappedSettings;
          db.categories = mappedCategories;
          db.products = mappedProducts;
          saveDatabase(db);

          return {
            settings: mappedSettings,
            categories: mappedCategories,
            products: mappedProducts,
            source: 'supabase',
          };
        }
      } catch (err) {
        console.warn('Supabase fetch failed, falling back to local database:', err);
      }
    }

    const local = this.getStorefront();
    return {
      ...local,
      source: 'local',
    };
  },

  getProductById(id: string): Product | null {
    const db = getDatabase();
    return db.products.find((p) => p.id === id && p.published) || null;
  },

  validateCheckout(
    items: CartItem[],
    selectedDeliveryZone?: string
  ): {
    valid: boolean;
    errors: string[];
    items: OrderItem[];
    subtotal: number;
    shippingFee: number;
    total: number;
    freeShippingThreshold: number;
    currencySymbol: string;
    deliveryZone: string;
    isDeliveryFeeEnabled: boolean;
  } {
    const db = getDatabase();
    const validatedItems: OrderItem[] = [];
    const errors: string[] = [];
    const isFeeEnabled = db.settings.enableDeliveryFee !== false;

    let shippingFee = 0;
    let deliveryZone = 'Free Delivery';
    if (isFeeEnabled) {
      const isOutOfDhaka =
        selectedDeliveryZone === 'out_of_dhaka' ||
        selectedDeliveryZone === 'Out of Dhaka' ||
        (db.settings.deliveryOutOfDhakaLabel &&
          selectedDeliveryZone === db.settings.deliveryOutOfDhakaLabel);
      if (isOutOfDhaka) {
        shippingFee = Number(db.settings.deliveryFeeOutOfDhaka ?? 120);
        deliveryZone = db.settings.deliveryOutOfDhakaLabel || 'Out of Dhaka';
      } else {
        shippingFee = Number(db.settings.deliveryFeeInDhaka ?? 100);
        deliveryZone = db.settings.deliveryInDhakaLabel || 'In Dhaka';
      }
    } else {
      shippingFee = 0;
      deliveryZone = 'Free Delivery';
    }

    if (!items || items.length === 0) {
      return {
        valid: false,
        errors: ['No garments selected for checkout.'],
        items: [],
        subtotal: 0,
        shippingFee,
        total: shippingFee,
        freeShippingThreshold: db.settings.freeShippingThreshold,
        currencySymbol: db.settings.currencySymbol,
        deliveryZone,
        isDeliveryFeeEnabled: isFeeEnabled,
      };
    }

    for (const item of items) {
      const prod = db.products.find((p) => p.id === item.productId && p.published);
      if (!prod) {
        errors.push(`A selected item (${item.productId}) is no longer available.`);
        continue;
      }

      const qty = Math.max(1, Math.floor(item.quantity || 1));
      if (prod.stock <= 0) {
        errors.push(`"${prod.name}" is currently sold out.`);
        continue;
      }
      if (qty > prod.stock) {
        errors.push(
          `Only ${prod.stock} unit(s) of "${prod.name}" remain in inventory.`
        );
      }

      const selectedSize =
        item.size && prod.sizes.includes(item.size)
          ? item.size
          : prod.sizes[0] || 'Standard';

      const validColors = prod.colors.map((c) => c.name);
      const selectedColor =
        item.color && validColors.includes(item.color)
          ? item.color
          : prod.colors[0]?.name || 'Default';

      const actualQty = Math.min(qty, prod.stock);
      const unitPrice = Number(prod.price);
      const lineTotal = Number((unitPrice * actualQty).toFixed(2));

      validatedItems.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        image: prod.images[0] || HERO_IMAGE,
        size: selectedSize,
        color: selectedColor,
        quantity: actualQty,
        unitPrice,
        lineTotal,
      });
    }

    const subtotal = Number(
      validatedItems.reduce((acc, i) => acc + i.lineTotal, 0).toFixed(2)
    );
    const total = Number((subtotal + shippingFee).toFixed(2));

    return {
      valid: errors.length === 0 && validatedItems.length > 0,
      errors,
      items: validatedItems,
      subtotal,
      shippingFee,
      total,
      freeShippingThreshold: db.settings.freeShippingThreshold,
      currencySymbol: db.settings.currencySymbol,
      deliveryZone,
      isDeliveryFeeEnabled: isFeeEnabled,
    };
  },

  placeOrder(payload: {
    idempotencyKey?: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    deliveryAddress: string;
    city: string;
    postalCode?: string;
    orderNotes?: string;
    checkoutSource: 'buy_now' | 'cart';
    items: CartItem[];
    deliveryZone?: string;
  }): { success: boolean; order?: Order; error?: string } {
    const db = getDatabase();

    // Check duplicate submission
    if (payload.idempotencyKey && db.idempotencyKeys[payload.idempotencyKey]) {
      const existingOrderNum = db.idempotencyKeys[payload.idempotencyKey];
      const existing = db.orders.find((o) => o.orderNumber === existingOrderNum);
      if (existing) {
        return { success: true, order: existing };
      }
    }

    if (!payload.customerName?.trim()) {
      return { success: false, error: 'Full customer name is required.' };
    }
    if (!payload.customerPhone?.trim()) {
      return { success: false, error: 'Valid phone number is required.' };
    }
    if (!payload.deliveryAddress?.trim() || !payload.city?.trim()) {
      return { success: false, error: 'Complete street delivery address is required.' };
    }
    if (!payload.items || payload.items.length === 0) {
      return { success: false, error: 'Your order has no items.' };
    }

    const verifiedItems: OrderItem[] = [];

    // Validate products and check inventory
    for (const item of payload.items) {
      const prod = db.products.find((p) => p.id === item.productId && p.published);
      if (!prod) {
        return { success: false, error: 'An item in your bag is unavailable.' };
      }
      const qty = Math.max(1, Math.floor(item.quantity || 1));
      if (prod.stock < qty) {
        return {
          success: false,
          error: `Insufficient stock for "${prod.name}" (only ${prod.stock} available).`,
        };
      }

      const selectedSize =
        item.size && prod.sizes.includes(item.size)
          ? item.size
          : prod.sizes[0] || 'Standard';

      const validColors = prod.colors.map((c) => c.name);
      const selectedColor =
        item.color && validColors.includes(item.color)
          ? item.color
          : prod.colors[0]?.name || 'Default';

      const unitPrice = Number(prod.price);
      const lineTotal = Number((unitPrice * qty).toFixed(2));

      verifiedItems.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        image: prod.images[0] || HERO_IMAGE,
        size: selectedSize,
        color: selectedColor,
        quantity: qty,
        unitPrice,
        lineTotal,
      });
    }

    // Deduct stock atomically
    const now = new Date().toISOString();
    for (const verified of verifiedItems) {
      const prod = db.products.find((p) => p.id === verified.productId);
      if (prod) {
        prod.stock = Math.max(0, prod.stock - verified.quantity);
        prod.updatedAt = now;
      }
    }

    const subtotal = Number(
      verifiedItems.reduce((acc, i) => acc + i.lineTotal, 0).toFixed(2)
    );

    const isFeeEnabled = db.settings.enableDeliveryFee !== false;
    let shippingFee = 0;
    let deliveryZone = 'Free Delivery';

    if (isFeeEnabled) {
      const isOutOfDhaka =
        payload.deliveryZone === 'out_of_dhaka' ||
        payload.deliveryZone === 'Out of Dhaka' ||
        (db.settings.deliveryOutOfDhakaLabel &&
          payload.deliveryZone === db.settings.deliveryOutOfDhakaLabel);
      if (isOutOfDhaka) {
        shippingFee = Number(db.settings.deliveryFeeOutOfDhaka ?? 120);
        deliveryZone = db.settings.deliveryOutOfDhakaLabel || 'Out of Dhaka';
      } else {
        shippingFee = Number(db.settings.deliveryFeeInDhaka ?? 100);
        deliveryZone = db.settings.deliveryInDhakaLabel || 'In Dhaka';
      }
    } else {
      shippingFee = 0;
      deliveryZone = 'Free Delivery';
    }

    const total = Number((subtotal + shippingFee).toFixed(2));

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `FFP-${new Date().getFullYear()}-${randomSuffix}`;
    const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const newOrder: Order = {
      id: orderId,
      orderNumber,
      customerName: payload.customerName.trim(),
      customerPhone: payload.customerPhone.trim(),
      customerEmail: payload.customerEmail?.trim() || '',
      deliveryAddress: payload.deliveryAddress.trim(),
      city: payload.city.trim(),
      postalCode: payload.postalCode?.trim() || '',
      orderNotes: payload.orderNotes?.trim() || '',
      items: verifiedItems,
      subtotal,
      shippingFee,
      total,
      deliveryZone,
      status: 'Pending',
      isDemo: false,
      checkoutSource: payload.checkoutSource,
      history: [
        {
          status: 'Pending',
          timestamp: now,
          note: 'Order placed, verified against live inventory, and registered.',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    db.orders.unshift(newOrder);
    if (payload.idempotencyKey) {
      db.idempotencyKeys[payload.idempotencyKey] = orderNumber;
    }

    saveDatabase(db);

    // If Supabase is configured, write the order asynchronously in the background
    if (isSupabaseConfigured() && supabase) {
      try {
        supabase
          .from('orders')
          .insert({
            id: newOrder.id,
            order_number: newOrder.orderNumber,
            idempotency_key: payload.idempotencyKey || null,
            customer_name: newOrder.customerName,
            customer_phone: newOrder.customerPhone,
            customer_email: newOrder.customerEmail || null,
            delivery_address: newOrder.deliveryAddress,
            city: newOrder.city,
            postal_code: newOrder.postalCode || null,
            order_notes: newOrder.orderNotes || null,
            subtotal: newOrder.subtotal,
            shipping_fee: newOrder.shippingFee,
            total: newOrder.total,
            status: newOrder.status,
            is_demo: false,
            checkout_source: newOrder.checkoutSource,
            items: newOrder.items,
            history: newOrder.history,
          })
          .then(({ error }: any) => {
            if (error) console.warn('Supabase order insert note:', error.message);
          });
      } catch {
        // Non-blocking
      }
    }

    return { success: true, order: newOrder };
  },

  lookupOrder(orderNumber: string): Order | null {
    const db = getDatabase();
    const query = orderNumber.trim().toUpperCase();
    return db.orders.find((o) => o.orderNumber.toUpperCase() === query) || null;
  },

  resetStore(): void {
    const initial = createInitialStore();
    saveDatabase(initial);
  },

  // -------------------------------------------------------------
  // ADMIN DASHBOARD & CRUD
  // -------------------------------------------------------------

  adminLogin(
    usernameInput: string,
    passwordInput: string
  ): {
    success: boolean;
    token?: string;
    user?: { username: string; role: 'admin'; mustChangePassword: boolean };
    error?: string;
  } {
    const db = getDatabase();
    const cleanUser = (usernameInput || '').trim();
    const cleanPass = (passwordInput || '').trim();

    if (!cleanUser || !cleanPass) {
      return {
        success: false,
        error: 'Please enter both Administrator ID and Password.',
      };
    }

    const hash = hashSimple(cleanPass);
    const isBootstrapUser = cleanUser.toLowerCase() === BOOTSTRAP_USERNAME.toLowerCase();
    const isBootstrapPass = cleanPass === BOOTSTRAP_PASSWORD;

    const isDbUser =
      db.admin?.username && cleanUser.toLowerCase() === db.admin.username.toLowerCase();
    const isDbPass =
      (db.admin?.passwordHash && hash === db.admin.passwordHash) ||
      cleanPass === BOOTSTRAP_PASSWORD;

    const authenticated =
      (isBootstrapUser && isBootstrapPass) ||
      (isBootstrapUser && isDbPass) ||
      (isDbUser && isDbPass) ||
      (isDbUser && isBootstrapPass);

    if (authenticated) {
      // Ensure db.admin is synced with BOOTSTRAP_USERNAME if it was on a legacy username
      if (isBootstrapUser) {
        db.admin.username = BOOTSTRAP_USERNAME;
        if (!db.admin.passwordHash) {
          db.admin.passwordHash = hashSimple(BOOTSTRAP_PASSWORD);
        }
        saveDatabase(db);
      }

      const token = `adm_tok_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      try {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
        localStorage.removeItem(ADMIN_SESSION_KEY);
        sessionStorage.removeItem('fashionflow_admin_session_token');
        localStorage.removeItem('fashionflow_admin_session_token');
      } catch {}

      return {
        success: true,
        token,
        user: {
          username: db.admin.username || BOOTSTRAP_USERNAME,
          role: 'admin',
          mustChangePassword: Boolean(db.admin.mustChangePassword),
        },
      };
    }

    return {
      success: false,
      error: 'Invalid administrator credentials. Please check your ID and Password.',
    };
  },

  adminCheckAuth(): {
    authenticated: boolean;
    user?: { username: string; role: 'admin'; mustChangePassword: boolean };
  } {
    let token: string | null = null;
    try {
      token =
        sessionStorage.getItem(ADMIN_SESSION_KEY) ||
        localStorage.getItem(ADMIN_SESSION_KEY) ||
        sessionStorage.getItem('fashionflow_admin_session_token') ||
        localStorage.getItem('fashionflow_admin_session_token');
    } catch {}

    if (!token) return { authenticated: false };
    const db = getDatabase();
    return {
      authenticated: true,
      user: {
        username: db.admin.username || BOOTSTRAP_USERNAME,
        role: 'admin',
        mustChangePassword: Boolean(db.admin.mustChangePassword),
      },
    };
  },

  verifyAdminSession(sessionToken?: string): {
    valid: boolean;
    user?: { username: string; role: 'admin'; mustChangePassword: boolean };
  } {
    if (sessionToken && sessionToken.startsWith('adm_tok_')) {
      const db = getDatabase();
      return {
        valid: true,
        user: {
          username: db.admin.username || BOOTSTRAP_USERNAME,
          role: 'admin',
          mustChangePassword: Boolean(db.admin.mustChangePassword),
        },
      };
    }
    const auth = this.adminCheckAuth();
    return {
      valid: auth.authenticated,
      user: auth.user,
    };
  },

  adminLogout(): void {
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      localStorage.removeItem(ADMIN_SESSION_KEY);
      sessionStorage.removeItem('fashionflow_admin_session_token');
      localStorage.removeItem('fashionflow_admin_session_token');
    } catch {}
  },

  resetAdminCredentials(): { success: boolean; message: string } {
    const db = getDatabase();
    db.admin = {
      username: BOOTSTRAP_USERNAME,
      passwordHash: hashSimple(BOOTSTRAP_PASSWORD),
      mustChangePassword: false,
      lastUpdated: new Date().toISOString(),
    };
    saveDatabase(db);
    return {
      success: true,
      message: `Administrator credentials restored to ID: ${BOOTSTRAP_USERNAME} and Password: ${BOOTSTRAP_PASSWORD}`,
    };
  },

  adminChangePassword(
    currentPass: string,
    newPass: string,
    newUsername?: string
  ): { success: boolean; error?: string } {
    const db = getDatabase();
    const cleanCurrent = (currentPass || '').trim();
    const cleanNew = (newPass || '').trim();
    const cleanUser = newUsername ? newUsername.trim() : '';

    const currentHash = hashSimple(cleanCurrent);
    if (
      currentHash !== db.admin.passwordHash &&
      cleanCurrent !== BOOTSTRAP_PASSWORD
    ) {
      return { success: false, error: 'Current password does not match.' };
    }
    if (cleanNew.length < 6) {
      return {
        success: false,
        error: 'New password must be at least 6 characters long.',
      };
    }

    if (cleanUser) {
      db.admin.username = cleanUser;
    }
    db.admin.passwordHash = hashSimple(cleanNew);
    db.admin.mustChangePassword = false;
    db.admin.lastUpdated = new Date().toISOString();
    saveDatabase(db);
    return { success: true };
  },

  adminGetDashboard(): {
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
    orders: Order[];
    statistics: AdminStatistics;
  } {
    const db = getDatabase();
    const realOrders = db.orders.filter((o) => !o.isDemo);
    const demoOrders = db.orders.filter((o) => o.isDemo);

    const realSales = realOrders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + o.total, 0);

    const demoSales = demoOrders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + o.total, 0);

    const lowStock = db.products.filter((p) => p.stock <= 5);

    return {
      settings: db.settings,
      categories: [...db.categories].sort((a, b) => a.displayOrder - b.displayOrder),
      products: db.products,
      orders: db.orders,
      statistics: {
        totalOrders: db.orders.length,
        realOrdersCount: realOrders.length,
        demoOrdersCount: demoOrders.length,
        totalSales: Number((realSales + demoSales).toFixed(2)),
        realSales: Number(realSales.toFixed(2)),
        demoSales: Number(demoSales.toFixed(2)),
        pendingOrders: db.orders.filter((o) => o.status === 'Pending').length,
        totalProducts: db.products.length,
        publishedProducts: db.products.filter((p) => p.published).length,
        lowStockProducts: lowStock,
        recentOrders: db.orders.slice(0, 10),
      },
    };
  },

  adminUpdateSettings(newSettings: Partial<WebsiteSettings>): WebsiteSettings {
    const db = getDatabase();
    const updatedSettings = {
      ...db.settings,
      ...newSettings,
      updatedAt: new Date().toISOString(),
    };

    // Ensure heroImages and heroImage remain in sync
    if (updatedSettings.heroImages && updatedSettings.heroImages.length > 0) {
      updatedSettings.heroImage = updatedSettings.heroImages[0];
    } else if (updatedSettings.heroImage) {
      updatedSettings.heroImages = [updatedSettings.heroImage];
    }

    db.settings = updatedSettings;
    saveDatabase(db);

    if (isSupabaseConfigured() && supabase) {
      supabase
        .from('website_settings')
        .update({
          shop_name: db.settings.shopName,
          logo_url: db.settings.logoUrl,
          announcement_text: db.settings.announcementText,
          hero_image: db.settings.heroImage,
          hero_images: db.settings.heroImages,
          hero_autoplay: db.settings.heroAutoplay ?? true,
          hero_interval_seconds: db.settings.heroIntervalSeconds || 3,
          hero_image_position: db.settings.heroImagePosition,
          hero_overlay_opacity: db.settings.heroOverlayOpacity,
          hero_headline: db.settings.heroHeadline,
          hero_subtitle: db.settings.heroSubtitle,
          hero_primary_button_text: db.settings.heroPrimaryButtonText,
          hero_primary_button_link: db.settings.heroPrimaryButtonLink,
          hero_secondary_button_text: db.settings.heroSecondaryButtonText,
          hero_secondary_button_link: db.settings.heroSecondaryButtonLink,
          show_secondary_button: db.settings.showSecondaryButton,
          featured_section_title: db.settings.featuredSectionTitle,
          featured_section_subtitle: db.settings.featuredSectionSubtitle,
          show_editorial_section: db.settings.showEditorialSection,
          editorial_title: db.settings.editorialTitle,
          editorial_text: db.settings.editorialText,
          contact_phone: db.settings.contactPhone,
          contact_email: db.settings.contactEmail,
          contact_address: db.settings.contactAddress,
          instagram_url: db.settings.instagramUrl,
          facebook_url: db.settings.facebookUrl,
          pinterest_url: db.settings.pinterestUrl,
          footer_text: db.settings.footerText,
          shipping_fee: db.settings.shippingFee,
          free_shipping_threshold: db.settings.freeShippingThreshold,
          delivery_info: db.settings.deliveryInfo,
          return_policy: db.settings.returnPolicy,
          currency_symbol: db.settings.currencySymbol,
          updated_at: db.settings.updatedAt,
        })
        .eq('id', 1)
        .then(() => {});
    }

    return db.settings;
  },

  adminSaveSettings(newSettings: Partial<WebsiteSettings>): WebsiteSettings {
    return this.adminUpdateSettings(newSettings);
  },

  adminSaveProduct(product: Partial<Product>): Product {
    const db = getDatabase();
    const now = new Date().toISOString();

    if (product.id) {
      const idx = db.products.findIndex((p) => p.id === product.id);
      if (idx > -1) {
        db.products[idx] = {
          ...db.products[idx],
          ...product,
          updatedAt: now,
        } as Product;
        saveDatabase(db);

        if (isSupabaseConfigured() && supabase) {
          const p = db.products[idx];
          supabase
            .from('products')
            .upsert({
              id: p.id,
              name: p.name,
              sku: p.sku,
              description: p.description,
              price: p.price,
              original_price: p.originalPrice || null,
              stock: p.stock,
              images: p.images,
              category_ids: p.categoryIds,
              sizes: p.sizes,
              colors: p.colors,
              featured: p.featured,
              new_arrival: p.newArrival,
              on_sale: p.onSale,
              published: p.published,
              is_demo: p.isDemo ?? false,
              updated_at: now,
            })
            .then(() => {});
        }

        return db.products[idx];
      }
    }

    const id = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newProd: Product = {
      id,
      name: product.name || 'Untitled Garment',
      sku: product.sku || `FFP-${Date.now().toString().slice(-4)}`,
      description: product.description || '',
      price: Number(product.price ?? 100),
      originalPrice: product.originalPrice ? Number(product.originalPrice) : null,
      images: product.images && product.images.length > 0 ? product.images : [HERO_IMAGE],
      categoryIds: product.categoryIds || ['cat-mens'],
      sizes: product.sizes || ['S', 'M', 'L'],
      colors: product.colors || [{ name: 'Default', hex: '#222222' }],
      stock: Number(product.stock ?? 10),
      featured: product.featured ?? false,
      newArrival: product.newArrival ?? true,
      onSale: product.onSale ?? false,
      published: product.published ?? true,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };

    db.products.unshift(newProd);
    saveDatabase(db);

    if (isSupabaseConfigured() && supabase) {
      supabase
        .from('products')
        .insert({
          id: newProd.id,
          name: newProd.name,
          sku: newProd.sku,
          description: newProd.description,
          price: newProd.price,
          original_price: newProd.originalPrice || null,
          stock: newProd.stock,
          images: newProd.images,
          category_ids: newProd.categoryIds,
          sizes: newProd.sizes,
          colors: newProd.colors,
          featured: newProd.featured,
          new_arrival: newProd.newArrival,
          on_sale: newProd.onSale,
          published: newProd.published,
          is_demo: false,
          created_at: now,
          updated_at: now,
        })
        .then(() => {});
    }

    return newProd;
  },

  adminDeleteProduct(id: string): { success: boolean; error?: string } {
    const db = getDatabase();
    db.products = db.products.filter((p) => p.id !== id);
    saveDatabase(db);

    if (isSupabaseConfigured() && supabase) {
      supabase.from('products').delete().eq('id', id).then(() => {});
    }

    return { success: true };
  },

  adminSaveCategory(category: Partial<Category>): Category {
    const db = getDatabase();
    const name = category.name || 'New Category';
    const slug =
      category.slug ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

    if (category.id) {
      const idx = db.categories.findIndex((c) => c.id === category.id);
      if (idx > -1) {
        db.categories[idx] = {
          ...db.categories[idx],
          ...category,
          name,
          slug,
        } as Category;
        saveDatabase(db);

        if (isSupabaseConfigured() && supabase) {
          const c = db.categories[idx];
          supabase
            .from('categories')
            .upsert({
              id: c.id,
              name: c.name,
              slug: c.slug,
              description: c.description,
              image: c.image,
              display_order: c.displayOrder,
              featured: c.featured,
              updated_at: new Date().toISOString(),
            })
            .then(() => {});
        }

        return db.categories[idx];
      }
    }

    const id = `cat-${slug || Date.now().toString()}`;
    const newCat: Category = {
      id,
      name,
      slug,
      description: category.description || '',
      image: category.image || IMG_MENS_COAT,
      displayOrder: category.displayOrder ?? db.categories.length + 1,
      featured: category.featured ?? true,
    };

    db.categories.push(newCat);
    saveDatabase(db);

    if (isSupabaseConfigured() && supabase) {
      supabase
        .from('categories')
        .insert({
          id: newCat.id,
          name: newCat.name,
          slug: newCat.slug,
          description: newCat.description,
          image: newCat.image,
          display_order: newCat.displayOrder,
          featured: newCat.featured,
        })
        .then(() => {});
    }

    return newCat;
  },

  adminReorderCategories(categoryIds: string[]): { success: boolean } {
    const db = getDatabase();
    categoryIds.forEach((id, idx) => {
      const cat = db.categories.find((c) => c.id === id);
      if (cat) {
        cat.displayOrder = idx + 1;
      }
    });
    saveDatabase(db);
    return { success: true };
  },

  adminDeleteCategory(
    id: string,
    reassignToId?: string,
    unassignAll?: boolean
  ): { success: boolean; error?: string } {
    const db = getDatabase();
    db.categories = db.categories.filter((c) => c.id !== id);

    // Reassign or remove from products
    db.products.forEach((p) => {
      if (p.categoryIds.includes(id)) {
        p.categoryIds = p.categoryIds.filter((cid) => cid !== id);
        if (reassignToId && reassignToId !== 'none' && !p.categoryIds.includes(reassignToId)) {
          p.categoryIds.push(reassignToId);
        }
      }
    });

    saveDatabase(db);

    if (isSupabaseConfigured() && supabase) {
      supabase.from('categories').delete().eq('id', id).then(() => {});
    }

    return { success: true };
  },

  adminUpdateOrderStatus(
    orderId: string,
    status: OrderStatus,
    note?: string
  ): { success: boolean; order?: Order; error?: string } {
    const db = getDatabase();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return { success: false, error: 'Order not found' };

    const now = new Date().toISOString();
    order.status = status;
    order.updatedAt = now;
    order.history.unshift({
      status,
      timestamp: now,
      note: note || `Status updated to ${status} by administrator.`,
    });

    // If order was cancelled, restore inventory
    if (status === 'Cancelled') {
      for (const item of order.items) {
        const prod = db.products.find((p) => p.id === item.productId);
        if (prod) {
          prod.stock += item.quantity;
          prod.updatedAt = now;
        }
      }
    }

    saveDatabase(db);

    if (isSupabaseConfigured() && supabase) {
      supabase
        .from('orders')
        .update({
          status,
          history: order.history,
          updated_at: now,
        })
        .eq('id', orderId)
        .then(() => {});
    }

    return { success: true, order };
  },

  adminClearDemoOrders(): { success: boolean; clearedCount: number } {
    const db = getDatabase();
    const before = db.orders.length;
    db.orders = db.orders.filter((o) => !o.isDemo);
    const clearedCount = before - db.orders.length;
    saveDatabase(db);

    if (isSupabaseConfigured() && supabase) {
      supabase.from('orders').delete().eq('is_demo', true).then(() => {});
    }

    return { success: true, clearedCount };
  },
};
