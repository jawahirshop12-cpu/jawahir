import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type {
  WebsiteSettings,
  Category,
  Product,
  Order,
  OrderItem,
  OrderStatus,
  CartItem,
} from '../types';

const getEnvVar = (key: string): string => {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
      return import.meta.env[key];
    }
  } catch {}
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
      return process.env[key] as string;
    }
  } catch {}
  return '';
};

const supabaseUrl = getEnvVar('VITE_SUPABASE_URL').trim();
const supabaseAnonKey = getEnvVar('VITE_SUPABASE_ANON_KEY').trim();

// Detect if real Supabase environment variables have been supplied
export const isSupabaseConfigured = (): boolean => {
  if (!supabaseUrl || !supabaseAnonKey) return false;
  if (
    supabaseUrl.includes('your-project') ||
    supabaseUrl.includes('placeholder') ||
    supabaseAnonKey.includes('placeholder') ||
    supabaseAnonKey.length < 20
  ) {
    return false;
  }
  try {
    const parsed = new URL(supabaseUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/**
 * Live test of Supabase connection and tables
 */
export async function testSupabaseConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  message: string;
  hasTables: boolean;
}> {
  const start = performance.now();
  if (!isSupabaseConfigured() || !supabase) {
    return {
      connected: false,
      latencyMs: 0,
      message: 'Supabase URL or Anon Key is missing or contains placeholder values.',
      hasTables: false,
    };
  }

  try {
    // Try to query products or settings table
    const { data, error } = await supabase
      .from('website_settings')
      .select('shop_name')
      .limit(1);

    const latencyMs = Math.round(performance.now() - start);

    if (error) {
      if (error.code === '42P01') {
        // Table doesn't exist
        return {
          connected: true,
          latencyMs,
          message:
            'Connected to Supabase project, but database tables are not yet created. Run the SQL migration script from the Supabase tab in the Admin Console.',
          hasTables: false,
        };
      }
      return {
        connected: false,
        latencyMs,
        message: `Supabase error: ${error.message} (${error.code})`,
        hasTables: false,
      };
    }

    return {
      connected: true,
      latencyMs,
      message: `Connected successfully to Supabase! Latency: ${latencyMs}ms.`,
      hasTables: true,
    };
  } catch (err: any) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      connected: false,
      latencyMs,
      message: `Connection failed: ${err?.message || 'Network error'}`,
      hasTables: false,
    };
  }
}

/**
 * Storage upload helper for product, category, and hero images
 */
export async function uploadToSupabaseStorage(
  file: File,
  folder = 'uploads'
): Promise<string | null> {
  if (!supabase) return null;

  try {
    const fileExt = file.name.split('.').pop() || 'jpg';
    const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
      .from('fashion-assets')
      .upload(fileName, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type,
      });

    if (uploadError) {
      console.warn('Supabase storage upload error:', uploadError.message);
      return null;
    }

    const { data } = supabase.storage.from('fashion-assets').getPublicUrl(fileName);
    return data?.publicUrl || null;
  } catch (err) {
    console.error('Failed to upload image to Supabase storage:', err);
    return null;
  }
}

/**
 * Transform Supabase settings row to WebsiteSettings interface
 */
export function mapSupabaseSettings(row: any): WebsiteSettings {
  return {
    shopName: row.shop_name,
    logoUrl: row.logo_url || '',
    announcementText: row.announcement_text || '',
    heroImage: row.hero_image,
    heroImages:
      Array.isArray(row.hero_images) && row.hero_images.length > 0
        ? row.hero_images
        : row.hero_image
        ? [row.hero_image]
        : [],
    heroAutoplay: row.hero_autoplay ?? true,
    heroIntervalSeconds: Number(row.hero_interval_seconds) || 3,
    heroImagePosition: row.hero_image_position || 'center',
    heroOverlayOpacity: Number(row.hero_overlay_opacity) || 40,
    heroHeadline: row.hero_headline,
    heroSubtitle: row.hero_subtitle,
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
    freeShippingThreshold: Number(row.free_shipping_threshold) || 250,
    deliveryInfo: row.delivery_info || '',
    returnPolicy: row.return_policy || '',
    currencySymbol: row.currency_symbol || '$',
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

/**
 * Transform Supabase category row to Category interface
 */
export function mapSupabaseCategory(row: any): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description || '',
    image: row.image || '',
    displayOrder: Number(row.display_order) || 0,
    featured: row.featured ?? true,
  };
}

/**
 * Transform Supabase product row to Product interface
 */
export function mapSupabaseProduct(row: any): Product {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    description: row.description || '',
    price: Number(row.price),
    originalPrice: row.original_price ? Number(row.original_price) : null,
    stock: Number(row.stock),
    images: Array.isArray(row.images) ? row.images : [],
    categoryIds: Array.isArray(row.category_ids) ? row.category_ids : [],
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

/**
 * Transform Supabase order row to Order interface
 */
export function mapSupabaseOrder(row: any): Order {
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email || '',
    deliveryAddress: row.delivery_address,
    city: row.city,
    postalCode: row.postal_code || '',
    orderNotes: row.order_notes || '',
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal),
    shippingFee: Number(row.shipping_fee),
    total: Number(row.total),
    status: row.status as OrderStatus,
    isDemo: row.is_demo ?? false,
    checkoutSource: row.checkout_source || 'buy_now',
    history: Array.isArray(row.history) ? row.history : [],
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}
