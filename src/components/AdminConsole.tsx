import React, { useState, useEffect, useCallback } from 'react';
import {
  Lock,
  Eye,
  EyeOff,
  LayoutDashboard,
  Package,
  Tags,
  ShoppingCart,
  Settings,
  Shield,
  LogOut,
  Plus,
  Trash2,
  Edit3,
  ArrowUp,
  ArrowDown,
  Upload,
  Check,
  AlertTriangle,
  Search,
  ExternalLink,
  Menu,
  X,
  RefreshCw,
  Database,
  Copy,
  CheckCircle2,
  Clock,
  Sparkles,
  Play,
  Pause,
  Download,
} from 'lucide-react';
import type {
  Category,
  Product,
  ProductColor,
  Order,
  OrderStatus,
  WebsiteSettings,
  AdminStatistics,
} from '../types';
import {
  StoreService,
  DEFAULT_HERO_IMAGES,
  type AdminStatusResponse,
  type AdminUserSession,
} from '../services/storeService';
import { ResilientImage } from './ResilientImage';
import { testSupabaseConnection } from '../lib/supabase';

interface AdminConsoleProps {
  onExitAdmin: () => void;
  onStoreUpdated: () => void;
}

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'orders'
  | 'settings'
  | 'supabase'
  | 'security';

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  onExitAdmin,
  onStoreUpdated,
}) => {
  // Server-verified persistent HttpOnly cookie session state
  const [adminUser, setAdminUser] = useState<AdminUserSession | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);

  // Login & First-Run Setup Form (Username + Password)
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Tabs & Navigation
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [statistics, setStatistics] = useState<AdminStatistics | null>(null);
  const [storageMode, setStorageMode] = useState<'supabase' | 'unconfigured'>('unconfigured');
  const [dashboardWarning, setDashboardWarning] = useState<string | null>(null);

  // Supabase Integration & Migration state
  const [supabaseTesting, setSupabaseTesting] = useState(false);
  const [supabaseTestResult, setSupabaseTestResult] = useState<{
    connected: boolean;
    latencyMs: number;
    message: string;
    hasTables: boolean;
    storageMode?: 'supabase' | 'unconfigured';
  } | null>(null);
  const [copiedMigrationSql, setCopiedMigrationSql] = useState(false);
  const [copiedEnvTemplate, setCopiedEnvTemplate] = useState(false);
  const [copiedInsertStatements, setCopiedInsertStatements] = useState(false);

  // Hero Carousel Live Preview in Settings Tab (Seamless Right-to-Left Slide)
  const [adminHeroPreviewIdx, setAdminHeroPreviewIdx] = useState(0);
  const [isAdminHeroTransitioning, setIsAdminHeroTransitioning] = useState(true);

  const heroImageList =
    settings?.heroImages && settings.heroImages.length > 0
      ? settings.heroImages
      : settings?.heroImage
      ? [settings.heroImage]
      : [];
  const extendedAdminHeroSlides =
    heroImageList.length > 1 ? [...heroImageList, heroImageList[0]] : heroImageList;

  const heroInterval =
    settings?.heroIntervalSeconds && settings.heroIntervalSeconds > 0
      ? settings.heroIntervalSeconds
      : 3;
  const heroAutoplay = settings?.heroAutoplay !== false;

  useEffect(() => {
    if (activeTab !== 'settings' || heroImageList.length <= 1 || !heroAutoplay) return;
    const timer = setInterval(() => {
      setIsAdminHeroTransitioning(true);
      setAdminHeroPreviewIdx((prev) => prev + 1);
    }, heroInterval * 1000);
    return () => clearInterval(timer);
  }, [activeTab, heroImageList.length, heroInterval, heroAutoplay]);

  const handleAdminHeroTransitionEnd = () => {
    if (adminHeroPreviewIdx >= heroImageList.length) {
      setIsAdminHeroTransitioning(false);
      setAdminHeroPreviewIdx(0);
    }
  };

  useEffect(() => {
    if (!isAdminHeroTransitioning) {
      const frame = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsAdminHeroTransitioning(true);
        });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isAdminHeroTransitioning]);

  // Notifications
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const showNotification = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const status = await StoreService.adminGetStatus();
      setAdminStatus(status);
      setStorageMode(status.storageMode);
    } catch {
      // ignore if backend unavailable
    }
  }, []);

  const reloadDashboardData = useCallback(async () => {
    try {
      const data = await StoreService.adminGetDashboardAsync();
      setSettings(data.settings);
      setCategories(data.categories);
      setProducts(data.products);
      setOrders(data.orders);
      setStatistics(data.statistics);
      setStorageMode(data.storageMode);
      setDashboardWarning(data.warning || null);
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to load dashboard data from Supabase.');
    }
  }, [showNotification]);

  // Restore persistent server session across page refreshes
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const [status, sess] = await Promise.all([
          StoreService.adminGetStatus(),
          StoreService.verifyAdminSessionAsync(),
        ]);
        if (!active) return;
        setAdminStatus(status);
        setStorageMode(status.storageMode);
        if (sess.valid && sess.user) {
          setAdminUser(sess.user);
          await reloadDashboardData();
        } else {
          setAdminUser(null);
        }
      } finally {
        if (active) setIsCheckingSession(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [reloadDashboardData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsLoggingIn(true);

    const cleanUsername = loginUsername.trim();
    const cleanPass = loginPassword;

    if (!cleanUsername || !cleanPass) {
      setLoginError('Please enter both Administrator ID and Password.');
      setIsLoggingIn(false);
      return;
    }

    try {
      const res = await StoreService.adminLoginAsync(cleanUsername, cleanPass);
      if (!res.success || !res.user) {
        setLoginError(
          res.error || 'Invalid administrator credentials. Please check your ID and Password.'
        );
        return;
      }

      setAdminUser(res.user);
      setLoginPassword('');
      await reloadDashboardData();
    } catch (err: any) {
      setLoginError(err?.message || 'Unable to sign in. Please try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    const cleanUsername = setupUsername.trim();
    if (cleanUsername.length < 3) {
      setLoginError('Administrator ID must be at least 3 characters.');
      return;
    }
    if (setupPassword.length < 8) {
      setLoginError('Password must be at least 8 characters long.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setLoginError('Passwords do not match.');
      return;
    }

    setIsLoggingIn(true);
    try {
      const res = await StoreService.adminSetupAsync(cleanUsername, setupPassword);
      if (!res.success || !res.user) {
        setLoginError(res.error || 'Unable to create administrator account.');
        await refreshAdminStatus();
        return;
      }

      setAdminStatus((prev) =>
        prev
          ? {
              ...prev,
              needsSetup: false,
              supabaseConfigured: true,
              hasTables: true,
              connectionError: undefined,
            }
          : {
              needsSetup: false,
              authMode: 'username-password',
              storageMode: 'supabase',
              supabaseConfigured: true,
              hasTables: true,
            }
      );
      setAdminUser(res.user);
      setSetupPassword('');
      setSetupConfirmPassword('');
      await refreshAdminStatus();
      await reloadDashboardData();
    } catch (err: any) {
      setLoginError(err?.message || 'Unable to create administrator account. Please try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await StoreService.adminLogoutAsync();
    setAdminUser(null);
    setSettings(null);
    setCategories([]);
    setProducts([]);
    setOrders([]);
    setStatistics(null);
    await refreshAdminStatus();
  };

  const handleExitToStorefront = () => {
    // Keep persistent session cookie intact across navigation & refreshes
    onExitAdmin();
  };

  // Upload helper -> uploads directly to Supabase Storage ('fashion-assets')
  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onUploaded: (url: string) => void,
    folder = 'uploads'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (!allowed.includes(file.type)) {
      showNotification('error', 'Allowed formats: JPEG, PNG, WEBP, AVIF.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showNotification('error', 'Image size limit is 5MB.');
      return;
    }

    try {
      const res = await StoreService.adminUploadImageAsync(file, folder);
      onUploaded(res.url);
      showNotification('success', 'Image uploaded to Supabase Cloud Storage.');
    } catch (err: any) {
      showNotification('error', err?.message || 'Image upload failed.');
    }
  };

  // Administrator Username & Password Change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [passwordFormError, setPasswordFormError] = useState<string | null>(null);
  const [isUpdatingCredentials, setIsUpdatingCredentials] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFormError(null);

    const trimmedName = newUsername.trim();
    const trimmedNewPass = newPassword.trim();

    if (!currentPassword) {
      setPasswordFormError('Current password is required to verify this change.');
      return;
    }
    if (!trimmedNewPass && !trimmedName) {
      setPasswordFormError('Enter a new username, a new password, or both.');
      return;
    }
    if (trimmedName && trimmedName.length < 3) {
      setPasswordFormError('Administrator username must be at least 3 characters.');
      return;
    }
    if (trimmedNewPass && trimmedNewPass.length < 8) {
      setPasswordFormError('New password must be at least 8 characters long.');
      return;
    }
    if (trimmedNewPass && newPassword !== confirmNewPassword) {
      setPasswordFormError('Passwords do not match.');
      return;
    }

    setIsUpdatingCredentials(true);
    try {
      const res = await StoreService.adminChangePasswordAsync(
        currentPassword,
        trimmedNewPass || undefined,
        trimmedName || undefined
      );
      if (!res.success) {
        setPasswordFormError(res.error || 'Failed to update credentials.');
        return;
      }

      if (res.user) {
        setAdminUser(res.user);
      } else {
        setAdminUser((prev) =>
          prev
            ? {
                ...prev,
                username: trimmedName || prev.username,
                mustChangePassword: false,
              }
            : null
        );
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setNewUsername('');
      showNotification(
        'success',
        'Administrator credentials saved to Supabase across all devices.'
      );
    } finally {
      setIsUpdatingCredentials(false);
    }
  };

  // Product CRUD
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [productDeleteTarget, setProductDeleteTarget] = useState<Product | null>(null);
  const [sizesTextInput, setSizesTextInput] = useState('S, M, L, XL');
  const [newImageUrlInput, setNewImageUrlInput] = useState('');
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#18181B');

  const openCreateProduct = () => {
    setSizesTextInput('XS, S, M, L, XL');
    setNewImageUrlInput('');
    setEditingProduct({
      name: '',
      sku: `FFP-${Math.floor(1000 + Math.random() * 9000)}`,
      description: '',
      price: 180,
      originalPrice: null,
      images: [],
      categoryIds: categories[0] ? [categories[0].id] : [],
      sizes: ['XS', 'S', 'M', 'L', 'XL'],
      colors: [
        { name: 'Obsidian Black', hex: '#18181B' },
        { name: 'Ivory Cream', hex: '#F4F1EA' },
      ],
      stock: 15,
      featured: false,
      newArrival: true,
      onSale: false,
      published: true,
    });
  };

  const openEditProduct = (prod: Product) => {
    setSizesTextInput(prod.sizes.join(', '));
    setNewImageUrlInput('');
    setEditingProduct({
      ...prod,
      images: [...prod.images],
      categoryIds: [...prod.categoryIds],
      sizes: [...prod.sizes],
      colors: prod.colors.map((c) => ({ ...c })),
    });
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    if (!editingProduct.name?.trim()) {
      showNotification('error', 'Product name is required.');
      return;
    }

    const parsedSizes = sizesTextInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await StoreService.adminSaveProductAsync({
        ...editingProduct,
        sizes: parsedSizes.length > 0 ? parsedSizes : ['Standard'],
      });

      await reloadDashboardData();
      onStoreUpdated();
      setEditingProduct(null);
      showNotification('success', 'Product saved to shared database.');
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to save product.');
    }
  };

  const handleTogglePublish = async (prod: Product) => {
    try {
      await StoreService.adminSaveProductAsync({
        ...prod,
        published: !prod.published,
      });
      await reloadDashboardData();
      onStoreUpdated();
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to update product visibility.');
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!productDeleteTarget) return;
    try {
      await StoreService.adminDeleteProductAsync(productDeleteTarget.id);
      await reloadDashboardData();
      onStoreUpdated();
      setProductDeleteTarget(null);
      showNotification('success', 'Product deleted permanently.');
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to delete product.');
    }
  };

  // Category CRUD & Reorder
  const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null);
  const [assignedProductIdsForCategory, setAssignedProductIdsForCategory] = useState<string[]>([]);
  const [categoryDeleteTarget, setCategoryDeleteTarget] = useState<Category | null>(null);
  const [reassignTargetCategoryId, setReassignTargetCategoryId] = useState<string>('none');

  const openCreateCategory = () => {
    setAssignedProductIdsForCategory([]);
    setEditingCategory({
      name: '',
      slug: '',
      description: '',
      image: '',
      displayOrder: categories.length + 1,
      featured: true,
    });
  };

  const openEditCategory = (cat: Category) => {
    const assigned = products
      .filter((p) => p.categoryIds.includes(cat.id))
      .map((p) => p.id);
    setAssignedProductIdsForCategory(assigned);
    setEditingCategory({ ...cat });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory || !editingCategory.name?.trim()) {
      showNotification('error', 'Category name is required.');
      return;
    }

    try {
      const saved = await StoreService.adminSaveCategoryAsync(editingCategory);

      // Sync product category assignments
      for (const prod of products) {
        const shouldHave = assignedProductIdsForCategory.includes(prod.id);
        const has = prod.categoryIds.includes(saved.id);
        if (shouldHave !== has) {
          const nextIds = shouldHave
            ? [...prod.categoryIds, saved.id]
            : prod.categoryIds.filter((id) => id !== saved.id);
          await StoreService.adminSaveProductAsync({ ...prod, categoryIds: nextIds });
        }
      }

      await reloadDashboardData();
      onStoreUpdated();
      setEditingCategory(null);
      showNotification('success', 'Category saved successfully.');
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to save category.');
    }
  };

  const handleMoveCategory = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    try {
      await StoreService.adminReorderCategoriesAsync(reordered.map((c) => c.id));
      await reloadDashboardData();
      onStoreUpdated();
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to reorder categories.');
    }
  };

  const handleDeleteCategory = async () => {
    if (!categoryDeleteTarget) return;
    try {
      await StoreService.adminDeleteCategoryAsync(
        categoryDeleteTarget.id,
        reassignTargetCategoryId
      );
      await reloadDashboardData();
      onStoreUpdated();
      setCategoryDeleteTarget(null);
      showNotification('success', 'Category removed safely.');
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to delete category.');
    }
  };

  // Order Management
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [orderTypeFilter, setOrderTypeFilter] = useState<'ALL' | 'REAL' | 'DEMO'>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [statusUpdateNote, setStatusUpdateNote] = useState('');
  const [orderDeleteTarget, setOrderDeleteTarget] = useState<Order | null>(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);

  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    const res = await StoreService.adminUpdateOrderStatusAsync(
      orderId,
      status,
      statusUpdateNote
    );
    if (res.success && res.order) {
      setSelectedOrder(res.order);
      setStatusUpdateNote('');
      await reloadDashboardData();
      onStoreUpdated();
      showNotification(
        'success',
        `Order ${res.order.orderNumber} status updated to ${status}.`
      );
    } else {
      showNotification('error', res.error || 'Failed to update order status.');
    }
  };

  const handleConfirmDeleteOrder = async () => {
    if (!orderDeleteTarget || isDeletingOrder) return;
    const target = orderDeleteTarget;
    setIsDeletingOrder(true);
    try {
      const res = await StoreService.adminDeleteOrderAsync(target.id);
      if (res.success) {
        if (selectedOrder?.id === target.id) {
          setSelectedOrder(null);
        }
        setOrderDeleteTarget(null);
        await reloadDashboardData();
        onStoreUpdated();
        showNotification('success', `Order ${target.orderNumber} deleted permanently.`);
      } else {
        showNotification('error', res.error || 'Failed to delete order.');
      }
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to delete order.');
    } finally {
      setIsDeletingOrder(false);
    }
  };

  const handleClearDemoOrders = async () => {
    try {
      await StoreService.adminClearDemoOrdersAsync();
      await reloadDashboardData();
      showNotification('success', 'Demo orders cleared.');
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to clear demo orders.');
    }
  };

  // Settings Save
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const res = await StoreService.adminSaveSettingsAsync(settings);
      await reloadDashboardData();
      onStoreUpdated();
      showNotification(
        'success',
        res.warning || 'Website settings saved to shared database.'
      );
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to save website settings.');
    }
  };

  // RENDER: LOADING OR USERNAME / PASSWORD LOGIN SCREEN
  if (isCheckingSession) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center px-4 py-12">
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
          <span>Verifying administrator session...</span>
        </div>
      </div>
    );
  }

  if (!adminUser) {
    const showInitialSetup = adminStatus?.needsSetup === true;
    const missingSetup =
      adminStatus && (!adminStatus.supabaseConfigured || !adminStatus.hasTables || Boolean(adminStatus.connectionError));

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center px-4 py-12">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 p-8 space-y-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 bg-slate-800 border border-slate-700 flex items-center justify-center">
                <Lock className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-white">
                  {showInitialSetup ? 'Initial Administrator Setup' : 'Administrator Sign In'}
                </h1>
                <p className="text-xs text-slate-400">
                  FashionFlow Pro Management Portal
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleExitToStorefront}
              className="text-xs text-slate-400 hover:text-white transition-colors"
            >
              Back to Store
            </button>
          </div>

          {missingSetup && (
            <div
              role="status"
              className="p-3.5 bg-amber-950/70 border border-amber-800 text-xs text-amber-200 space-y-1.5"
            >
              <div className="flex items-center gap-2 font-semibold text-amber-100">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Supabase Setup Attention</span>
              </div>
              <p className="leading-relaxed">
                {adminStatus.connectionError ||
                  'Ensure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are set in your Cloudflare Pages build variables and migrations 003–005 have been run in Supabase SQL Editor.'}
              </p>
            </div>
          )}

          {loginError && (
            <div
              role="alert"
              className="p-3.5 bg-red-950/70 border border-red-800 text-xs text-red-200 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          {showInitialSetup ? (
            <form onSubmit={handleInitialSetup} className="space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                One-time setup: no administrator exists yet. Once created, registration is permanently locked and only you can sign in with your Username and Password.
              </p>

              <div>
                <label
                  htmlFor="admin-setup-username"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Administrator ID / Username
                </label>
                <input
                  id="admin-setup-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={setupUsername}
                  onChange={(e) => setSetupUsername(e.target.value)}
                  placeholder="Choose Administrator ID"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-setup-password"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Password (8+ characters)
                </label>
                <input
                  id="admin-setup-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-setup-confirm"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-setup-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={setupConfirmPassword}
                  onChange={(e) => setSetupConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-3 px-4 bg-white text-slate-950 text-xs font-semibold tracking-wide hover:bg-slate-200 transition-colors disabled:opacity-50"
              >
                {isLoggingIn ? 'Creating Account...' : 'Create Administrator & Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-username-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Administrator ID / Username
                </label>
                <input
                  id="admin-username-input"
                  type="text"
                  required
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Enter Administrator ID"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password-input"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-3 px-4 bg-white text-slate-950 text-xs font-semibold tracking-wide hover:bg-slate-200 transition-colors disabled:opacity-50"
              >
                {isLoggingIn ? 'Signing In...' : 'Sign In to Management Console'}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-800 flex items-center justify-center text-center text-[11px] text-slate-400">
            <span
              onClick={handleExitToStorefront}
              className="cursor-pointer hover:text-slate-200 transition-colors"
              title="Return to home page"
            >
              I think you came to the wrong area. Please go to the home page.{' '}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const currency = settings?.currencySymbol || '$';

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.sku.toLowerCase().includes(productSearch.toLowerCase());
    const matchesCat =
      productCategoryFilter === 'all' || p.categoryIds.includes(productCategoryFilter);
    return matchesSearch && matchesCat;
  });

  const filteredOrders = orders.filter((o) => {
    const q = orderSearch.toLowerCase();
    const matchesSearch =
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q) ||
      (o.customerEmail || '').toLowerCase().includes(q);
    const matchesStatus = orderStatusFilter === 'ALL' || o.status === orderStatusFilter;
    const matchesType =
      orderTypeFilter === 'ALL' ||
      (orderTypeFilter === 'REAL' && !o.isDemo) ||
      (orderTypeFilter === 'DEMO' && Boolean(o.isDemo));
    return matchesSearch && matchesStatus && matchesType;
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-950 text-slate-200 flex flex-col justify-between transition-transform md:static md:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="p-5 border-b border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-sm font-bold tracking-wider text-white block">
                {settings?.shopName || 'FASHIONFLOW PRO'}
              </span>
              <span className="text-[11px] text-slate-400">Admin Console</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="md:hidden text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {(
              [
                { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
                { id: 'products', label: 'Product Catalog', icon: Package },
                { id: 'categories', label: 'Category Hierarchy', icon: Tags },
                { id: 'orders', label: 'Orders & Fulfillment', icon: ShoppingCart },
                { id: 'settings', label: 'Website Settings', icon: Settings },
                { id: 'supabase', label: 'Supabase & Database', icon: Database },
                { id: 'security', label: 'Security & Access', icon: Shield },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'orders' &&
                    statistics &&
                    statistics.pendingOrders > 0 && (
                      <span className="ml-auto font-mono-tabular text-[11px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300">
                        {statistics.pendingOrders}
                      </span>
                    )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <div className="px-2 py-1 text-xs text-slate-400">
            <span className="block truncate">
              User: <strong className="text-white">{adminUser.username}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={handleExitToStorefront}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-900 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Storefront View</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-950/50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-600">
              <span>Admin Console</span>
              <span className="mx-2 text-slate-400">/</span>
              <span className="font-semibold text-slate-900 capitalize">
                {activeTab}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/fashionflow-pro-html-css-js.zip"
              download="fashionflow-pro-html-css-js.zip"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download HTML/CSS/JS</span>
            </a>
            <button
              type="button"
              onClick={reloadDashboardData}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExitToStorefront}
              className="px-3.5 py-1.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              View Storefront
            </button>
          </div>
        </header>

        {/* Temporary password alert banner */}
        {adminUser.mustChangePassword && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Initial Credentials Active:</strong> You are signed in with the default bootstrap password. Please change your password under Security & Access to ensure system protection.
              </span>
            </div>
            {activeTab !== 'security' && (
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className="px-3.5 py-1.5 text-xs font-semibold bg-amber-900 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
              >
                Change Password Now
              </button>
            )}
          </div>
        )}

        {dashboardWarning && (
          <div
            role="alert"
            className="bg-amber-50 border-b border-amber-200 px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{dashboardWarning}</span>
            </div>
            {activeTab !== 'supabase' && (
              <button
                type="button"
                onClick={() => setActiveTab('supabase')}
                className="px-3.5 py-1.5 text-xs font-semibold bg-amber-900 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
              >
                View SQL Setup
              </button>
            )}
          </div>
        )}

        {toast && (
          <div
            role="status"
            className={`mx-6 mt-4 p-3.5 border text-xs font-medium flex items-center justify-between ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && statistics && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">
                    Business Analytics & Inventory Overview
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real orders are distinct from sample demo orders. Real-time statistics computed directly from store records.
                  </p>
                </div>
                {statistics.demoOrdersCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearDemoOrders}
                    className="px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 transition-colors"
                  >
                    Clear Demo Sample Orders ({statistics.demoOrdersCount})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white border border-slate-200 p-5">
                  <span className="text-xs text-slate-500 block">Real Customer Sales</span>
                  <span className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1 block">
                    {currency}
                    {statistics.realSales.toFixed(2)}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-1 block font-mono-tabular">
                    Total incl demo: {currency}
                    {statistics.totalSales.toFixed(2)}
                  </span>
                </div>
                <div className="bg-white border border-slate-200 p-5">
                  <span className="text-xs text-slate-500 block">Total Orders</span>
                  <span className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1 block">
                    {statistics.totalOrders}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-1 block font-mono-tabular">
                    {statistics.realOrdersCount} Real · {statistics.demoOrdersCount} Demo
                  </span>
                </div>
                <div className="bg-white border border-slate-200 p-5">
                  <span className="text-xs text-slate-500 block">Pending Orders</span>
                  <span className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1 block">
                    {statistics.pendingOrders}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-1 block">Awaiting dispatch</span>
                </div>
                <div className="bg-white border border-slate-200 p-5">
                  <span className="text-xs text-slate-500 block">Catalog Products</span>
                  <span className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1 block">
                    {statistics.totalProducts}
                  </span>
                  <span className="text-[11px] text-emerald-700 mt-1 block font-mono-tabular">
                    {statistics.publishedProducts} Published
                  </span>
                </div>
                <div className="bg-white border border-slate-200 p-5">
                  <span className="text-xs text-slate-500 block">Low-Stock Watch</span>
                  <span className="text-2xl font-bold font-mono-tabular text-red-700 mt-1 block">
                    {statistics.lowStockProducts.length}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-1 block">Units ≤ 5</span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-slate-200">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Recent Orders</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      View All →
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-3 px-4 font-medium">Order #</th>
                          <th className="py-3 px-4 font-medium">Customer</th>
                          <th className="py-3 px-4 font-medium">Type</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {statistics.recentOrders.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-400">
                              No orders yet.
                            </td>
                          </tr>
                        ) : (
                          statistics.recentOrders.map((ord) => (
                            <tr
                              key={ord.id}
                              onClick={() => {
                                setSelectedOrder(ord);
                                setActiveTab('orders');
                              }}
                              className="hover:bg-slate-50 cursor-pointer"
                            >
                              <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900">
                                {ord.orderNumber}
                              </td>
                              <td className="py-3 px-4 text-slate-700">{ord.customerName}</td>
                              <td className="py-3 px-4">
                                <span className={ord.isDemo ? 'text-amber-700' : 'text-emerald-700'}>
                                  {ord.isDemo ? 'Demo' : 'Real'}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-medium">{ord.status}</td>
                              <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                                {currency}
                                {ord.total.toFixed(2)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Low-Stock Alert</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('products')}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Inventory →
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {statistics.lowStockProducts.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        All products adequately stocked.
                      </div>
                    ) : (
                      statistics.lowStockProducts.map((prod) => (
                        <div key={prod.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">{prod.name}</p>
                            <p className="text-[11px] text-slate-500 font-mono-tabular">
                              SKU: {prod.sku} · Stock: <strong className="text-red-700">{prod.stock} units</strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              openEditProduct(prod);
                              setActiveTab('products');
                            }}
                            className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200"
                          >
                            Update
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRODUCTS */}
          {activeTab === 'products' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Product Management</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add, edit, publish/unpublish, manage images, sizes, colors, and stock.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateProduct}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Product</span>
                </button>
              </div>

              <div className="bg-white border border-slate-200 p-4 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search by product name or SKU..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300"
                  />
                </div>
                <select
                  aria-label="Filter products by category"
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 bg-white"
                >
                  <option value="all">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-white border border-slate-200 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-3 px-4 font-medium">Product</th>
                      <th className="py-3 px-4 font-medium">SKU</th>
                      <th className="py-3 px-4 font-medium">Categories</th>
                      <th className="py-3 px-4 font-medium text-right">Price</th>
                      <th className="py-3 px-4 font-medium text-right">Stock</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredProducts.map((prod) => (
                      <tr key={prod.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 bg-slate-100 border border-slate-200 shrink-0 overflow-hidden">
                              <ResilientImage src={prod.images[0] || ''} alt={prod.name} className="w-full h-full" />
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900">{prod.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {prod.sizes.join(', ')} · {prod.images.length} image(s)
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">{prod.sku}</td>
                        <td className="py-3 px-4 text-slate-600">
                          {categories.filter((c) => prod.categoryIds.includes(c.id)).map((c) => c.name).join(', ') || 'None'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                          {currency}{prod.price.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular">
                          <span className={prod.stock === 0 ? 'text-red-700 font-bold' : prod.stock <= 5 ? 'text-amber-700 font-bold' : 'text-emerald-700'}>
                            {prod.stock}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(prod)}
                            className={`px-2.5 py-1 text-[11px] font-medium border ${
                              prod.published
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                : 'border-slate-300 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {prod.published ? 'Published' : 'Hidden'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditProduct(prod)}
                              className="p-1.5 text-slate-600 hover:text-slate-900"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setProductDeleteTarget(prod)}
                              className="p-1.5 text-red-600 hover:text-red-800"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Add / Edit Product Modal */}
              {editingProduct && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
                  <div className="bg-white border border-slate-200 w-full max-w-3xl p-6 my-8 space-y-5 max-h-[90vh] overflow-y-auto">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h2 className="text-base font-bold text-slate-900">
                        {editingProduct.id ? 'Edit Product' : 'Add New Product'}
                      </h2>
                      <button type="button" onClick={() => setEditingProduct(null)} className="text-slate-400 hover:text-slate-900">
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <form onSubmit={handleSaveProduct} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name *</label>
                          <input
                            type="text"
                            required
                            value={editingProduct.name || ''}
                            onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                            className="w-full px-3 py-2 text-xs border border-slate-300"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">SKU *</label>
                          <input
                            type="text"
                            required
                            value={editingProduct.sku || ''}
                            onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                            className="w-full px-3 py-2 text-xs border border-slate-300 font-mono-tabular"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                        <textarea
                          rows={3}
                          value={editingProduct.description || ''}
                          onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                          className="w-full px-3 py-2 text-xs border border-slate-300"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Price ({currency}) *</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={editingProduct.price ?? 0}
                            onChange={(e) => setEditingProduct({ ...editingProduct, price: Number(e.target.value) })}
                            className="w-full px-3 py-2 text-xs border border-slate-300 font-mono-tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Original Price ({currency})</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={editingProduct.originalPrice ?? ''}
                            onChange={(e) => setEditingProduct({ ...editingProduct, originalPrice: e.target.value ? Number(e.target.value) : null })}
                            className="w-full px-3 py-2 text-xs border border-slate-300 font-mono-tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Stock Quantity *</label>
                          <input
                            type="number"
                            min="0"
                            required
                            value={editingProduct.stock ?? 0}
                            onChange={(e) => setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })}
                            className="w-full px-3 py-2 text-xs border border-slate-300 font-mono-tabular"
                          />
                        </div>
                      </div>

                      {/* Categories assignment */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Categories</label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-slate-50 border border-slate-200">
                          {categories.map((c) => {
                            const checked = (editingProduct.categoryIds || []).includes(c.id);
                            return (
                              <label key={c.id} className="flex items-center gap-2 text-xs cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const cur = editingProduct.categoryIds || [];
                                    const next = e.target.checked ? [...cur, c.id] : cur.filter((id) => id !== c.id);
                                    setEditingProduct({ ...editingProduct, categoryIds: next });
                                  }}
                                />
                                <span>{c.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Sizes & Colors */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Sizes (comma-separated)</label>
                          <input
                            type="text"
                            value={sizesTextInput}
                            onChange={(e) => setSizesTextInput(e.target.value)}
                            className="w-full px-3 py-2 text-xs border border-slate-300"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Colors</label>
                          <div className="flex items-center gap-2 mb-2">
                            <input
                              type="text"
                              value={newColorName}
                              onChange={(e) => setNewColorName(e.target.value)}
                              placeholder="Color name"
                              className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300"
                            />
                            <input
                              type="color"
                              value={newColorHex}
                              onChange={(e) => setNewColorHex(e.target.value)}
                              className="w-8 h-8 border border-slate-300 p-0.5 bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newColorName.trim()) return;
                                const nextColors: ProductColor[] = [
                                  ...(editingProduct.colors || []),
                                  { name: newColorName.trim(), hex: newColorHex },
                                ];
                                setEditingProduct({ ...editingProduct, colors: nextColors });
                                setNewColorName('');
                              }}
                              className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white"
                            >
                              Add
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {(editingProduct.colors || []).map((col, idx) => (
                              <span key={idx} className="inline-flex items-center gap-1.5 px-2 py-1 text-xs bg-slate-100 border border-slate-300">
                                <span className="w-3 h-3 rounded-full border border-slate-400" style={{ backgroundColor: col.hex }} />
                                <span>{col.name}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = (editingProduct.colors || []).filter((_, i) => i !== idx);
                                    setEditingProduct({ ...editingProduct, colors: next });
                                  }}
                                  className="text-slate-400 hover:text-red-600"
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Images */}
                      <div className="space-y-2 border-t border-slate-200 pt-3">
                        <label className="block text-xs font-semibold text-slate-700">Images (URLs or Upload)</label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="url"
                            value={newImageUrlInput}
                            onChange={(e) => setNewImageUrlInput(e.target.value)}
                            placeholder="Image URL..."
                            className="flex-1 px-3 py-2 text-xs border border-slate-300"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!newImageUrlInput.trim()) return;
                              setEditingProduct({
                                ...editingProduct,
                                images: [...(editingProduct.images || []), newImageUrlInput.trim()],
                              });
                              setNewImageUrlInput('');
                            }}
                            className="px-3.5 py-2 text-xs font-medium bg-slate-200 text-slate-900"
                          >
                            Add URL
                          </button>
                          <label className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white cursor-pointer whitespace-nowrap shrink-0">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload File</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              className="hidden"
                              onChange={(e) =>
                                handleFileUpload(e, (url) => {
                                  setEditingProduct((prev) =>
                                    prev ? { ...prev, images: [...(prev.images || []), url] } : null
                                  );
                                })
                              }
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                          {(editingProduct.images || []).map((img, idx) => (
                            <div key={idx} className="relative border border-slate-200 bg-slate-50 p-1.5">
                              <div className="aspect-[4/3] w-full overflow-hidden bg-white">
                                <ResilientImage src={img} alt={`Preview ${idx + 1}`} className="w-full h-full" />
                              </div>
                              <div className="flex justify-between items-center mt-1 text-[11px] text-slate-500">
                                <span>{idx === 0 ? 'Cover' : `#${idx + 1}`}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = (editingProduct.images || []).filter((_, i) => i !== idx);
                                    setEditingProduct({ ...editingProduct, images: next });
                                  }}
                                  className="text-red-600 hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Flags */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(editingProduct.published)}
                            onChange={(e) => setEditingProduct({ ...editingProduct, published: e.target.checked })}
                          />
                          <span className="font-medium">Published</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(editingProduct.featured)}
                            onChange={(e) => setEditingProduct({ ...editingProduct, featured: e.target.checked })}
                          />
                          <span>Featured</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(editingProduct.newArrival)}
                            onChange={(e) => setEditingProduct({ ...editingProduct, newArrival: e.target.checked })}
                          />
                          <span>New Arrival</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(editingProduct.onSale)}
                            onChange={(e) => setEditingProduct({ ...editingProduct, onSale: e.target.checked })}
                          />
                          <span>On Sale</span>
                        </label>
                      </div>

                      <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                        <button type="button" onClick={() => setEditingProduct(null)} className="px-4 py-2 text-xs font-medium text-slate-600">
                          Cancel
                        </button>
                        <button type="submit" className="px-6 py-2 text-xs font-semibold bg-slate-900 text-white">
                          Save Product
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* Delete Product Modal */}
              {productDeleteTarget && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                  <div className="bg-white border border-slate-200 max-w-md w-full p-6 space-y-4">
                    <h3 className="text-base font-bold text-slate-900">Delete Product</h3>
                    <p className="text-xs text-slate-600">
                      Permanently delete <strong>{productDeleteTarget.name}</strong> ({productDeleteTarget.sku})?
                    </p>
                    <div className="flex justify-end gap-3 pt-2">
                      <button type="button" onClick={() => setProductDeleteTarget(null)} className="px-4 py-2 text-xs font-medium text-slate-600">
                        Cancel
                      </button>
                      <button type="button" onClick={handleConfirmDeleteProduct} className="px-4 py-2 text-xs font-semibold bg-red-700 text-white">
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CATEGORIES */}
          {activeTab === 'categories' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Category Hierarchy</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Create, edit, reorder, assign products, and safely delete categories.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateCategory}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Category</span>
                </button>
              </div>

              <div className="bg-white border border-slate-200 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-3 px-4 font-medium">Order</th>
                      <th className="py-3 px-4 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium">Description</th>
                      <th className="py-3 px-4 font-medium text-right">Products</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {categories.map((cat, idx) => {
                      const count = products.filter((p) => p.categoryIds.includes(cat.id)).length;
                      return (
                        <tr key={cat.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono-tabular">
                            <div className="flex items-center gap-1">
                              <span className="w-5 font-semibold">#{cat.displayOrder}</span>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveCategory(idx, -1)}
                                className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === categories.length - 1}
                                onClick={() => handleMoveCategory(idx, 1)}
                                className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                                <ResilientImage src={cat.image} alt={cat.name} className="w-full h-full" />
                              </div>
                              <div>
                                <p className="font-semibold text-slate-900">{cat.name}</p>
                                <p className="text-[11px] text-slate-400 font-mono-tabular">/{cat.slug}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-md truncate">{cat.description}</td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-semibold">{count} product(s)</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button type="button" onClick={() => openEditCategory(cat)} className="p-1.5 text-slate-600 hover:text-slate-900">
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button type="button" onClick={() => setCategoryDeleteTarget(cat)} className="p-1.5 text-red-600 hover:text-red-800">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Edit Category Modal */}
              {editingCategory && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
                  <div className="bg-white border border-slate-200 w-full max-w-xl p-6 space-y-4 my-8">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h2 className="text-base font-bold text-slate-900">
                        {editingCategory.id ? 'Edit Category' : 'Create Category'}
                      </h2>
                      <button type="button" onClick={() => setEditingCategory(null)} className="text-slate-400 hover:text-slate-900">
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <form onSubmit={handleSaveCategory} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Name *</label>
                          <input
                            type="text"
                            required
                            value={editingCategory.name || ''}
                            onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                            className="w-full px-3 py-2 text-xs border border-slate-300"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Display Order</label>
                          <input
                            type="number"
                            value={editingCategory.displayOrder ?? 1}
                            onChange={(e) => setEditingCategory({ ...editingCategory, displayOrder: Number(e.target.value) })}
                            className="w-full px-3 py-2 text-xs border border-slate-300 font-mono-tabular"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                        <textarea
                          rows={2}
                          value={editingCategory.description || ''}
                          onChange={(e) => setEditingCategory({ ...editingCategory, description: e.target.value })}
                          className="w-full px-3 py-2 text-xs border border-slate-300"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="block text-xs font-semibold text-slate-700">Category Image</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={editingCategory.image || ''}
                            onChange={(e) => setEditingCategory({ ...editingCategory, image: e.target.value })}
                            placeholder="Image URL..."
                            className="flex-1 px-3 py-2 text-xs border border-slate-300"
                          />
                          <label className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white cursor-pointer whitespace-nowrap shrink-0">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              className="hidden"
                              onChange={(e) =>
                                handleFileUpload(e, (url) => setEditingCategory((prev) => (prev ? { ...prev, image: url } : null)))
                              }
                            />
                          </label>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Assign Products</label>
                        <div className="max-h-40 overflow-y-auto border border-slate-200 p-3 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {products.map((prod) => {
                            const checked = assignedProductIdsForCategory.includes(prod.id);
                            return (
                              <label key={prod.id} className="flex items-center gap-2 text-xs cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setAssignedProductIdsForCategory((prev) =>
                                      e.target.checked ? [...prev, prod.id] : prev.filter((id) => id !== prod.id)
                                    );
                                  }}
                                />
                                <span className="truncate">{prod.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                        <button type="button" onClick={() => setEditingCategory(null)} className="px-4 py-2 text-xs font-medium text-slate-600">
                          Cancel
                        </button>
                        <button type="submit" className="px-6 py-2 text-xs font-semibold bg-slate-900 text-white">
                          Save Category
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* Safe Delete Category Modal */}
              {categoryDeleteTarget && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                  <div className="bg-white border border-slate-200 max-w-md w-full p-6 space-y-4">
                    <h3 className="text-base font-bold text-slate-900">Delete Category: {categoryDeleteTarget.name}</h3>
                    {(() => {
                      const assignedCount = products.filter((p) => p.categoryIds.includes(categoryDeleteTarget.id)).length;
                      const otherCats = categories.filter((c) => c.id !== categoryDeleteTarget.id);
                      return assignedCount > 0 ? (
                        <div className="space-y-3">
                          <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900">
                            Category contains <strong>{assignedCount} product(s)</strong>. Select target category for safe reassignment:
                          </div>
                          <div>
                            <select
                              value={reassignTargetCategoryId}
                              onChange={(e) => setReassignTargetCategoryId(e.target.value)}
                              className="w-full px-3 py-2 text-xs border border-slate-300 bg-white"
                            >
                              <option value="none">Remove from category without reassigning</option>
                              {otherCats.map((c) => (
                                <option key={c.id} value={c.id}>
                                  Reassign to: {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600">This category contains no products and is safe to delete.</p>
                      );
                    })()}
                    <div className="flex justify-end gap-3 pt-2">
                      <button type="button" onClick={() => setCategoryDeleteTarget(null)} className="px-4 py-2 text-xs font-medium text-slate-600">
                        Cancel
                      </button>
                      <button type="button" onClick={handleDeleteCategory} className="px-4 py-2 text-xs font-semibold bg-red-700 text-white">
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: ORDERS */}
          {activeTab === 'orders' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Order Management & Fulfillment</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Inspect customer details, ordered items, update fulfillment status, and filter orders.
                </p>
              </div>

              <div className="bg-white border border-slate-200 p-4 flex flex-col lg:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search by order #, customer name, phone, email..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300"
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    aria-label="Filter by order status"
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 bg-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Pending">Pending</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Processing">Processing</option>
                    <option value="Shipped">Shipped</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                  <select
                    aria-label="Filter by order demo type"
                    value={orderTypeFilter}
                    onChange={(e) => setOrderTypeFilter(e.target.value as any)}
                    className="px-3 py-2 text-xs border border-slate-300 bg-white"
                  >
                    <option value="ALL">All Orders</option>
                    <option value="REAL">Real Orders</option>
                    <option value="DEMO">Demo Orders</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 bg-white border border-slate-200 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-3 px-4 font-medium">Order #</th>
                        <th className="py-3 px-4 font-medium">Customer</th>
                        <th className="py-3 px-4 font-medium">Date</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium text-right">Total</th>
                        <th className="py-3 px-4 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            No orders found.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => (
                          <tr
                            key={ord.id}
                            onClick={() => setSelectedOrder(ord)}
                            className={`cursor-pointer ${selectedOrder?.id === ord.id ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                          >
                            <td className="py-3.5 px-4 font-mono-tabular font-semibold text-slate-900">
                              {ord.orderNumber}
                              {ord.isDemo && <span className="block text-[10px] font-sans text-amber-700">Demo</span>}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-slate-900">{ord.customerName}</p>
                              <p className="text-[11px] text-slate-500 font-mono-tabular">{ord.customerPhone}</p>
                            </td>
                            <td className="py-3.5 px-4 font-mono-tabular text-slate-500">
                              {new Date(ord.createdAt).toLocaleDateString()}
                            </td>
                            <td className="py-3.5 px-4 font-medium">{ord.status}</td>
                            <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold">
                              {currency}{ord.total.toFixed(2)}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOrderDeleteTarget(ord);
                                }}
                                aria-label={`Delete order ${ord.orderNumber}`}
                                title={`Delete order ${ord.orderNumber}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Del</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 p-5">
                  {!selectedOrder ? (
                    <div className="py-12 text-center text-xs text-slate-400">
                      Select an order to view customer details and update fulfillment status.
                    </div>
                  ) : (
                    <div className="space-y-4 text-xs">
                      <div className="flex justify-between items-start gap-3 border-b border-slate-200 pb-3">
                        <div>
                          <span className="text-[11px] text-slate-400 block">Order</span>
                          <h2 className="text-base font-bold font-mono-tabular text-slate-900">{selectedOrder.orderNumber}</h2>
                          <span className="text-[11px] text-slate-500">{new Date(selectedOrder.createdAt).toLocaleString()}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2.5 py-1 bg-slate-100 border border-slate-300 font-semibold">{selectedOrder.status}</span>
                          <button
                            type="button"
                            onClick={() => setOrderDeleteTarget(selectedOrder)}
                            aria-label={`Delete order ${selectedOrder.orderNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>

                      <div className="bg-slate-50 p-3.5 border border-slate-200 space-y-2">
                        <label className="block font-semibold text-slate-800">Update Status</label>
                        <input
                          type="text"
                          value={statusUpdateNote}
                          onChange={(e) => setStatusUpdateNote(e.target.value)}
                          placeholder="Optional fulfillment note"
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 text-xs mb-2"
                        />
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'] as OrderStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleUpdateOrderStatus(selectedOrder.id, st)}
                              className={`py-1 px-1.5 text-[11px] border font-medium ${
                                selectedOrder.status === st
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5 border-b border-slate-200 pb-3">
                        <h3 className="font-semibold text-slate-800">Recipient & Delivery</h3>
                        <p className="font-medium text-slate-900">{selectedOrder.customerName}</p>
                        <p className="font-mono-tabular text-slate-600">{selectedOrder.customerPhone}</p>
                        {selectedOrder.customerEmail && <p className="text-slate-600">{selectedOrder.customerEmail}</p>}
                        <p className="text-slate-700 pt-1">{selectedOrder.deliveryAddress}, {selectedOrder.city} {selectedOrder.postalCode}</p>
                        {selectedOrder.deliveryZone && (
                          <div className="pt-1 text-slate-800 flex items-center gap-1.5">
                            <span className="text-[10px] font-bold bg-slate-900 text-white px-1.5 py-0.5">
                              {selectedOrder.deliveryZone}
                            </span>
                            <span className="font-mono-tabular text-slate-500">
                              Fee: {currency}{selectedOrder.shippingFee.toFixed(2)}
                            </span>
                          </div>
                        )}
                        {selectedOrder.orderNotes && <p className="text-amber-800 bg-amber-50 p-2 mt-1">Note: {selectedOrder.orderNotes}</p>}
                      </div>

                      <div className="space-y-2 border-b border-slate-200 pb-3">
                        <h3 className="font-semibold text-slate-800">Order Items</h3>
                        {selectedOrder.items.map((it, i) => (
                          <div key={i} className="flex justify-between items-center py-1">
                            <div>
                              <p className="font-medium text-slate-900">{it.productName}</p>
                              <p className="text-[11px] text-slate-500">
                                {it.size} · {it.color} · Qty {it.quantity}
                              </p>
                            </div>
                            <span className="font-mono-tabular font-semibold">
                              {currency}{it.lineTotal.toFixed(2)}
                            </span>
                          </div>
                        ))}
                        <div className="pt-2 border-t border-slate-100 font-mono-tabular space-y-1">
                          <div className="flex justify-between text-slate-500">
                            <span>Subtotal</span>
                            <span>{currency}{selectedOrder.subtotal.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-slate-500">
                            <span>Shipping ({selectedOrder.deliveryZone || 'Standard'})</span>
                            <span>{currency}{selectedOrder.shippingFee.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between font-bold text-slate-900 text-sm pt-1">
                            <span>Total</span>
                            <span>{currency}{selectedOrder.total.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <h3 className="font-semibold text-slate-800">History Log</h3>
                        <div className="max-h-36 overflow-y-auto space-y-1.5">
                          {selectedOrder.history.map((h, i) => (
                            <div key={i} className="p-2 bg-slate-50 border border-slate-200 text-[11px]">
                              <div className="flex justify-between font-semibold">
                                <span>{h.status}</span>
                                <span className="font-mono-tabular text-slate-400">{new Date(h.timestamp).toLocaleTimeString()}</span>
                              </div>
                              <p className="text-slate-600 mt-0.5">{h.note}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Delete Order Confirmation Warning Modal */}
              {orderDeleteTarget && (
                <div
                  className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="delete-order-dialog-title"
                >
                  <div className="bg-white border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 bg-red-100 border border-red-200 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-5 h-5 text-red-700" />
                      </div>
                      <div className="space-y-1">
                        <h3 id="delete-order-dialog-title" className="text-base font-bold text-slate-900">
                          Delete Order {orderDeleteTarget.orderNumber}?
                        </h3>
                        <p className="text-xs text-slate-600">
                          Are you sure you want to permanently remove this order from{' '}
                          <strong>{orderDeleteTarget.customerName}</strong> ({currency}
                          {orderDeleteTarget.total.toFixed(2)})?
                        </p>
                      </div>
                    </div>

                    <div
                      className={`p-3 border text-xs leading-relaxed ${
                        orderDeleteTarget.status !== 'Delivered' &&
                        orderDeleteTarget.status !== 'Cancelled'
                          ? 'bg-amber-50 border-amber-300 text-amber-950'
                          : 'bg-red-50 border-red-200 text-red-900'
                      }`}
                    >
                      {orderDeleteTarget.status !== 'Delivered' &&
                      orderDeleteTarget.status !== 'Cancelled' ? (
                        <span>
                          <strong>Warning:</strong> This order is still{' '}
                          <strong>{orderDeleteTarget.status}</strong> (not marked as Delivered). Deleting it permanently removes the order record and cannot be undone.
                        </span>
                      ) : (
                        <span>
                          <strong>Warning:</strong> Deleting this{' '}
                          <strong>{orderDeleteTarget.status}</strong> order will permanently remove it from the database and cannot be undone.
                        </span>
                      )}
                    </div>

                    <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        disabled={isDeletingOrder}
                        onClick={() => setOrderDeleteTarget(null)}
                        className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingOrder}
                        onClick={handleConfirmDeleteOrder}
                        className="px-4 py-2 text-xs font-semibold bg-red-700 hover:bg-red-800 text-white disabled:opacity-50"
                      >
                        {isDeletingOrder ? 'Deleting...' : 'Yes, Delete Order'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: SETTINGS */}
          {activeTab === 'settings' && settings && (
            <form onSubmit={handleSaveSettings} className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Website & Storefront Settings</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Customize shop branding, hero banner, buttons, shipping fees, and policies.
                  </p>
                </div>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-6 py-2.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Settings</span>
                </button>
              </div>

              <div className="bg-white border border-slate-200 p-6 space-y-4">
                <h2 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">Branding & Announcement</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Name</label>
                    <input
                      type="text"
                      required
                      value={settings.shopName}
                      onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Currency Symbol</label>
                    <input
                      type="text"
                      required
                      value={settings.currencySymbol}
                      onChange={(e) => setSettings({ ...settings, currencySymbol: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Logo URL (Optional)</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={settings.logoUrl}
                        onChange={(e) => setSettings({ ...settings, logoUrl: e.target.value })}
                        placeholder="Image URL"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300"
                      />
                      <label className="px-3 py-2 text-xs font-medium bg-slate-200 text-slate-900 cursor-pointer">
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFileUpload(e, (url) => setSettings({ ...settings, logoUrl: url }))}
                        />
                      </label>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Top Announcement Bar</label>
                  <input
                    type="text"
                    value={settings.announcementText}
                    onChange={(e) => setSettings({ ...settings, announcementText: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300"
                  />
                </div>
              </div>

              {/* HERO SECTION & REPEATING 3-SECOND SLIDESHOW MANAGER */}
              <div className="bg-white border border-slate-200 p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        Hero Section & 3-Second Repeating Slideshow
                      </h2>
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded">
                        Auto-Repeat Supported
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Configure multiple hero images to automatically cycle and repeat every 3 seconds (or custom interval).
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSettings({
                          ...settings,
                          heroImages: [...DEFAULT_HERO_IMAGES],
                          heroImage: DEFAULT_HERO_IMAGES[0],
                          heroAutoplay: true,
                          heroIntervalSeconds: 3,
                        });
                        showNotification('success', 'Reset to 4 curated fashion editorial slides (repeats every 3s).');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <span>Reset Editorial Presets</span>
                    </button>
                  </div>
                </div>

                {/* 1. SLIDESHOW ROTATION & TIMING CONTROLS */}
                <div className="p-4 bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={settings.heroAutoplay !== false}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              heroAutoplay: e.target.checked,
                            })
                          }
                          className="w-4 h-4 text-slate-900 rounded border-slate-300"
                        />
                        <span className="text-xs font-bold text-slate-900">
                          Auto-Repeat Slideshow
                        </span>
                      </label>
                      <span className="text-[11px] text-slate-500 hidden md:inline">
                        (Cycles hero images continuously)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span>Repeat Interval:</span>
                      </span>

                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={30}
                          step={1}
                          value={settings.heroIntervalSeconds || 3}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(30, Number(e.target.value) || 3));
                            setSettings({
                              ...settings,
                              heroIntervalSeconds: val,
                            })
                          }}
                          className="w-16 px-2.5 py-1 text-xs font-semibold text-center border border-slate-300 bg-white"
                        />
                        <span className="text-xs font-semibold text-slate-600">sec</span>
                      </div>
                    </div>
                  </div>

                  {/* Preset timing buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/80">
                    <span className="text-[11px] text-slate-500 font-medium">Quick Speed:</span>
                    {[
                      { sec: 2, label: '2s (Fast)' },
                      { sec: 3, label: '3s (Default / Recommended)' },
                      { sec: 4, label: '4s (Balanced)' },
                      { sec: 5, label: '5s (Cinematic)' },
                    ].map((preset) => {
                      const isActive = (settings.heroIntervalSeconds || 3) === preset.sec;
                      return (
                        <button
                          key={preset.sec}
                          type="button"
                          onClick={() =>
                            setSettings({
                              ...settings,
                              heroIntervalSeconds: preset.sec,
                            })
                          }
                          className={`px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                            isActive
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. HERO SLIDES MANAGER (ADD, UPLOAD, REORDER, REMOVE) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Slide Images ({(settings.heroImages && settings.heroImages.length > 0) ? settings.heroImages.length : 1} Active)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Slide #1 is the primary storefront cover; additional slides will repeat in order every {settings.heroIntervalSeconds || 3} seconds.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const current = (settings.heroImages && settings.heroImages.length > 0)
                            ? [...settings.heroImages]
                            : [settings.heroImage || DEFAULT_HERO_IMAGES[0]];
                          const newSlideUrl = 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1600&q=80';
                          const next = [...current, newSlideUrl];
                          setSettings({
                            ...settings,
                            heroImages: next,
                            heroImage: next[0],
                          });
                          showNotification('success', 'Added a new hero slide image.');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Slide Image</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {((settings.heroImages && settings.heroImages.length > 0)
                      ? settings.heroImages
                      : [settings.heroImage || DEFAULT_HERO_IMAGES[0]]
                    ).map((imgUrl, index, allSlides) => {
                      return (
                        <div
                          key={index}
                          className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 bg-white border border-slate-200 hover:border-slate-300 transition-colors"
                        >
                          {/* Thumbnail */}
                          <div className="relative w-16 h-12 bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                            <ResilientImage
                              src={imgUrl}
                              alt={`Slide ${index + 1}`}
                              objectPosition={settings.heroImagePosition}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-0 left-0 right-0 bg-black/70 text-white text-[9px] text-center font-mono py-0.5">
                              #{index + 1}
                            </span>
                          </div>

                          {/* Image URL Input & Upload */}
                          <div className="flex-1 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={imgUrl}
                              placeholder="Image URL (e.g. /hero_fashion_atelier_1791716726410.jpg or https://...)"
                              onChange={(e) => {
                                const next = [...allSlides];
                                next[index] = e.target.value;
                                setSettings({
                                  ...settings,
                                  heroImages: next,
                                  heroImage: next[0] || '',
                                });
                              }}
                              className="flex-1 px-3 py-1.5 text-xs border border-slate-300 bg-white"
                            />

                            <label className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer whitespace-nowrap shrink-0">
                              <Upload className="w-3.5 h-3.5" />
                              <span>Upload File</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  handleFileUpload(e, (uploadedUrl) => {
                                    const next = [...allSlides];
                                    next[index] = uploadedUrl;
                                    setSettings({
                                      ...settings,
                                      heroImages: next,
                                      heroImage: next[0] || '',
                                    });
                                    showNotification('success', `Slide #${index + 1} image uploaded successfully.`);
                                  })
                                }
                              />
                            </label>
                          </div>

                          {/* Order & Delete Controls */}
                          <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => {
                                if (index === 0) return;
                                const next = [...allSlides];
                                const temp = next[index];
                                next[index] = next[index - 1];
                                next[index - 1] = temp;
                                setSettings({
                                  ...settings,
                                  heroImages: next,
                                  heroImage: next[0],
                                });
                              }}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none border border-slate-200"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={index === allSlides.length - 1}
                              onClick={() => {
                                if (index === allSlides.length - 1) return;
                                const next = [...allSlides];
                                const temp = next[index];
                                next[index] = next[index + 1];
                                next[index + 1] = temp;
                                setSettings({
                                  ...settings,
                                  heroImages: next,
                                  heroImage: next[0],
                                });
                              }}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none border border-slate-200"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={allSlides.length <= 1}
                              onClick={() => {
                                if (allSlides.length <= 1) {
                                  showNotification('error', 'You must have at least one hero slide.');
                                  return;
                                }
                                const next = allSlides.filter((_, i) => i !== index);
                                setSettings({
                                  ...settings,
                                  heroImages: next,
                                  heroImage: next[0],
                                });
                                showNotification('success', `Removed slide #${index + 1}.`);
                              }}
                              className="p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:pointer-events-none border border-red-200"
                              title="Remove Slide"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. LIVE INTERACTIVE CAROUSEL PREVIEW IN ADMIN */}
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Live Storefront Hero Preview (Cycles every {settings.heroIntervalSeconds || 3}s)
                    </span>
                    <span className="text-[11px] font-mono-tabular text-slate-500">
                      Showing Slide {adminHeroPreviewIdx + 1} of {heroImageList.length}
                    </span>
                  </div>

                  <div className="relative w-full h-48 md:h-56 bg-stone-900 overflow-hidden border border-slate-300">
                    <div
                      className="flex w-full h-full"
                      style={{
                        transform: `translate3d(-${adminHeroPreviewIdx * 100}%, 0, 0)`,
                        transition: isAdminHeroTransitioning
                          ? 'transform 1000ms cubic-bezier(0.25, 1, 0.5, 1)'
                          : 'none',
                        willChange: 'transform',
                      }}
                      onTransitionEnd={handleAdminHeroTransitionEnd}
                    >
                      {extendedAdminHeroSlides.map((imgSrc, idx) => (
                        <div
                          key={idx}
                          className="w-full h-full shrink-0 relative overflow-hidden"
                        >
                          <ResilientImage
                            src={imgSrc}
                            alt="Hero Preview"
                            objectPosition={settings.heroImagePosition}
                            loading={idx <= 1 ? 'eager' : 'lazy'}
                            className="w-full h-full object-cover select-none pointer-events-none"
                          />
                        </div>
                      ))}
                    </div>

                    <div
                      className="absolute inset-0 bg-black pointer-events-none"
                      style={{ opacity: (settings.heroOverlayOpacity || 40) / 100 }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent pointer-events-none" />

                    {/* Preview Content */}
                    <div className="absolute inset-0 p-4 flex flex-col justify-end text-white z-10 pointer-events-none">
                      <div className="space-y-1 max-w-lg">
                        <span className="text-[9px] uppercase tracking-widest text-stone-300 bg-black/40 px-2 py-0.5 backdrop-blur-sm">
                          {settings.shopName} · Repeats every {settings.heroIntervalSeconds || 3}s
                        </span>
                        <h4 className="text-base font-serif-display font-semibold line-clamp-1">
                          {settings.heroHeadline || 'Headline'}
                        </h4>
                        <p className="text-[11px] text-stone-200 line-clamp-1">
                          {settings.heroSubtitle || 'Subtitle'}
                        </p>
                      </div>

                      {/* Preview Dots */}
                      <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                        {heroImageList.map((_, i) => (
                          <div
                            key={i}
                            className={`h-1 transition-all ${
                              i === adminHeroPreviewIdx % heroImageList.length
                                ? 'w-5 bg-white'
                                : 'w-2 bg-white/40'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. TEXT, OVERLAY & BUTTONS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Headline</label>
                    <input
                      type="text"
                      required
                      value={settings.heroHeadline}
                      onChange={(e) => setSettings({ ...settings, heroHeadline: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Subtitle</label>
                    <textarea
                      rows={2}
                      value={settings.heroSubtitle}
                      onChange={(e) => setSettings({ ...settings, heroSubtitle: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Image Fit / Alignment</label>
                    <select
                      value={settings.heroImagePosition}
                      onChange={(e) => setSettings({ ...settings, heroImagePosition: e.target.value as any })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 bg-white"
                    >
                      <option value="center">Center (Recommended)</option>
                      <option value="top">Top</option>
                      <option value="bottom">Bottom</option>
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Hero Scrim Darkness ({settings.heroOverlayOpacity}%)
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={85}
                      value={settings.heroOverlayOpacity}
                      onChange={(e) => setSettings({ ...settings, heroOverlayOpacity: Number(e.target.value) })}
                      className="w-full mt-2"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Button Text</label>
                    <input
                      type="text"
                      value={settings.heroPrimaryButtonText}
                      onChange={(e) => setSettings({ ...settings, heroPrimaryButtonText: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Button Link</label>
                    <input
                      type="text"
                      value={settings.heroPrimaryButtonLink || '#shop'}
                      onChange={(e) => setSettings({ ...settings, heroPrimaryButtonLink: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Secondary Button Text</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={settings.heroSecondaryButtonText}
                        onChange={(e) => setSettings({ ...settings, heroSecondaryButtonText: e.target.value })}
                        className="flex-1 px-3 py-2 text-xs border border-slate-300"
                      />
                      <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={settings.showSecondaryButton}
                          onChange={(e) => setSettings({ ...settings, showSecondaryButton: e.target.checked })}
                        />
                        <span>Show</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Secondary Button Link</label>
                    <input
                      type="text"
                      value={settings.heroSecondaryButtonLink || '#craftsmanship'}
                      onChange={(e) => setSettings({ ...settings, heroSecondaryButtonLink: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Delivery Fee & Regional Options</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Toggle delivery fee charging on or off. When OFF, free delivery is shown. When ON, customers choose between In Dhaka and Out of Dhaka.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 ${
                        settings.enableDeliveryFee !== false
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      }`}
                    >
                      {settings.enableDeliveryFee !== false ? 'Fee Charging ON' : 'Free Delivery Mode'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings({
                          ...settings,
                          enableDeliveryFee: settings.enableDeliveryFee === false ? true : false,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none cursor-pointer ${
                        settings.enableDeliveryFee !== false ? 'bg-slate-900' : 'bg-slate-300'
                      }`}
                      role="switch"
                      aria-checked={settings.enableDeliveryFee !== false}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          settings.enableDeliveryFee !== false ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* When OFF: Free Delivery Banner */}
                {settings.enableDeliveryFee === false && (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <strong className="block text-emerald-950 font-semibold">
                        Free Delivery Mode Active
                      </strong>
                      <p className="text-emerald-800">
                        When this is turned off, the website displays Free Delivery for all customers and charges ৳0 shipping at checkout.
                      </p>
                    </div>
                  </div>
                )}

                {/* When ON: 2 Regional Options Settings */}
                {settings.enableDeliveryFee !== false && (
                  <div className="space-y-4">
                    <div className="p-3 bg-amber-50/70 border border-amber-200 text-xs text-amber-900">
                      <strong>Delivery Fee Charging Active:</strong> Customers at checkout will choose between 2 options: <strong>{settings.deliveryInDhakaLabel || 'In Dhaka'}</strong> and <strong>{settings.deliveryOutOfDhakaLabel || 'Out of Dhaka'}</strong>. Customize the labels and fee amounts below.
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Option 1: In Dhaka */}
                      <div className="p-4 bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-slate-900" />
                            Option 1: In Dhaka
                          </span>
                          <span className="text-xs font-mono-tabular font-bold text-slate-900 bg-white px-2 py-0.5 border border-slate-200">
                            {currency}{Number(settings.deliveryFeeInDhaka ?? 100).toFixed(0)}
                          </span>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Option Label
                            </label>
                            <input
                              type="text"
                              value={settings.deliveryInDhakaLabel ?? 'In Dhaka'}
                              onChange={(e) =>
                                setSettings({ ...settings, deliveryInDhakaLabel: e.target.value })
                              }
                              placeholder="In Dhaka"
                              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Delivery Fee ({currency})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={settings.deliveryFeeInDhaka ?? 100}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  deliveryFeeInDhaka: Math.max(0, Number(e.target.value)),
                                })
                              }
                              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 font-mono-tabular"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Option 2: Out of Dhaka */}
                      <div className="p-4 bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-slate-900" />
                            Option 2: Out of Dhaka
                          </span>
                          <span className="text-xs font-mono-tabular font-bold text-slate-900 bg-white px-2 py-0.5 border border-slate-200">
                            {currency}{Number(settings.deliveryFeeOutOfDhaka ?? 120).toFixed(0)}
                          </span>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Option Label
                            </label>
                            <input
                              type="text"
                              value={settings.deliveryOutOfDhakaLabel ?? 'Out of Dhaka'}
                              onChange={(e) =>
                                setSettings({ ...settings, deliveryOutOfDhakaLabel: e.target.value })
                              }
                              placeholder="Out of Dhaka"
                              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Delivery Fee ({currency})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={settings.deliveryFeeOutOfDhaka ?? 120}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  deliveryFeeOutOfDhaka: Math.max(0, Number(e.target.value)),
                                })
                              }
                              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 font-mono-tabular"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery Information Policy</label>
                    <textarea
                      rows={2}
                      value={settings.deliveryInfo}
                      onChange={(e) => setSettings({ ...settings, deliveryInfo: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Return Policy</label>
                    <textarea
                      rows={2}
                      value={settings.returnPolicy}
                      onChange={(e) => setSettings({ ...settings, returnPolicy: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-6 space-y-4">
                <h2 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">Contact & Footer</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                    <input
                      type="text"
                      value={settings.contactPhone}
                      onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={settings.contactEmail}
                      onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                    <input
                      type="text"
                      value={settings.contactAddress}
                      onChange={(e) => setSettings({ ...settings, contactAddress: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-semibold text-slate-800 mb-1">Social Media Links</p>
                    <p className="text-[11px] text-slate-500 mb-3">
                      Add full profile URLs to display them in the website footer. Leave any field blank to automatically hide that social link/icon on the live site.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label
                          htmlFor="settings-instagram-url"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Instagram URL
                        </label>
                        <input
                          id="settings-instagram-url"
                          type="text"
                          inputMode="url"
                          value={settings.instagramUrl || ''}
                          onChange={(e) => setSettings({ ...settings, instagramUrl: e.target.value })}
                          placeholder="https://instagram.com/yourbrand"
                          className="w-full px-3 py-2 text-xs border border-slate-300"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="settings-facebook-url"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Facebook URL
                        </label>
                        <input
                          id="settings-facebook-url"
                          type="text"
                          inputMode="url"
                          value={settings.facebookUrl || ''}
                          onChange={(e) => setSettings({ ...settings, facebookUrl: e.target.value })}
                          placeholder="https://facebook.com/yourbrand"
                          className="w-full px-3 py-2 text-xs border border-slate-300"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="settings-pinterest-url"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Pinterest URL
                        </label>
                        <input
                          id="settings-pinterest-url"
                          type="text"
                          inputMode="url"
                          value={settings.pinterestUrl || ''}
                          onChange={(e) => setSettings({ ...settings, pinterestUrl: e.target.value })}
                          placeholder="https://pinterest.com/yourbrand"
                          className="w-full px-3 py-2 text-xs border border-slate-300"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Footer Copyright</label>
                    <input
                      type="text"
                      value={settings.footerText}
                      onChange={(e) => setSettings({ ...settings, footerText: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* TAB 5: SUPABASE & DATABASE CONFIGURATION */}
          {activeTab === 'supabase' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                      <Database className="w-5 h-5 text-emerald-700" />
                      <span>Supabase Database & Cloud Storage Integration</span>
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Connect your FashionFlow Pro store to Supabase PostgreSQL, Supabase Auth, Row Level Security, and Storage buckets.
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span
                      className={`px-3 py-1 text-xs font-semibold rounded-full flex items-center gap-1.5 ${
                        storageMode === 'supabase'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-amber-100 text-amber-800 border border-amber-300'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${storageMode === 'supabase' ? 'bg-emerald-600' : 'bg-amber-500'}`} />
                      <span>
                        {storageMode === 'supabase'
                          ? 'Supabase Live Sync'
                          : 'Configuration Needed'}
                      </span>
                    </span>

                    <button
                      type="button"
                      disabled={supabaseTesting}
                      onClick={async () => {
                        setSupabaseTesting(true);
                        setSupabaseTestResult(null);
                        const res = await testSupabaseConnection();
                        setSupabaseTestResult(res);
                        if (res.storageMode) setStorageMode(res.storageMode);
                        setSupabaseTesting(false);
                      }}
                      className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {supabaseTesting ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Testing...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Test Connection</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {supabaseTestResult && (
                  <div
                    role="alert"
                    className={`p-4 border text-xs flex items-start gap-3 ${
                      supabaseTestResult.connected && supabaseTestResult.hasTables
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        supabaseTestResult.connected && supabaseTestResult.hasTables
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    />
                    <div className="space-y-1">
                      <p className="font-semibold">{supabaseTestResult.message}</p>
                      {supabaseTestResult.latencyMs > 0 && (
                        <p className="text-[11px] opacity-80">
                          Round-trip response time: {supabaseTestResult.latencyMs}ms
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
                  <div className="p-4 bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Step 1</span>
                    <h3 className="text-xs font-bold text-slate-900">Run Migrations 003–007</h3>
                    <p className="text-[11px] text-slate-600">
                      Run <code className="bg-slate-200 px-1 text-[10px]">003</code> through <code className="bg-slate-200 px-1 text-[10px]">007_admin_orders_and_catalog_rpcs.sql</code> in Supabase SQL Editor.
                    </p>
                  </div>

                  <div className="p-4 bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Step 2</span>
                    <h3 className="text-xs font-bold text-slate-900">Username &amp; Password Auth</h3>
                    <p className="text-[11px] text-slate-600">
                      Existing <code className="bg-slate-200 px-1 text-[10px]">public.admin_users</code> accounts sign in directly with username &amp; password across all devices.
                    </p>
                  </div>

                  <div className="p-4 bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Step 3</span>
                    <h3 className="text-xs font-bold text-slate-900">Storage Bucket</h3>
                    <p className="text-[11px] text-slate-600">
                      Public bucket <code className="bg-slate-200 px-1 text-[10px]">fashion-assets</code> stores uploaded product &amp; banner images with admin-only upload RLS.
                    </p>
                  </div>

                  <div className="p-4 bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Step 4</span>
                    <h3 className="text-xs font-bold text-slate-900">Cloudflare Pages Vars</h3>
                    <p className="text-[11px] text-slate-600">
                      Set <code className="bg-slate-200 px-1 text-[10px]">VITE_SUPABASE_URL</code> + <code className="bg-slate-200 px-1 text-[10px]">VITE_SUPABASE_PUBLISHABLE_KEY</code> in Cloudflare Pages Build Variables and redeploy.
                    </p>
                  </div>
                </div>
              </div>

              {/* Environment Variables Box */}
              <div className="bg-white border border-slate-200 p-6 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Cloudflare Pages Build Variables (Client-Side)</h2>
                    <p className="text-xs text-slate-500">
                      Cloudflare Pages only needs the public <code className="bg-slate-100 px-1 font-mono-tabular">VITE_*</code> variables during build. Never put secret or service_role keys in <code className="bg-slate-100 px-1 font-mono-tabular">VITE_*</code>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const template = `# Cloudflare Pages Build Variables (Required — Public Client-Side)\nVITE_SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"\nVITE_SUPABASE_PUBLISHABLE_KEY="YOUR_PUBLISHABLE_KEY"`;
                      navigator.clipboard?.writeText(template);
                      setCopiedEnvTemplate(true);
                      setTimeout(() => setCopiedEnvTemplate(false), 2000);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium border border-slate-300"
                  >
                    {copiedEnvTemplate ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedEnvTemplate ? 'Copied to Clipboard' : 'Copy Env Template'}</span>
                  </button>
                </div>

                <pre className="p-4 bg-slate-950 text-emerald-400 font-mono-tabular text-xs overflow-x-auto">
{`# Cloudflare Pages Build Variables (Public - Required for 100% Client-Side Mode)
VITE_SUPABASE_URL="https://your-project.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="your-public-publishable-key"`}
                </pre>
              </div>

              {/* SQL Migration Script */}
              <div className="bg-white border border-slate-200 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      SQL Migrations &amp; RLS Policies (003–007)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Preserves existing <code className="bg-slate-100 px-1 font-mono-tabular">public.admin_users</code> username/password login, enables token-verified admin orders, catalog &amp; settings RPCs, <code className="bg-slate-100 px-1 font-mono-tabular">fashion-assets</code> storage rules, and atomic <code className="bg-slate-100 px-1 font-mono-tabular">create_verified_order</code>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const sqlSnippet = `-- Run 003 through 007_admin_orders_and_catalog_rpcs.sql in Supabase SQL Editor.`;
                        navigator.clipboard?.writeText(sqlSnippet);
                        setCopiedMigrationSql(true);
                        setTimeout(() => setCopiedMigrationSql(false), 2000);
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {copiedMigrationSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedMigrationSql ? 'Copied Note!' : 'Copy Migration Note'}</span>
                    </button>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto bg-slate-950 p-4 border border-slate-800 text-[11px] font-mono-tabular text-slate-300 space-y-1">
                  <p className="text-slate-500">-- Migration files in repository:</p>
                  <p className="text-emerald-400">supabase/migrations/003_sync_existing_tables_and_rls.sql</p>
                  <p className="text-emerald-400">supabase/migrations/004_supabase_auth_and_rls_hardening.sql</p>
                  <p className="text-emerald-400">supabase/migrations/005_restore_username_auth.sql</p>
                  <p className="text-emerald-400">supabase/migrations/006_admin_save_settings_rpc.sql</p>
                  <p className="text-emerald-400">supabase/migrations/007_admin_orders_and_catalog_rpcs.sql</p>
                  <p className="text-amber-300">-- Ensures customer orders and admin edits sync reliably without depending on custom headers in RLS.</p>
                </div>
              </div>

              {/* Data Seeder Tool */}
              <div className="bg-white border border-slate-200 p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Seed Current Catalog to Supabase</h2>
                    <p className="text-xs text-slate-500">
                      Sync or export your {products.length} products and {categories.length} categories safely.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await StoreService.adminSeedDefaultsAsync();
                          await reloadDashboardData();
                          onStoreUpdated();
                          showNotification('success', 'Default catalog synced to Supabase.');
                        } catch (err: any) {
                          showNotification('error', err?.message || 'Failed to sync catalog.');
                        }
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Sync Defaults to DB</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const sqlLit = (val: string) =>
                          `'${String(val ?? '').replace(/\0/g, '').replace(/'/g, "''")}'`;
                        const sqlArr = (arr: string[]) =>
                          arr.length > 0 ? `array[${arr.map(sqlLit).join(', ')}]` : `'{}'::text[]`;

                        const catInserts = categories
                          .map(
                            (c) =>
                              `insert into public.categories (id, name, slug, description, image, display_order, featured) values (${sqlLit(c.id)}, ${sqlLit(c.name)}, ${sqlLit(c.slug)}, ${sqlLit(c.description)}, ${sqlLit(c.image)}, ${Number(c.displayOrder) || 0}, ${Boolean(c.featured)}) on conflict (id) do nothing;`
                          )
                          .join('\n');

                        const prodInserts = products
                          .map(
                            (p) =>
                              `insert into public.products (id, name, sku, description, price, original_price, stock, images, category_ids, sizes, colors, featured, new_arrival, on_sale, published) values (${sqlLit(p.id)}, ${sqlLit(p.name)}, ${sqlLit(p.sku)}, ${sqlLit(p.description)}, ${Number(p.price) || 0}, ${p.originalPrice != null ? Number(p.originalPrice) : 'null'}, ${Math.max(0, Math.floor(Number(p.stock) || 0))}, ${sqlArr(p.images)}, ${sqlArr(p.categoryIds)}, ${sqlArr(p.sizes)}, ${sqlLit(JSON.stringify(p.colors || []))}::jsonb, ${Boolean(p.featured)}, ${Boolean(p.newArrival)}, ${Boolean(p.onSale)}, ${Boolean(p.published)}) on conflict (id) do nothing;`
                          )
                          .join('\n');

                        const allSql = `-- SEED DATA EXPORT FOR SUPABASE\n\n-- 1. Categories\n${catInserts}\n\n-- 2. Products\n${prodInserts}`;
                        navigator.clipboard?.writeText(allSql);
                        setCopiedInsertStatements(true);
                        setTimeout(() => setCopiedInsertStatements(false), 2000);
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-800 text-white hover:bg-emerald-700 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {copiedInsertStatements ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedInsertStatements ? 'Copied Seed SQL!' : 'Copy Catalog Seed SQL'}</span>
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  Clicking &ldquo;Copy Catalog Seed SQL&rdquo; formats your current active categories and products into escaped PostgreSQL INSERT statements ready for the Supabase SQL Editor.
                </p>
              </div>
            </div>
          )}

          {/* TAB 6: SECURITY */}
          {activeTab === 'security' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 bg-white border border-slate-200 p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900">Change Administrator Password</h2>
                <p className="text-xs text-slate-500">
                  Update your administrator username or password securely in Supabase PostgreSQL so changes apply immediately across all devices.
                </p>

                {passwordFormError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800">
                    {passwordFormError}
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      New Username (Optional, currently: {adminUser.username})
                    </label>
                    <input
                      type="text"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder={adminUser.username}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Current Password *</label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">New Password (Optional, 8+ characters)</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Leave blank to keep current password"
                      className="w-full px-3 py-2 text-xs border border-slate-300"
                    />
                  </div>
                  {newPassword.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password *</label>
                      <input
                        type="password"
                        required
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isUpdatingCredentials}
                    className="px-6 py-2.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {isUpdatingCredentials ? 'Saving Credentials...' : 'Save New Password'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-6 bg-white border border-slate-200 p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900">Database &amp; Auth Security Architecture</h2>
                <div className="space-y-3 text-xs text-slate-600">
                  <div className="p-3.5 bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-semibold text-slate-900">Server-Verified Username &amp; Password Auth</p>
                    <p>
                      Administrator credentials are verified strictly on the server against hashed entries in <code className="bg-slate-200 px-1 font-mono-tabular">public.admin_users</code> with <code className="bg-slate-200 px-1 font-mono-tabular">HttpOnly</code> session cookies. No plaintext passwords or admin keys are exposed in browser storage.
                    </p>
                  </div>
                  <div className="p-3.5 bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-semibold text-slate-900">Persistent Cross-Device Data</p>
                    <p>
                      Products, categories, website settings, hero banners, images (<code className="bg-slate-200 px-1 font-mono-tabular">fashion-assets</code>), customer profiles, and orders are persisted solely in shared Supabase PostgreSQL &amp; Storage.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
