import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ShoppingBag,
  Lock,
  Search,
  X,
  Trash2,
  ArrowRight,
  CheckCircle2,
  PackageSearch,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  Category,
  Product,
  WebsiteSettings,
  CartItem,
  Order,
  OrderStatus,
} from './types';
import { StoreService, INITIAL_EMPTY_SETTINGS, HERO_IMAGE, sanitizeHref } from './services/storeService';
import {
  ensureSupabaseClientAsync,
  fetchMyCustomerOrders,
  getCurrentCustomerProfile,
  signOutSupabaseAccount,
} from './lib/supabase';
import { ResilientImage } from './components/ResilientImage';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CheckoutPage } from './components/CheckoutPage';
import { AdminConsole } from './components/AdminConsole';

const CART_KEY = 'fashionflow_cart_items';
const RECENT_ORDERS_KEY = 'fashionflow_recent_orders';

interface RecentOrderSummary {
  orderNumber: string;
  total: number;
  itemCount: number;
  status?: OrderStatus;
  createdAt: string;
}

export default function App() {
  const [storeData, setStoreData] = useState<{
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
  }>({
    settings: INITIAL_EMPTY_SETTINGS,
    categories: [],
    products: [],
  });
  const [isLoadingStore, setIsLoadingStore] = useState(true);
  const [storeLoadError, setStoreLoadError] = useState<string | null>(null);

  // Current view: 'store' | 'checkout' | 'admin'
  const [viewMode, setViewMode] = useState<'store' | 'checkout' | 'admin'>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('admin') === '1') return 'admin';
    if (params.get('checkout') === '1' && params.get('productId')) {
      return 'checkout';
    }
    return 'store';
  });

  // Dedicated Checkout State
  const [checkoutItems, setCheckoutItems] = useState<CartItem[]>(() => {
    const params = new URLSearchParams(window.location.search);
    const prodId = params.get('productId');
    if (params.get('checkout') === '1' && prodId) {
      return [
        {
          productId: prodId,
          size: params.get('size') || '',
          color: params.get('color') || '',
          quantity: Math.max(1, Number(params.get('qty')) || 1),
        },
      ];
    }
    return [];
  });
  const [checkoutSource, setCheckoutSource] = useState<'buy_now' | 'cart'>('buy_now');

  // Storefront Filtering & Sorting
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<
    'featured' | 'newest' | 'price-asc' | 'price-desc'
  >('featured');

  // Product Details Modal
  const [detailModalState, setDetailModalState] = useState<{
    product: Product;
    size: string;
    color: string;
  } | null>(null);

  // Shopping Bag Drawer
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_ORDERS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  // Order Lookup & Customer Orders Modal
  const [orderLookupOpen, setOrderLookupOpen] = useState(false);
  const [orderModalTab, setOrderModalTab] = useState<'lookup' | 'account'>('lookup');
  const [lookupNumberInput, setLookupNumberInput] = useState('');
  const [lookupResult, setLookupResult] = useState<Order | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Optional Customer Auth inside Track Order modal (creates regular customer accounts only, never admin)
  const [customerEmailInput, setCustomerEmailInput] = useState('');
  const [customerPasswordInput, setCustomerPasswordInput] = useState('');
  const [customerAuthMode, setCustomerAuthMode] = useState<'signin' | 'signup'>('signin');
  const [customerSignedInEmail, setCustomerSignedInEmail] = useState<string | null>(null);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [customerAuthMessage, setCustomerAuthMessage] = useState<string | null>(null);
  const [customerAuthBusy, setCustomerAuthBusy] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(recentOrders));
    } catch {
      // ignore
    }
  }, [recentOrders]);

  const refreshStore = useCallback(async () => {
    try {
      setStoreLoadError(null);
      const data = await StoreService.getStorefrontAsync();
      const safeSettings: WebsiteSettings = {
        ...INITIAL_EMPTY_SETTINGS,
        ...(data?.settings || {}),
      };
      setStoreData({
        settings: safeSettings,
        categories: Array.isArray(data?.categories) ? data.categories : [],
        products: Array.isArray(data?.products) ? data.products : [],
      });
      if (safeSettings.shopName) {
        document.title = `${safeSettings.shopName} — Fashion Storefront`;
      }
    } catch (err: any) {
      setStoreLoadError(err?.message || 'Unable to load storefront catalog.');
    } finally {
      setIsLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    refreshStore();
  }, [refreshStore]);

  // Support browser Back/Forward navigation between store and checkout
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('admin') === '1') {
        setViewMode('admin');
      } else if (params.get('checkout') === '1') {
        const prodId = params.get('productId');
        if (prodId) {
          setCheckoutItems([
            {
              productId: prodId,
              size: params.get('size') || '',
              color: params.get('color') || '',
              quantity: Math.max(1, Number(params.get('qty')) || 1),
            },
          ]);
          setCheckoutSource('buy_now');
        }
        setViewMode('checkout');
      } else {
        setViewMode('store');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const settings = storeData?.settings || INITIAL_EMPTY_SETTINGS;
  const categories = Array.isArray(storeData?.categories) ? storeData.categories : [];
  const products = Array.isArray(storeData?.products) ? storeData.products : [];

  // Hero Carousel & 3-Second Repeating Slideshow State
  const heroImages = useMemo(() => {
    const imgs = settings?.heroImages;
    if (imgs && Array.isArray(imgs) && imgs.length > 0) {
      const valid = imgs.filter((img) => typeof img === 'string' && img.trim().length > 0);
      if (valid.length > 0) return valid;
    }
    if (settings?.heroImage) {
      return [settings.heroImage];
    }
    return [HERO_IMAGE];
  }, [settings?.heroImages, settings?.heroImage]);

  // Extended slides with clones at both ends for seamless infinite bidirectional navigation:
  // [LastSlideClone, ...realSlides, FirstSlideClone]
  const extendedHeroSlides = useMemo(() => {
    if (heroImages.length <= 1) return heroImages;
    return [
      heroImages[heroImages.length - 1],
      ...heroImages,
      heroImages[0],
    ];
  }, [heroImages]);

  // Start on real first slide (index 1 when multi-slide, or 0 when single slide)
  const [activeHeroIdx, setActiveHeroIdx] = useState(() => (heroImages.length > 1 ? 1 : 0));
  const [isHeroTransitioning, setIsHeroTransitioning] = useState(true);
  const heroInterval = settings.heroIntervalSeconds && settings.heroIntervalSeconds > 0 ? settings.heroIntervalSeconds : 3;
  const isHeroAutoplay = settings.heroAutoplay !== false;

  // Auto-advance hero image continuously from right to left every 3 seconds (or custom configured interval)
  useEffect(() => {
    if (heroImages.length <= 1 || !isHeroAutoplay) return;

    const timer = setInterval(() => {
      setIsHeroTransitioning(true);
      setActiveHeroIdx((prev) => prev + 1);
    }, heroInterval * 1000);

    return () => clearInterval(timer);
  }, [heroImages.length, isHeroAutoplay, heroInterval]);

  // Handle seamless infinite bidirectional transitions without gaps
  const handleHeroTransitionEnd = () => {
    if (heroImages.length <= 1) return;

    if (activeHeroIdx >= heroImages.length + 1) {
      // Reached cloned 1st slide at the end -> silently snap back to real 1st slide (index 1)
      setIsHeroTransitioning(false);
      setActiveHeroIdx(1);
    } else if (activeHeroIdx <= 0) {
      // Reached cloned last slide at the start -> silently snap back to real last slide (index heroImages.length)
      setIsHeroTransitioning(false);
      setActiveHeroIdx(heroImages.length);
    }
  };

  useEffect(() => {
    if (!isHeroTransitioning) {
      const frame = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsHeroTransitioning(true);
        });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isHeroTransitioning]);

  const handlePrevHero = () => {
    if (heroImages.length <= 1) return;
    setIsHeroTransitioning(true);
    setActiveHeroIdx((prev) => prev - 1);
  };

  const handleNextHero = () => {
    if (heroImages.length <= 1) return;
    setIsHeroTransitioning(true);
    setActiveHeroIdx((prev) => prev + 1);
  };

  const handleAddToCart = (
    product: Product,
    size: string,
    color: string,
    quantity: number
  ) => {
    const selectedSize = size || product.sizes[0] || 'Standard';
    const selectedColor = color || product.colors[0]?.name || 'Default';
    setCart((prev) => {
      const idx = prev.findIndex(
        (it) => it.productId === product.id && it.size === selectedSize && it.color === selectedColor
      );
      if (idx > -1) {
        const next = [...prev];
        const nextQty = Math.min(product.stock, next[idx].quantity + quantity);
        next[idx] = { ...next[idx], quantity: nextQty };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          size: selectedSize,
          color: selectedColor,
          quantity: Math.min(product.stock, quantity),
        },
      ];
    });
  };

  const handleBuyNow = (
    product: Product,
    size: string,
    color: string,
    quantity: number
  ) => {
    const selectedSize = size || product.sizes[0] || 'Standard';
    const selectedColor = color || product.colors[0]?.name || 'Default';
    const selectedQty = Math.max(1, quantity);

    const params = new URLSearchParams({
      checkout: '1',
      productId: product.id,
      size: selectedSize,
      color: selectedColor,
      qty: String(selectedQty),
    });
    const checkoutUrl = `${window.location.origin}${window.location.pathname}?${params.toString()}`;

    const item: CartItem = {
      productId: product.id,
      size: selectedSize,
      color: selectedColor,
      quantity: selectedQty,
    };

    // Close any open product detail modal
    setDetailModalState(null);
    setCheckoutItems([item]);
    setCheckoutSource('buy_now');

    // Smooth in-page navigation directly to the checkout page (not a new tab)
    setViewMode('checkout');
    window.history.pushState({ page: 'checkout' }, '', checkoutUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedCartCheckout = () => {
    if (cart.length === 0) return;
    setCheckoutItems([...cart]);
    setCheckoutSource('cart');
    setCartDrawerOpen(false);
    setViewMode('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runOrderLookup = useCallback(async (orderNum: string) => {
    const clean = orderNum.trim();
    if (!clean) return;
    setLookupNumberInput(clean);
    setLookupError(null);
    setLookupResult(null);
    setLookupLoading(true);
    try {
      const res = await StoreService.lookupOrderDetailedAsync(clean);
      if (res.error) {
        setLookupError('Unable to check order status right now. Please try again.');
      } else if (!res.order) {
        setLookupError('No order found matching that order reference.');
        setRecentOrders((prev) =>
          prev.filter((o) => o.orderNumber.toUpperCase() !== clean.toUpperCase())
        );
      } else {
        const order = res.order;
        setLookupResult(order);
        const itemCount = Array.isArray(order.items)
          ? order.items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0)
          : 1;
        setRecentOrders((prev) =>
          prev.map((o) =>
            o.orderNumber.toUpperCase() === order.orderNumber.toUpperCase()
              ? {
                  ...o,
                  total: Number(order.total ?? o.total),
                  itemCount,
                  status: order.status,
                  createdAt: order.createdAt || o.createdAt,
                }
              : o
          )
        );
      }
    } catch {
      setLookupError('Unable to check order status right now. Please try again.');
    } finally {
      setLookupLoading(false);
    }
  }, []);

  const handleLookupOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    await runOrderLookup(lookupNumberInput);
  };

  const refreshCustomerOrdersAndProfile = useCallback(async () => {
    try {
      const profile = await getCurrentCustomerProfile();
      if (!profile) {
        setCustomerSignedInEmail(null);
        setCustomerOrders([]);
        return;
      }
      setCustomerSignedInEmail(profile.email);
      const ordersList = await fetchMyCustomerOrders();
      setCustomerOrders(ordersList);
    } catch {
      // ignore if unauthenticated or unavailable
    }
  }, []);

  const syncTrackedOrders = useCallback(async () => {
    await refreshCustomerOrdersAndProfile();

    const currentRecent: RecentOrderSummary[] = (() => {
      try {
        const raw = localStorage.getItem(RECENT_ORDERS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    })();
    if (currentRecent.length === 0) return;

    const results = await Promise.all(
      currentRecent.map(async (ord) => {
        const res = await StoreService.lookupOrderDetailedAsync(ord.orderNumber);
        return { prev: ord, res };
      })
    );

    setRecentOrders((prev) => {
      const resultMap = new Map(results.map((r) => [r.prev.orderNumber, r.res]));
      const next: RecentOrderSummary[] = [];
      for (const item of prev) {
        const checked = resultMap.get(item.orderNumber);
        if (!checked) {
          next.push(item);
          continue;
        }
        // Only remove from recentOrders if Supabase authoritatively returned null without error (e.g. deleted by admin)
        if (!checked.error && !checked.order) {
          continue;
        }
        if (checked.order) {
          const itemCount = Array.isArray(checked.order.items)
            ? checked.order.items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0)
            : item.itemCount;
          next.push({
            orderNumber: checked.order.orderNumber,
            total: Number(checked.order.total ?? item.total),
            itemCount,
            status: checked.order.status,
            createdAt: checked.order.createdAt || item.createdAt,
          });
        } else {
          next.push(item);
        }
      }
      return next;
    });
  }, [refreshCustomerOrdersAndProfile]);

  useEffect(() => {
    syncTrackedOrders();
  }, [syncTrackedOrders]);

  useEffect(() => {
    if (cartDrawerOpen) {
      syncTrackedOrders();
    }
  }, [cartDrawerOpen, syncTrackedOrders]);

  useEffect(() => {
    if (orderLookupOpen && orderModalTab === 'account') {
      refreshCustomerOrdersAndProfile();
    }
  }, [orderLookupOpen, orderModalTab, refreshCustomerOrdersAndProfile]);

  const handleCustomerAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomerAuthMessage(null);
    setCustomerAuthBusy(true);
    try {
      const client = await ensureSupabaseClientAsync();
      if (!client) {
        setCustomerAuthMessage('Supabase authentication is not configured yet.');
        return;
      }
      const cleanEmail = customerEmailInput.trim();
      if (customerAuthMode === 'signup') {
        const { data, error } = await client.auth.signUp({
          email: cleanEmail,
          password: customerPasswordInput,
        });
        if (error) {
          setCustomerAuthMessage(error.message);
          return;
        }
        setCustomerPasswordInput('');
        if (!data.session) {
          setCustomerAuthMessage(
            'Account created. Check your email inbox if confirmation is enabled, then sign in.'
          );
          return;
        }
      } else {
        const { error } = await client.auth.signInWithPassword({
          email: cleanEmail,
          password: customerPasswordInput,
        });
        if (error) {
          setCustomerAuthMessage(error.message);
          return;
        }
        setCustomerPasswordInput('');
      }
      await refreshCustomerOrdersAndProfile();
    } finally {
      setCustomerAuthBusy(false);
    }
  };

  const handleCustomerSignOut = async () => {
    await signOutSupabaseAccount();
    setCustomerSignedInEmail(null);
    setCustomerOrders([]);
    setCustomerAuthMessage(null);
  };

  // Filtered & Sorted products
  const displayedProducts = useMemo(() => {
    const list = products.filter((p) => {
      const matchesCat =
        selectedCategoryId === 'all' || p.categoryIds.includes(selectedCategoryId);
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'newest') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return 0;
    });
  }, [products, selectedCategoryId, searchQuery, sortBy]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) || null,
    [categories, selectedCategoryId]
  );

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, item) => {
    const prod = products.find((p) => p.id === item.productId);
    return sum + (prod ? prod.price * item.quantity : 0);
  }, 0);

  const trackedOrders = useMemo(() => {
    const byNumber = new Map<
      string,
      {
        orderNumber: string;
        total: number;
        itemCount: number;
        status: OrderStatus;
        createdAt: string;
      }
    >();

    for (const ord of recentOrders) {
      if (!ord?.orderNumber) continue;
      byNumber.set(ord.orderNumber, {
        orderNumber: ord.orderNumber,
        total: Number(ord.total || 0),
        itemCount: Number(ord.itemCount || 1),
        status: ord.status || 'Pending',
        createdAt: ord.createdAt || new Date().toISOString(),
      });
    }

    for (const ord of customerOrders) {
      if (!ord?.orderNumber) continue;
      const itemCount = Array.isArray(ord.items)
        ? ord.items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0)
        : 1;
      byNumber.set(ord.orderNumber, {
        orderNumber: ord.orderNumber,
        total: Number(ord.total || 0),
        itemCount,
        status: ord.status || 'Pending',
        createdAt: ord.createdAt || new Date().toISOString(),
      });
    }

    return Array.from(byNumber.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [recentOrders, customerOrders]);

  const activeOrders = useMemo(
    () => trackedOrders.filter((o) => o.status !== 'Delivered' && o.status !== 'Cancelled'),
    [trackedOrders]
  );
  const activeOrdersCount = activeOrders.length;

  // VIEW: ADMIN CONSOLE
  if (viewMode === 'admin') {
    return (
      <AdminConsole
        onExitAdmin={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('admin');
          window.history.replaceState({}, '', url.toString());
          setViewMode('store');
          refreshStore();
        }}
        onStoreUpdated={refreshStore}
      />
    );
  }

  // VIEW: DEDICATED CHECKOUT
  if (viewMode === 'checkout') {
    return (
      <CheckoutPage
        initialItems={checkoutItems}
        checkoutSource={checkoutSource}
        products={products}
        settings={settings}
        onReturnToShop={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('checkout');
          url.searchParams.delete('productId');
          url.searchParams.delete('size');
          url.searchParams.delete('color');
          url.searchParams.delete('qty');
          window.history.replaceState({}, '', url.toString());
          setViewMode('store');
          refreshStore();
        }}
        onOrderSuccess={(placedOrder, source) => {
          if (source === 'cart') setCart([]);
          const itemCount = Array.isArray(placedOrder.items)
            ? placedOrder.items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0)
            : 1;
          setRecentOrders((prev) => {
            const next: RecentOrderSummary[] = [
              {
                orderNumber: placedOrder.orderNumber,
                total: Number(placedOrder.total || 0),
                itemCount,
                status: placedOrder.status || 'Pending',
                createdAt: placedOrder.createdAt || new Date().toISOString(),
              },
              ...prev.filter((o) => o.orderNumber !== placedOrder.orderNumber),
            ];
            return next.slice(0, 10);
          });
          refreshCustomerOrdersAndProfile();
          refreshStore();
        }}
      />
    );
  }

  // VIEW: STOREFRONT
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
      {storeLoadError && (
        <div
          role="alert"
          className="bg-amber-950 text-amber-100 px-6 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-800"
        >
          <span>
            <strong>Catalog Sync Notice:</strong> {storeLoadError}
          </span>
          <button
            type="button"
            onClick={refreshStore}
            className="px-3 py-1 bg-amber-800 hover:bg-amber-700 text-white font-semibold w-fit"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* Top Bar Header */}
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 py-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategoryId('all');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg sm:text-xl font-serif-display font-bold tracking-wider text-stone-900 min-w-0 flex items-center gap-2.5"
          >
            {settings.logoUrl && (
              <img
                key={settings.logoUrl}
                src={settings.logoUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.classList.add('hidden');
                }}
                className="h-7 w-auto object-contain shrink-0"
              />
            )}
            <span className="truncate">{settings.shopName}</span>
          </a>

          <nav
            aria-label="Main navigation"
            className="hidden md:flex items-center gap-7 text-xs font-medium text-stone-600"
          >
            <a
              href="#shop"
              onClick={() => setSelectedCategoryId('all')}
              className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              All Collections
            </a>
            {categories.slice(0, 3).map((cat) => (
              <a
                key={cat.id}
                href="#shop"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategoryId === cat.id ? 'text-stone-900 font-semibold underline' : ''
                }`}
              >
                {cat.name}
              </a>
            ))}
            <button
              type="button"
              onClick={() => setOrderLookupOpen(true)}
              className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Track Order
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={`Shopping bag with ${totalCartCount} items${
                activeOrdersCount > 0
                  ? ` and ${activeOrdersCount} active order${activeOrdersCount === 1 ? '' : 's'}`
                  : ''
              }`}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-stone-900 text-white hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Bag</span>
              <span className="font-mono-tabular">({totalCartCount})</span>
              {activeOrdersCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular bg-amber-400 text-stone-950 font-bold">
                  {activeOrdersCount} {activeOrdersCount === 1 ? 'Order' : 'Orders'}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* 1. HERO SECTION WITH CONTINUOUS REPEATING SLIDESHOW */}
      <section
        id="top"
        className="relative w-full min-h-[540px] lg:min-h-[640px] flex items-end overflow-hidden bg-stone-900 group select-none"
        aria-roledescription="carousel"
        aria-label="Hero Showcase"
      >
        {/* Seamless Right-to-Left Sliding Carousel Track (No gap between slides) */}
        <div className="absolute inset-0 overflow-hidden bg-stone-950">
          <div
            className="flex w-full h-full"
            style={{
              transform: `translate3d(-${activeHeroIdx * 100}%, 0, 0)`,
              transition: isHeroTransitioning
                ? 'transform 1000ms cubic-bezier(0.25, 1, 0.5, 1)'
                : 'none',
              willChange: 'transform',
            }}
            onTransitionEnd={handleHeroTransitionEnd}
          >
            {extendedHeroSlides.map((imgSrc, idx) => (
              <div
                key={`${imgSrc}-${idx}`}
                className="w-full h-full shrink-0 relative overflow-hidden"
              >
                <ResilientImage
                  src={imgSrc}
                  alt={`${settings.heroHeadline} - Look ${(idx % heroImages.length) + 1}`}
                  objectPosition={settings.heroImagePosition}
                  loading={idx <= 1 ? 'eager' : 'lazy'}
                  className="w-full h-full object-cover select-none pointer-events-none"
                />
              </div>
            ))}
          </div>

          {/* Scrim Overlay */}
          <div
            className="absolute inset-0 bg-black pointer-events-none transition-opacity duration-300"
            style={{ opacity: (settings.heroOverlayOpacity || 40) / 100 }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none" />
        </div>

        {/* Content Overlay */}
        <div className="relative z-10 max-w-7xl w-full mx-auto px-6 py-16 md:py-24">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="max-w-2xl space-y-6">
              <p
                className="text-xs font-medium tracking-widest text-stone-300"
                style={{ marginLeft: '28px' }}
              >
                {settings.shopName} · AUTUMN ARCHIVE
              </p>

              <h1
                className="text-4xl sm:text-5xl lg:text-6xl font-serif-display font-semibold text-white leading-[1.08]"
                style={{
                  width: '683px',
                  maxWidth: '100%',
                  marginBottom: '24px',
                  marginRight: '0px',
                  paddingLeft: '1px',
                  marginLeft: '20px',
                  textWrap: 'balance',
                } as React.CSSProperties}
              >
                {settings.heroHeadline}
              </h1>

              <p
                className="text-sm sm:text-base text-stone-200 leading-relaxed max-w-xl"
                style={{ marginLeft: '20px' }}
              >
                {settings.heroSubtitle}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <a
                  href={sanitizeHref(settings.heroPrimaryButtonLink, '#shop')}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 text-xs font-semibold tracking-wider bg-white text-stone-950 hover:bg-stone-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{settings.heroPrimaryButtonText || 'Shop Collection'}</span>
                  <ArrowRight className="w-4 h-4" />
                </a>

                {settings.showSecondaryButton && settings.heroSecondaryButtonText && (
                  <a
                    href={
                      settings.heroSecondaryButtonLink && settings.heroSecondaryButtonLink !== '#craftsmanship'
                        ? sanitizeHref(settings.heroSecondaryButtonLink, '#shop')
                        : '#shop'
                    }
                    className="inline-flex items-center gap-2 px-6 py-3.5 text-xs font-semibold tracking-wider border border-white/70 text-white hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{settings.heroSecondaryButtonText}</span>
                  </a>
                )}
              </div>
            </div>

            {/* Subtle Slide Indicators */}
            {heroImages.length > 1 && (
              <div className="flex items-center gap-2 pb-2 z-10">
                {heroImages.map((_, idx) => {
                  const currentIndicatorIdx =
                    heroImages.length > 1
                      ? (activeHeroIdx - 1 + heroImages.length) % heroImages.length
                      : 0;
                  const isActive = idx === currentIndicatorIdx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setIsHeroTransitioning(true);
                        setActiveHeroIdx(idx + 1);
                      }}
                      className={`h-1.5 transition-all duration-300 ${
                        isActive
                          ? 'w-8 bg-white shadow-sm'
                          : 'w-3 bg-white/40 hover:bg-white/70'
                      }`}
                      aria-label={`Jump to hero slide ${idx + 1}`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Left & Right Navigation Buttons (Allows visitors to change hero image) */}
        {heroImages.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrevHero}
              aria-label="Previous hero image"
              title="Previous hero image"
              className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 w-[40px] h-[78px] p-0 -ml-[12px] -mt-[95px] flex items-center justify-center bg-black/40 hover:bg-black/75 text-white/80 hover:text-white border border-white/20 hover:border-white/50 backdrop-blur-md shadow-2xl transition-all duration-200 cursor-pointer focus:outline-none focus:ring-1 focus:ring-white group/btn"
            >
              <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7 transition-transform group-hover/btn:-translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={handleNextHero}
              aria-label="Next hero image"
              title="Next hero image"
              className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 w-10 sm:w-12 h-20 sm:h-28 mb-0 -mr-[13px] ml-0 -mt-[95px] flex items-center justify-center bg-black/40 hover:bg-black/75 text-white/80 hover:text-white border border-white/20 hover:border-white/50 backdrop-blur-md shadow-2xl transition-all duration-200 cursor-pointer focus:outline-none focus:ring-1 focus:ring-white group/btn"
            >
              <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7 transition-transform group-hover/btn:translate-x-0.5" />
            </button>
          </>
        )}
      </section>

      {/* 2. PRODUCT CATEGORIES & CATALOG */}
      <section
        id="shop"
        className="max-w-7xl w-full mx-auto px-6 py-16 md:py-20 space-y-10"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-stone-200 pb-8">
          <div className="space-y-2 max-w-2xl">
            <h2
              className="text-3xl sm:text-4xl font-serif-display font-semibold text-stone-900"
              style={{ textWrap: 'balance' } as React.CSSProperties}
            >
              {activeCategory ? activeCategory.name : settings.featuredSectionTitle}
            </h2>
            <p className="text-sm text-stone-600">
              {activeCategory ? activeCategory.description : settings.featuredSectionSubtitle}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search garments..."
                aria-label="Search garments"
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-xs bg-white border border-stone-300 focus:border-stone-900 focus:outline-none"
              />
            </div>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-3 py-2 text-xs bg-white border border-stone-300 text-stone-800 focus:border-stone-900 focus:outline-none"
            >
              <option value="featured">Featured Pieces</option>
              <option value="newest">Newest Arrivals</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {/* Category Navigation Buttons */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Category Navigation</span>
            <span className="font-mono-tabular">
              {displayedProducts.length} of {products.length} garments available
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Categories"
            className="flex items-center gap-2 overflow-x-auto pb-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === 'all'}
              onClick={() => setSelectedCategoryId('all')}
              className={`px-4 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                selectedCategoryId === 'all'
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-300 hover:border-stone-900'
              }`}
            >
              All Products ({products.length})
            </button>

            {categories.map((cat) => {
              const count = products.filter((p) => p.categoryIds.includes(cat.id)).length;
              const isSelected = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-4 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                    isSelected
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-white text-stone-700 border-stone-300 hover:border-stone-900'
                  }`}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Product Cards Grid or Graceful Loading / Empty State */}
        {isLoadingStore && products.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="bg-white border border-stone-200 animate-pulse">
                <div className="aspect-[3/4] bg-stone-200" />
                <div className="p-5 space-y-3">
                  <div className="h-4 bg-stone-200 w-3/4" />
                  <div className="h-3 bg-stone-100 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : storeLoadError && products.length === 0 ? (
          <div className="bg-white border border-stone-200 p-12 text-center max-w-lg mx-auto my-8 space-y-4">
            <h3 className="text-xl font-serif-display font-semibold text-stone-900">
              Unable to Load Storefront
            </h3>
            <p className="text-xs text-stone-500 leading-relaxed">{storeLoadError}</p>
            <button
              type="button"
              onClick={refreshStore}
              className="px-5 py-2.5 text-xs font-semibold bg-stone-900 text-white hover:bg-stone-800 whitespace-nowrap shrink-0"
            >
              Retry
            </button>
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="bg-white border border-stone-200 p-12 text-center max-w-lg mx-auto my-8 space-y-4">
            <h3 className="text-xl font-serif-display font-semibold text-stone-900">
              No Pieces in this Category
            </h3>
            <p className="text-xs text-stone-500 leading-relaxed">
              {activeCategory
                ? `There are no garments currently assigned to "${activeCategory.name}".`
                : 'No products match your search query.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('all');
                setSearchQuery('');
              }}
              className="px-5 py-2.5 text-xs font-semibold bg-stone-900 text-white hover:bg-stone-800 whitespace-nowrap shrink-0"
            >
              Reset to All Products
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {displayedProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                categories={categories}
                currencySymbol={settings.currencySymbol}
                onViewDetails={(prod, size, color) =>
                  setDetailModalState({ product: prod, size, color })
                }
                onAddToCart={handleAddToCart}
                onBuyNow={handleBuyNow}
              />
            ))}
          </div>
        )}
      </section>



      {/* 4. FOOTER WITH DISCREET ADMIN LOCK ICON */}
      {(() => {
        const instagramHref = sanitizeHref(settings.instagramUrl, '');
        const facebookHref = sanitizeHref(settings.facebookUrl, '');
        const pinterestHref = sanitizeHref(settings.pinterestUrl, '');
        const hasSocialLinks = Boolean(instagramHref || facebookHref || pinterestHref);

        return (
          <footer className="bg-stone-950 text-stone-400 border-t border-stone-800 mt-auto">
            <div
              className={`max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 ${
                hasSocialLinks ? 'md:grid-cols-4' : 'md:grid-cols-3'
              } gap-10 text-xs`}
            >
              <div className="space-y-3">
                <span className="text-lg font-serif-display font-bold tracking-wider text-white block">
                  {settings.shopName}
                </span>
                <p className="text-stone-400 leading-relaxed">
                  {settings.featuredSectionSubtitle}
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="font-semibold text-white tracking-wide">Collections</h3>
                <ul className="space-y-1.5">
                  {categories.slice(0, 6).map((cat) => (
                    <li key={cat.id}>
                      <a
                        href="#shop"
                        onClick={() => setSelectedCategoryId(cat.id)}
                        className="hover:text-white transition-colors"
                      >
                        {cat.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2.5">
                <h3 className="font-semibold text-white tracking-wide">Client Concierge</h3>
                <p>{settings.contactAddress}</p>
                <p className="font-mono-tabular">{settings.contactPhone}</p>
                <p>{settings.contactEmail}</p>
                <button
                  type="button"
                  onClick={() => setOrderLookupOpen(true)}
                  className="inline-flex items-center gap-1.5 text-stone-200 hover:text-white underline underline-offset-4 pt-1"
                >
                  <PackageSearch className="w-3.5 h-3.5" />
                  <span>Track Order Receipt</span>
                </button>
              </div>

              {hasSocialLinks && (
                <div className="space-y-2.5">
                  <h3 className="font-semibold text-white tracking-wide">Editorial & Social</h3>
                  <div className="flex flex-col space-y-2">
                    {instagramHref && (
                      <a
                        href={instagramHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Instagram"
                        className="inline-flex items-center gap-2 hover:text-white transition-colors w-fit"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden="true"
                        >
                          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                        </svg>
                        <span>Instagram</span>
                      </a>
                    )}
                    {facebookHref && (
                      <a
                        href={facebookHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Facebook"
                        className="inline-flex items-center gap-2 hover:text-white transition-colors w-fit"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden="true"
                        >
                          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                        </svg>
                        <span>Facebook</span>
                      </a>
                    )}
                    {pinterestHref && (
                      <a
                        href={pinterestHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Pinterest"
                        className="inline-flex items-center gap-2 hover:text-white transition-colors w-fit"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="9.5" />
                          <path d="M10.6 15.8c.5.3 1.1.5 1.8.5 2.4 0 4.1-2 4.1-4.6 0-2.5-1.9-4.2-4.4-4.2-2.7 0-4.6 1.7-4.6 4 0 1 .4 1.9 1.1 2.3.1.1.2 0 .2-.1l.2-.9c0-.1 0-.2-.1-.3-.2-.3-.4-.8-.4-1.3 0-1.6 1.2-2.8 3.2-2.8 1.8 0 2.9 1.1 2.9 2.7 0 1.9-1 3.3-2.3 3.3-.7 0-1.3-.6-1.1-1.3l.6-2.4c.1-.5 0-1-.5-1-.5 0-1 .5-1 1.2 0 .5.2.9.2.9l-.9 3.9c-.2.9-.1 2 0 2.4" />
                        </svg>
                        <span>Pinterest</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom copyright and discreet lock icon */}
            <div className="border-t border-stone-900 px-6 py-5">
              <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-stone-500">
                <p>{settings.footerText}</p>

                {/* Small discreet lock icon */}
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('admin');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  aria-label="Admin Login"
                  title="Admin Login"
                  className="inline-flex items-center justify-center text-stone-500 hover:text-stone-300 transition-colors p-1.5 focus:outline-none"
                >
                  <Lock className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </footer>
        );
      })()}

      {/* MODAL: PRODUCT DETAILS */}
      {detailModalState && (
        <ProductDetailModal
          product={detailModalState.product}
          initialSize={detailModalState.size}
          initialColor={detailModalState.color}
          categories={categories}
          settings={settings}
          onClose={() => setDetailModalState(null)}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
        />
      )}

      {/* DRAWER: SHOPPING BAG */}
      {cartDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping bag"
        >
          <div className="w-full max-w-md bg-white h-full flex flex-col justify-between p-6 overflow-y-auto">
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-stone-200 pb-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <ShoppingBag className="w-4 h-4 text-stone-900" />
                  <h2 className="text-lg font-serif-display font-semibold text-stone-900">
                    Shopping Bag ({totalCartCount})
                  </h2>
                  {activeOrdersCount > 0 && (
                    <span className="px-2 py-0.5 text-[11px] font-mono-tabular font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                      {activeOrdersCount} Active {activeOrdersCount === 1 ? 'Order' : 'Orders'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCartDrawerOpen(false)}
                  aria-label="Close bag"
                  className="p-1 text-stone-500 hover:text-stone-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {cart.length === 0 ? (
                <div className="py-8 text-center space-y-4">
                  <p className="text-sm text-stone-500">
                    {activeOrdersCount > 0
                      ? `Your bag has 0 new items · You have ${activeOrdersCount} active ${activeOrdersCount === 1 ? 'order' : 'orders'}.`
                      : 'Your bag is currently empty.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setCartDrawerOpen(false)}
                    className="px-5 py-2.5 text-xs font-semibold bg-stone-900 text-white"
                  >
                    Browse Collection
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-stone-200">
                  {cart.map((item, idx) => {
                    const prod = products.find((p) => p.id === item.productId);
                    if (!prod) return null;
                    return (
                      <div key={idx} className="py-4 flex gap-4">
                        <div className="w-16 h-20 bg-stone-100 border border-stone-200 shrink-0 overflow-hidden">
                          <ResilientImage src={prod.images[0] || ''} alt={prod.name} className="w-full h-full" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-xs font-semibold text-stone-900 truncate">
                              {prod.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label="Remove item"
                              className="text-stone-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-[11px] text-stone-500 mt-0.5">
                            Size: {item.size} · Color: {item.color}
                          </p>
                          <div className="flex items-center justify-between mt-3">
                            <div className="flex items-center border border-stone-300 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], quantity: Math.max(1, next[idx].quantity - 1) };
                                    return next;
                                  })
                                }
                                className="w-6 h-6 flex items-center justify-center hover:bg-stone-100"
                              >
                                -
                              </button>
                              <span className="w-7 text-center font-mono-tabular">{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], quantity: Math.min(prod.stock, next[idx].quantity + 1) };
                                    return next;
                                  })
                                }
                                className="w-6 h-6 flex items-center justify-center hover:bg-stone-100"
                              >
                                +
                              </button>
                            </div>
                            <span className="text-xs font-mono-tabular font-semibold text-stone-900">
                              {settings.currencySymbol}{(prod.price * item.quantity).toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {trackedOrders.length > 0 && (
                <div className="pt-5 border-t border-stone-200 text-left space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      {activeOrdersCount > 0
                        ? `Active & Recent Orders (${activeOrdersCount} active)`
                        : `Recent Orders (${trackedOrders.length})`}
                    </p>
                  </div>
                  <div className="space-y-2">
                    {trackedOrders.map((ord) => {
                      const isDone = ord.status === 'Delivered' || ord.status === 'Cancelled';
                      return (
                        <div
                          key={ord.orderNumber}
                          className="p-3 bg-stone-50 border border-stone-200 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-mono-tabular font-bold text-stone-900">
                                {ord.orderNumber}
                              </p>
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-semibold border ${
                                  ord.status === 'Cancelled'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : ord.status === 'Delivered'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-amber-50 text-amber-900 border-amber-200'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              {ord.itemCount} item(s) · {settings.currencySymbol}
                              {ord.total.toFixed(2)}
                              {!isDone ? ' · Active' : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCartDrawerOpen(false);
                              setOrderModalTab('lookup');
                              setOrderLookupOpen(true);
                              runOrderLookup(ord.orderNumber);
                            }}
                            className="px-3 py-1.5 bg-stone-900 text-white text-[11px] font-semibold hover:bg-stone-800 whitespace-nowrap shrink-0"
                          >
                            Track Order
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="pt-4 border-t border-stone-200 space-y-4">
                <div className="flex items-center justify-between text-sm font-mono-tabular">
                  <span className="font-sans text-stone-600">Subtotal</span>
                  <span className="font-bold text-stone-900">
                    {settings.currencySymbol}{cartSubtotal.toFixed(2)}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  {cartSubtotal >= settings.freeShippingThreshold
                    ? 'Qualifies for complimentary express shipping.'
                    : `Add ${settings.currencySymbol}${(settings.freeShippingThreshold - cartSubtotal).toFixed(2)} more for complimentary delivery.`}
                </p>
                <button
                  type="button"
                  onClick={handleProceedCartCheckout}
                  className="w-full py-3.5 px-4 bg-stone-900 text-white text-xs font-semibold tracking-wide hover:bg-stone-800 transition-colors"
                >
                  Proceed to Checkout
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: TRACK ORDER & CUSTOMER ACCOUNT */}
      {orderLookupOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Look up order"
        >
          <div className="bg-white border border-stone-200 max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h2 className="text-base font-serif-display font-semibold text-stone-900">
                Order Tracking &amp; Account
              </h2>
              <button
                type="button"
                onClick={() => {
                  setOrderLookupOpen(false);
                  setLookupResult(null);
                  setLookupError(null);
                  setCustomerAuthMessage(null);
                }}
                className="text-stone-400 hover:text-stone-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 border border-stone-200 bg-stone-50 p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setOrderModalTab('lookup')}
                className={`py-1.5 transition-colors ${
                  orderModalTab === 'lookup'
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Guest Order Lookup
              </button>
              <button
                type="button"
                onClick={() => setOrderModalTab('account')}
                className={`py-1.5 transition-colors ${
                  orderModalTab === 'account'
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                My Account &amp; Orders
              </button>
            </div>

            {orderModalTab === 'lookup' ? (
              <>
                <form onSubmit={handleLookupOrder} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={lookupNumberInput}
                    onChange={(e) => setLookupNumberInput(e.target.value)}
                    placeholder="Order # (e.g. FFP-2026-1001)"
                    className="flex-1 px-3 py-2 text-xs border border-stone-300 font-mono-tabular"
                  />
                  <button
                    type="submit"
                    disabled={lookupLoading}
                    className="px-4 py-2 text-xs font-semibold bg-stone-900 text-white disabled:opacity-50"
                  >
                    {lookupLoading ? '...' : 'Check'}
                  </button>
                </form>

                {trackedOrders.length > 0 && !lookupResult && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-stone-500 block">
                      Recent order references:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {trackedOrders.map((ord) => (
                        <button
                          key={ord.orderNumber}
                          type="button"
                          onClick={() => runOrderLookup(ord.orderNumber)}
                          className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 border border-stone-300 text-[11px] font-mono-tabular text-stone-800"
                        >
                          {ord.orderNumber}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {lookupError && (
                  <p className="text-xs text-red-700 bg-red-50 p-3 border border-red-200">{lookupError}</p>
                )}

                {lookupResult && (
                  <div className="p-4 bg-stone-50 border border-stone-200 space-y-2 text-xs">
                    <div className="flex justify-between font-mono-tabular">
                      <span className="font-bold text-stone-900">{lookupResult.orderNumber}</span>
                      <span className="font-semibold text-emerald-800">{lookupResult.status}</span>
                    </div>
                    <p className="text-stone-600">
                      Recipient: {lookupResult.customerName} ({lookupResult.city})
                      {lookupResult.deliveryZone ? ` · ${lookupResult.deliveryZone}` : ''}
                    </p>
                    <div className="border-t border-stone-200 pt-2 space-y-1">
                      {lookupResult.items.map((it, i) => (
                        <div key={i} className="flex justify-between">
                          <span>{it.productName} ({it.size}) × {it.quantity}</span>
                          <span className="font-mono-tabular">{settings.currencySymbol}{it.lineTotal.toFixed(2)}</span>
                        </div>
                      ))}
                      {lookupResult.shippingFee > 0 && (
                        <div className="flex justify-between text-stone-500 font-mono-tabular">
                          <span>Delivery ({lookupResult.deliveryZone || 'Standard'})</span>
                          <span>{settings.currencySymbol}{lookupResult.shippingFee.toFixed(2)}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between font-bold text-stone-900 pt-2 border-t border-stone-200 font-mono-tabular">
                      <span>Total</span>
                      <span>{settings.currencySymbol}{lookupResult.total.toFixed(2)}</span>
                    </div>
                  </div>
                )}
              </>
            ) : customerSignedInEmail ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between bg-stone-50 border border-stone-200 p-3">
                  <div>
                    <span className="text-[11px] text-stone-500 block">Signed in as</span>
                    <strong className="text-stone-900">{customerSignedInEmail}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={handleCustomerSignOut}
                    className="px-2.5 py-1 border border-stone-300 text-stone-700 hover:bg-stone-100"
                  >
                    Sign Out
                  </button>
                </div>

                {customerOrders.length === 0 ? (
                  <p className="text-stone-500 py-4 text-center">
                    No orders linked to your account yet. Orders placed while signed in appear here automatically.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto">
                    {customerOrders.map((ord) => (
                      <div key={ord.id} className="p-3 bg-stone-50 border border-stone-200 space-y-1">
                        <div className="flex justify-between font-mono-tabular">
                          <span className="font-bold text-stone-900">{ord.orderNumber}</span>
                          <span className="font-semibold text-emerald-800">{ord.status}</span>
                        </div>
                        <div className="flex justify-between text-stone-500">
                          <span>{new Date(ord.createdAt).toLocaleDateString()}</span>
                          <span className="font-mono-tabular font-semibold text-stone-800">
                            {settings.currencySymbol}{ord.total.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <p className="text-stone-600">
                  {customerAuthMode === 'signin'
                    ? 'Sign in with your customer account to view your personal order history and prefill delivery addresses.'
                    : 'Create a customer account to save delivery details and track all your orders.'}
                </p>

                {customerAuthMessage && (
                  <p className="p-3 bg-amber-50 border border-amber-200 text-amber-900">
                    {customerAuthMessage}
                  </p>
                )}

                <form onSubmit={handleCustomerAuthSubmit} className="space-y-3">
                  <input
                    type="email"
                    required
                    value={customerEmailInput}
                    onChange={(e) => setCustomerEmailInput(e.target.value)}
                    placeholder="Email address"
                    className="w-full px-3 py-2 text-xs border border-stone-300"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={customerPasswordInput}
                    onChange={(e) => setCustomerPasswordInput(e.target.value)}
                    placeholder="Password (min 6 characters)"
                    className="w-full px-3 py-2 text-xs border border-stone-300"
                  />
                  <button
                    type="submit"
                    disabled={customerAuthBusy}
                    className="w-full py-2.5 bg-stone-900 text-white font-semibold disabled:opacity-50"
                  >
                    {customerAuthBusy
                      ? 'Please wait...'
                      : customerAuthMode === 'signin'
                      ? 'Sign In'
                      : 'Create Customer Account'}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setCustomerAuthMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                    setCustomerAuthMessage(null);
                  }}
                  className="text-stone-600 hover:text-stone-900 underline"
                >
                  {customerAuthMode === 'signin'
                    ? 'New customer? Create an account'
                    : 'Already have an account? Sign in'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
