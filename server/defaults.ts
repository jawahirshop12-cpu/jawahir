import type {
  Category,
  Order,
  OrderStatus,
  Product,
  WebsiteSettings,
} from '../src/types';

export interface StoredDatabase {
  admin: {
    username: string;
    passwordHash: string;
    mustChangePassword: boolean;
    lastUpdated: string;
  } | null;
  settings: WebsiteSettings;
  categories: Category[];
  products: Product[];
  orders: Order[];
  idempotencyKeys: Record<string, string>;
}

export const HERO_IMAGE = '/hero_fashion_atelier_1791716726410.jpg';
export const DEFAULT_HERO_IMAGES: string[] = [
  '/hero_fashion_atelier_1791716726410.jpg',
  'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=80',
];
export const IMG_MENS_COAT = '/product_mens_coat_1791716739580.jpg';
export const IMG_WOMENS_DRESS = '/product_womens_dress_1791716750475.jpg';
export const IMG_TSHIRT = '/product_tshirt_apparel_1791716763573.jpg';
export const IMG_ACCESSORIES = '/product_shoes_accessories_1791716776513.jpg';

export function normalizeImageUrl(url: string | null | undefined): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/images/')) {
    return '/' + trimmed.slice('/src/assets/images/'.length);
  }
  if (trimmed.startsWith('./assets/images/')) {
    return '/' + trimmed.slice('./assets/images/'.length);
  }
  if (trimmed.startsWith('../')) {
    const base = trimmed.slice(3);
    if (!base.includes('/')) {
      return '/' + base;
    }
  }
  return trimmed;
}

export function sanitizeLinkUrl(url: string | null | undefined, fallback = ''): string {
  if (!url || typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate =
    !hasExplicitScheme &&
    !trimmed.includes(' ') &&
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}([/?#].*)?$/.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return candidate;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function sanitizeImageUrl(url: string | null | undefined, fallback = ''): string {
  const normalized = normalizeImageUrl(url);
  if (!normalized) return fallback;
  if (normalized.startsWith('/') && !normalized.startsWith('//')) {
    return normalized;
  }
  if (/^data:image\/(jpeg|jpg|png|webp|avif);base64,[a-zA-Z0-9+/=]+$/i.test(normalized)) {
    return normalized;
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return normalized;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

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
      deliveryZone: 'In Dhaka',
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
    admin: null,
    settings,
    categories,
    products,
    orders,
    idempotencyKeys: {},
  };
}

export function mapSupabaseSettingsRow(row: any): WebsiteSettings {
  const heroImgsRaw = Array.isArray(row.hero_images)
    ? row.hero_images.map((u: string) => normalizeImageUrl(u)).filter(Boolean)
    : [];
  const heroImg = normalizeImageUrl(row.hero_image) || heroImgsRaw[0] || HERO_IMAGE;
  const heroImages = heroImgsRaw.length > 0 ? heroImgsRaw : [heroImg];

  return {
    shopName: row.shop_name || 'FASHIONFLOW PRO',
    logoUrl: normalizeImageUrl(row.logo_url) || '',
    announcementText: row.announcement_text || '',
    heroImage: heroImg,
    heroImages,
    heroAutoplay: row.hero_autoplay ?? true,
    heroIntervalSeconds: Number(row.hero_interval_seconds) || 3,
    heroImagePosition: row.hero_image_position || 'center',
    heroOverlayOpacity: Number(row.hero_overlay_opacity) || 40,
    heroHeadline: row.hero_headline || 'Architectural Silhouettes & Natural Fibers',
    heroSubtitle: row.hero_subtitle || '',
    heroPrimaryButtonText: row.hero_primary_button_text || 'Shop Collection',
    heroPrimaryButtonLink: row.hero_primary_button_link || '#shop',
    heroSecondaryButtonText: row.hero_secondary_button_text || 'Explore Lookbook',
    heroSecondaryButtonLink: row.hero_secondary_button_link || '#craftsmanship',
    showSecondaryButton: row.show_secondary_button ?? true,
    featuredSectionTitle: row.featured_section_title || 'Curated Wardrobe & Collections',
    featuredSectionSubtitle: row.featured_section_subtitle || '',
    showEditorialSection: row.show_editorial_section ?? true,
    editorialTitle: row.editorial_title || '',
    editorialText: row.editorial_text || '',
    contactPhone: row.contact_phone || '',
    contactEmail: row.contact_email || '',
    contactAddress: row.contact_address || '',
    instagramUrl: row.instagram_url || '',
    facebookUrl: row.facebook_url || '',
    pinterestUrl: row.pinterest_url || '',
    footerText: row.footer_text || '',
    shippingFee: Number(row.shipping_fee) || 0,
    freeShippingThreshold: Number(row.free_shipping_threshold ?? 0),
    enableDeliveryFee: row.enable_delivery_fee ?? true,
    deliveryFeeInDhaka: Number(row.delivery_fee_in_dhaka ?? 100),
    deliveryFeeOutOfDhaka: Number(row.delivery_fee_out_of_dhaka ?? 120),
    deliveryInDhakaLabel: row.delivery_in_dhaka_label || 'In Dhaka',
    deliveryOutOfDhakaLabel: row.delivery_out_of_dhaka_label || 'Out of Dhaka',
    deliveryInfo: row.delivery_info || '',
    returnPolicy: row.return_policy || '',
    currencySymbol: row.currency_symbol || '$',
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export function mapSupabaseCategoryRow(row: any): Category {
  return {
    id: String(row.id),
    name: row.name || '',
    slug: row.slug || String(row.name || row.id).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    description: row.description || '',
    image: normalizeImageUrl(row.image) || IMG_MENS_COAT,
    displayOrder: Number(row.display_order) || 0,
    featured: row.featured ?? true,
  };
}

export function mapSupabaseProductRow(row: any): Product {
  const images = Array.isArray(row.images)
    ? row.images.map((u: string) => normalizeImageUrl(u)).filter(Boolean)
    : [];
  return {
    id: String(row.id),
    name: row.name || '',
    sku: row.sku || `FFP-${row.id}`,
    description: row.description || '',
    price: Number(row.price ?? 0),
    originalPrice: row.original_price != null ? Number(row.original_price) : null,
    stock: Number(row.stock ?? 0),
    images: images.length > 0 ? images : [HERO_IMAGE],
    categoryIds: Array.isArray(row.category_ids) ? row.category_ids.map(String) : [],
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    colors: Array.isArray(row.colors) ? row.colors : [],
    featured: row.featured ?? false,
    newArrival: row.new_arrival ?? false,
    onSale: row.on_sale ?? false,
    published: row.published ?? true,
    isDemo: row.is_demo ?? false,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export function mapSupabaseOrderRow(row: any): Order {
  const items = Array.isArray(row.items)
    ? row.items.map((it: any) => ({
        ...it,
        image: normalizeImageUrl(it.image) || HERO_IMAGE,
      }))
    : [];
  return {
    id: String(row.id),
    orderNumber: row.order_number || `FFP-${row.id}`,
    customerName: row.customer_name || '',
    customerPhone: row.customer_phone || '',
    customerEmail: row.customer_email || '',
    deliveryAddress: row.delivery_address || '',
    city: row.city || '',
    postalCode: row.postal_code || '',
    orderNotes: row.order_notes || '',
    items,
    subtotal: Number(row.subtotal ?? 0),
    shippingFee: Number(row.shipping_fee ?? 0),
    total: Number(row.total ?? 0),
    deliveryZone: row.delivery_zone || undefined,
    status: (row.status || 'Pending') as OrderStatus,
    isDemo: row.is_demo ?? false,
    checkoutSource: row.checkout_source || 'buy_now',
    history: Array.isArray(row.history) ? row.history : [],
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export function buildSettingsDbPayload(s: WebsiteSettings): Record<string, unknown> {
  const heroImgs =
    Array.isArray(s.heroImages) && s.heroImages.length > 0
      ? s.heroImages.map((u) => sanitizeImageUrl(u)).filter(Boolean)
      : s.heroImage
      ? [sanitizeImageUrl(s.heroImage)].filter(Boolean)
      : [HERO_IMAGE];

  const primaryHero = heroImgs[0] || sanitizeImageUrl(s.heroImage, HERO_IMAGE) || HERO_IMAGE;

  return {
    id: 1,
    shop_name: String(s.shopName || 'FASHIONFLOW PRO').trim(),
    logo_url: sanitizeImageUrl(s.logoUrl, ''),
    announcement_text: String(s.announcementText || ''),
    hero_image: primaryHero,
    hero_images: heroImgs,
    hero_autoplay: s.heroAutoplay !== false,
    hero_interval_seconds: Math.max(1, Math.min(30, Number(s.heroIntervalSeconds) || 3)),
    hero_image_position: ['center', 'top', 'bottom', 'left', 'right'].includes(s.heroImagePosition)
      ? s.heroImagePosition
      : 'center',
    hero_overlay_opacity: Math.max(10, Math.min(90, Number(s.heroOverlayOpacity) || 40)),
    hero_headline: String(s.heroHeadline || ''),
    hero_subtitle: String(s.heroSubtitle || ''),
    hero_primary_button_text: String(s.heroPrimaryButtonText || 'Shop Collection'),
    hero_primary_button_link: sanitizeLinkUrl(s.heroPrimaryButtonLink, '#shop'),
    hero_secondary_button_text: String(s.heroSecondaryButtonText || 'Explore Lookbook'),
    hero_secondary_button_link: sanitizeLinkUrl(s.heroSecondaryButtonLink, '#craftsmanship'),
    show_secondary_button: Boolean(s.showSecondaryButton),
    featured_section_title: String(s.featuredSectionTitle || ''),
    featured_section_subtitle: String(s.featuredSectionSubtitle || ''),
    show_editorial_section: Boolean(s.showEditorialSection),
    editorial_title: String(s.editorialTitle || ''),
    editorial_text: String(s.editorialText || ''),
    contact_phone: String(s.contactPhone || ''),
    contact_email: String(s.contactEmail || ''),
    contact_address: String(s.contactAddress || ''),
    instagram_url: sanitizeLinkUrl(s.instagramUrl, ''),
    facebook_url: sanitizeLinkUrl(s.facebookUrl, ''),
    pinterest_url: sanitizeLinkUrl(s.pinterestUrl, ''),
    footer_text: String(s.footerText || ''),
    shipping_fee: Math.max(0, Number(s.shippingFee) || 0),
    free_shipping_threshold: Math.max(0, Number(s.freeShippingThreshold) || 0),
    enable_delivery_fee: s.enableDeliveryFee !== false,
    delivery_fee_in_dhaka: Math.max(0, Number(s.deliveryFeeInDhaka ?? 100)),
    delivery_fee_out_of_dhaka: Math.max(0, Number(s.deliveryFeeOutOfDhaka ?? 120)),
    delivery_in_dhaka_label: String(s.deliveryInDhakaLabel || 'In Dhaka'),
    delivery_out_of_dhaka_label: String(s.deliveryOutOfDhakaLabel || 'Out of Dhaka'),
    delivery_info: String(s.deliveryInfo || ''),
    return_policy: String(s.returnPolicy || ''),
    currency_symbol: String(s.currencySymbol || '$'),
    updated_at: new Date().toISOString(),
  };
}

export function buildProductDbPayload(p: Product, omitId = false): Record<string, unknown> {
  const safeImages = (Array.isArray(p.images) ? p.images : [])
    .map((u) => sanitizeImageUrl(u))
    .filter(Boolean);

  const payload: Record<string, unknown> = {
    name: p.name.trim(),
    sku: p.sku.trim(),
    description: p.description || '',
    price: Math.max(0, Number(p.price) || 0),
    original_price:
      p.originalPrice != null && Number(p.originalPrice) >= Number(p.price)
        ? Number(p.originalPrice)
        : null,
    stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
    images: safeImages.length > 0 ? safeImages : [HERO_IMAGE],
    category_ids: Array.isArray(p.categoryIds) ? p.categoryIds.map(String) : [],
    sizes: Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes : ['Standard'],
    colors: Array.isArray(p.colors) ? p.colors : [],
    featured: Boolean(p.featured),
    new_arrival: Boolean(p.newArrival),
    on_sale: Boolean(p.onSale),
    published: Boolean(p.published),
    is_demo: Boolean(p.isDemo),
    created_at: p.createdAt || new Date().toISOString(),
    updated_at: p.updatedAt || new Date().toISOString(),
  };

  if (!omitId && p.id) {
    payload.id = p.id;
  }
  return payload;
}

export function buildCategoryDbPayload(c: Category, omitId = false): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: c.name.trim(),
    slug: c.slug.trim(),
    description: c.description || '',
    image: sanitizeImageUrl(c.image, IMG_MENS_COAT) || IMG_MENS_COAT,
    display_order: Number(c.displayOrder) || 0,
    featured: Boolean(c.featured),
    updated_at: new Date().toISOString(),
  };
  if (!omitId && c.id) {
    payload.id = c.id;
  }
  return payload;
}

export function computeDeliveryFee(
  settings: WebsiteSettings,
  selectedDeliveryZone?: string
): { shippingFee: number; deliveryZone: string; isDeliveryFeeEnabled: boolean } {
  const isFeeEnabled = settings.enableDeliveryFee !== false;
  if (!isFeeEnabled) {
    return { shippingFee: 0, deliveryZone: 'Free Delivery', isDeliveryFeeEnabled: false };
  }

  const isOutOfDhaka =
    selectedDeliveryZone === 'out_of_dhaka' ||
    selectedDeliveryZone === 'Out of Dhaka' ||
    (Boolean(settings.deliveryOutOfDhakaLabel) &&
      selectedDeliveryZone === settings.deliveryOutOfDhakaLabel);

  if (isOutOfDhaka) {
    return {
      shippingFee: Number(settings.deliveryFeeOutOfDhaka ?? 120),
      deliveryZone: settings.deliveryOutOfDhakaLabel || 'Out of Dhaka',
      isDeliveryFeeEnabled: true,
    };
  }

  return {
    shippingFee: Number(settings.deliveryFeeInDhaka ?? 100),
    deliveryZone: settings.deliveryInDhakaLabel || 'In Dhaka',
    isDeliveryFeeEnabled: true,
  };
}

export function validateCartAgainstCatalog(
  items: { productId: string; size?: string; color?: string; quantity: number }[],
  products: Product[],
  settings: WebsiteSettings,
  selectedDeliveryZone?: string
) {
  const validatedItems: {
    productId: string;
    productName: string;
    sku: string;
    image: string;
    size: string;
    color: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[] = [];
  const errors: string[] = [];
  const { shippingFee, deliveryZone, isDeliveryFeeEnabled } = computeDeliveryFee(
    settings,
    selectedDeliveryZone
  );

  if (!Array.isArray(items) || items.length === 0) {
    return {
      valid: false,
      errors: ['No garments selected for checkout.'],
      items: validatedItems,
      subtotal: 0,
      shippingFee,
      total: shippingFee,
      freeShippingThreshold: settings.freeShippingThreshold,
      currencySymbol: settings.currencySymbol,
      deliveryZone,
      isDeliveryFeeEnabled,
    };
  }

  for (const item of items) {
    const prod = products.find((p) => p.id === item.productId && p.published);
    if (!prod) {
      errors.push(`A selected item (${item.productId}) is no longer available.`);
      continue;
    }

    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    if (prod.stock <= 0) {
      errors.push(`"${prod.name}" is currently sold out.`);
      continue;
    }
    if (qty > prod.stock) {
      errors.push(`Only ${prod.stock} unit(s) of "${prod.name}" remain in inventory.`);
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
      image: normalizeImageUrl(prod.images[0]) || HERO_IMAGE,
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
    freeShippingThreshold: settings.freeShippingThreshold,
    currencySymbol: settings.currencySymbol,
    deliveryZone,
    isDeliveryFeeEnabled,
  };
}

export function maskCustomerName(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Customer';
  return parts
    .map((part) => {
      if (part.length <= 1) return '*';
      if (part.length === 2) return `${part[0]}*`;
      return `${part[0]}${'*'.repeat(Math.min(4, part.length - 2))}${part[part.length - 1]}`;
    })
    .join(' ');
}

export function computeStatistics(products: Product[], orders: Order[]) {
  const realOrders = orders.filter((o) => !o.isDemo);
  const demoOrders = orders.filter((o) => o.isDemo);

  const realSales = realOrders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + o.total, 0);

  const demoSales = demoOrders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + o.total, 0);

  const lowStock = products.filter((p) => p.stock <= 5);

  return {
    totalOrders: orders.length,
    realOrdersCount: realOrders.length,
    demoOrdersCount: demoOrders.length,
    totalSales: Number((realSales + demoSales).toFixed(2)),
    realSales: Number(realSales.toFixed(2)),
    demoSales: Number(demoSales.toFixed(2)),
    pendingOrders: orders.filter((o) => o.status === 'Pending').length,
    totalProducts: products.length,
    publishedProducts: products.filter((p) => p.published).length,
    lowStockProducts: lowStock,
    recentOrders: orders.slice(0, 10),
  };
}
