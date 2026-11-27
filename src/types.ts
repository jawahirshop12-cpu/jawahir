export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  displayOrder: number;
  featured: boolean;
}

export interface ProductColor {
  name: string;
  hex: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  description: string;
  price: number;
  originalPrice?: number | null;
  images: string[];
  categoryIds: string[];
  sizes: string[];
  colors: ProductColor[];
  stock: number;
  featured: boolean;
  newArrival: boolean;
  onSale: boolean;
  published: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export interface OrderItem {
  productId: string;
  productName: string;
  sku: string;
  image: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderHistoryEntry {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deliveryAddress: string;
  city: string;
  postalCode?: string;
  orderNotes?: string;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  total: number;
  status: OrderStatus;
  deliveryZone?: string;
  isDemo?: boolean;
  checkoutSource: 'buy_now' | 'cart';
  history: OrderHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface WebsiteSettings {
  shopName: string;
  logoUrl: string;
  announcementText: string;
  heroImage: string;
  heroImages?: string[];
  heroAutoplay?: boolean;
  heroIntervalSeconds?: number;
  heroImagePosition: 'center' | 'top' | 'bottom' | 'left' | 'right';
  heroOverlayOpacity: number;
  heroHeadline: string;
  heroSubtitle: string;
  heroPrimaryButtonText: string;
  heroPrimaryButtonLink: string;
  heroSecondaryButtonText: string;
  heroSecondaryButtonLink: string;
  showSecondaryButton: boolean;
  featuredSectionTitle: string;
  featuredSectionSubtitle: string;
  showEditorialSection: boolean;
  editorialTitle: string;
  editorialText: string;
  contactPhone: string;
  contactEmail: string;
  contactAddress: string;
  instagramUrl: string;
  facebookUrl: string;
  pinterestUrl: string;
  footerText: string;
  shippingFee: number;
  freeShippingThreshold: number;
  enableDeliveryFee?: boolean;
  deliveryFeeInDhaka?: number;
  deliveryFeeOutOfDhaka?: number;
  deliveryInDhakaLabel?: string;
  deliveryOutOfDhakaLabel?: string;
  deliveryInfo: string;
  returnPolicy: string;
  currencySymbol: string;
  updatedAt: string;
}

export interface AdminStatistics {
  totalOrders: number;
  realOrdersCount: number;
  demoOrdersCount: number;
  totalSales: number;
  realSales: number;
  demoSales: number;
  pendingOrders: number;
  totalProducts: number;
  publishedProducts: number;
  lowStockProducts: Product[];
  recentOrders: Order[];
}

export interface CartItem {
  productId: string;
  size: string;
  color: string;
  quantity: number;
}
