import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Truck,
  PackageCheck,
  Copy,
  Check,
} from 'lucide-react';
import type {
  CartItem,
  Order,
  OrderItem,
  Product,
  WebsiteSettings,
} from '../types';
import { StoreService } from '../services/storeService';
import { ResilientImage } from './ResilientImage';

interface CheckoutPageProps {
  initialItems: CartItem[];
  checkoutSource: 'buy_now' | 'cart';
  products: Product[];
  settings: WebsiteSettings;
  onReturnToShop: () => void;
  onOrderSuccess: (order: Order, source: 'buy_now' | 'cart') => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  initialItems,
  checkoutSource,
  products,
  settings,
  onReturnToShop,
  onOrderSuccess,
}) => {
  const [items, setItems] = useState<CartItem[]>(() => {
    if (initialItems && initialItems.length > 0) {
      return initialItems;
    }
    // If no initial items, pick the first published product as safe default
    const firstProd = products.find((p) => p.published && p.stock > 0) || products[0];
    if (firstProd) {
      return [
        {
          productId: firstProd.id,
          size: firstProd.sizes[0] || 'Standard',
          color: firstProd.colors[0]?.name || 'Default',
          quantity: 1,
        },
      ];
    }
    return [];
  });

  const [validatedItems, setValidatedItems] = useState<OrderItem[]>([]);
  const [subtotal, setSubtotal] = useState<number>(0);
  const [shippingFee, setShippingFee] = useState<number>(settings.shippingFee);
  const [total, setTotal] = useState<number>(0);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isValidating, setIsValidating] = useState<boolean>(true);

  // Sync with initialItems when prop changes
  useEffect(() => {
    if (initialItems && initialItems.length > 0) {
      setItems(initialItems);
    }
  }, [initialItems]);

  // Customer form fields (empty text sections ready for user input)
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  const [deliveryZone, setDeliveryZone] = useState<'in_dhaka' | 'out_of_dhaka'>('in_dhaka');

  // Inline validation state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Submission & confirmation state
  const [idempotencyKey] = useState<string>(
    () => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [copiedOrderNum, setCopiedOrderNum] = useState(false);

  // Prefill from authenticated Supabase customer profile (never overwrites user-typed values)
  useEffect(() => {
    let active = true;
    StoreService.getCustomerProfileForCheckout()
      .then((profile) => {
        if (!active || !profile) return;
        if (profile.fullName) setCustomerName((prev) => prev || profile.fullName);
        if (profile.phone) setCustomerPhone((prev) => prev || profile.phone);
        if (profile.email) setCustomerEmail((prev) => prev || profile.email);
        if (profile.defaultAddress) setDeliveryAddress((prev) => prev || profile.defaultAddress);
        if (profile.city) setCity((prev) => prev || profile.city);
        if (profile.postalCode) setPostalCode((prev) => prev || profile.postalCode);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const validateWithStore = useCallback(async (currentItems: CartItem[], zone: string) => {
    setIsValidating(true);
    try {
      const result = await StoreService.validateCheckoutAsync(currentItems, zone);
      setValidatedItems(result.items);
      setSubtotal(result.subtotal);
      setShippingFee(result.shippingFee);
      setTotal(result.total);
      setValidationErrors(result.errors);
    } catch (err: any) {
      setValidationErrors([err?.message || 'Unable to verify inventory with server.']);
    } finally {
      setIsValidating(false);
    }
  }, []);

  useEffect(() => {
    validateWithStore(items, deliveryZone);
  }, [items, deliveryZone, validateWithStore]);

  const handleQuantityChange = (index: number, delta: number) => {
    setItems((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;
      const product = products.find((p) => p.id === item.productId);
      const maxStock = product ? product.stock : 99;
      const nextQty = Math.max(1, Math.min(maxStock, item.quantity + delta));
      updated[index] = { ...item, quantity: nextQty };
      return updated;
    });
  };

  const handleVariantChange = (
    index: number,
    field: 'size' | 'color',
    value: string
  ) => {
    setItems((prev) => {
      const updated = [...prev];
      if (!updated[index]) return prev;
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };


  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || confirmedOrder) return;

    // Validate fields with clear user feedback
    const errors: Record<string, string> = {};
    if (!customerName.trim()) errors.name = 'Full customer name is required.';
    if (!customerPhone.trim()) errors.phone = 'Contact phone number is required.';
    if (!deliveryAddress.trim()) errors.address = 'Complete street address is required.';
    if (!city.trim()) errors.city = 'City or district is required.';

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSubmitError('Please complete the highlighted delivery fields to place your order.');
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const result = await StoreService.placeOrderAsync({
        idempotencyKey,
        customerName,
        customerPhone,
        customerEmail,
        deliveryAddress,
        city,
        postalCode,
        orderNotes,
        checkoutSource,
        items,
        deliveryZone,
      });

      if (!result.success || !result.order) {
        setSubmitError(
          result.error || 'Unable to place order. Please check availability.'
        );
        await validateWithStore(items, deliveryZone);
        setIsSubmitting(false);
        return;
      }

      setConfirmedOrder(result.order);
      onOrderSuccess(result.order, checkoutSource);
    } catch (err: any) {
      setSubmitError(
        err?.message || 'An unexpected error occurred while placing your order.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyOrderNumber = () => {
    if (!confirmedOrder) return;
    navigator.clipboard?.writeText(confirmedOrder.orderNumber);
    setCopiedOrderNum(true);
    setTimeout(() => setCopiedOrderNum(false), 2000);
  };

  // ORDER CONFIRMATION VIEW
  if (confirmedOrder) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto bg-white border border-stone-200 p-6 sm:p-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold tracking-wide">
                <CheckCircle2 className="w-4 h-4" />
                <span>Order Verified & Inventory Reserved</span>
              </div>
              <h1 className="text-3xl font-serif-display font-semibold text-stone-900">
                Thank you, {confirmedOrder.customerName}
              </h1>
              <p className="text-sm text-stone-600">
                Your order has been registered and is being prepared for fulfillment.
              </p>
            </div>

            <div className="bg-stone-100 border border-stone-200 p-3.5 text-left sm:text-right shrink-0">
              <span className="block text-[11px] text-stone-500">
                Order Reference
              </span>
              <div className="flex items-center sm:justify-end gap-2 mt-0.5">
                <span className="font-mono-tabular text-base font-bold text-stone-900">
                  {confirmedOrder.orderNumber}
                </span>
                <button
                  type="button"
                  onClick={copyOrderNumber}
                  aria-label="Copy order number"
                  className="p-1 text-stone-500 hover:text-stone-900 transition-colors"
                >
                  {copiedOrderNum ? (
                    <Check className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Delivery & Contact */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div className="space-y-1.5">
              <h2 className="text-xs font-semibold text-stone-500">
                Customer & Contact
              </h2>
              <p className="font-medium text-stone-900">
                {confirmedOrder.customerName}
              </p>
              <p className="font-mono-tabular text-stone-600">
                {confirmedOrder.customerPhone}
              </p>
              {confirmedOrder.customerEmail && (
                <p className="text-stone-600">{confirmedOrder.customerEmail}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xs font-semibold text-stone-500">
                Delivery Destination
              </h2>
              <p className="font-medium text-stone-900">
                {confirmedOrder.deliveryAddress}
              </p>
              <p className="text-stone-600">
                {confirmedOrder.city}
                {confirmedOrder.postalCode ? `, ${confirmedOrder.postalCode}` : ''}
              </p>
              {confirmedOrder.deliveryZone && (
                <p className="text-xs font-semibold text-stone-700 pt-0.5">
                  Delivery Region: <span className="text-stone-900">{confirmedOrder.deliveryZone}</span> ({confirmedOrder.shippingFee === 0 ? 'Free' : `${settings.currencySymbol}${confirmedOrder.shippingFee.toFixed(2)}`})
                </p>
              )}
              <p className="text-xs text-emerald-800 pt-1">
                Fulfillment Status: {confirmedOrder.status}
              </p>
            </div>
          </div>

          {/* Itemized list */}
          <div className="space-y-4 pt-4 border-t border-stone-200">
            <h2 className="text-sm font-semibold text-stone-900">
              Verified Order Items
            </h2>
            <div className="divide-y divide-stone-200 border-t border-b border-stone-200">
              {confirmedOrder.items.map((item, idx) => (
                <div
                  key={`${item.productId}-${idx}`}
                  className="py-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 bg-stone-100 border border-stone-200 shrink-0 overflow-hidden">
                      <ResilientImage
                        src={item.image}
                        alt={item.productName}
                        className="w-full h-full"
                      />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-stone-900">
                        {item.productName}
                      </p>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Size: {item.size} · Color: {item.color} · Qty:{' '}
                        <span className="font-mono-tabular">{item.quantity}</span>
                      </p>
                      <p className="text-xs font-mono-tabular text-stone-500">
                        {settings.currencySymbol}
                        {item.unitPrice.toFixed(2)} each
                      </p>
                    </div>
                  </div>
                  <div className="text-sm font-mono-tabular font-semibold text-stone-900">
                    {settings.currencySymbol}
                    {item.lineTotal.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="space-y-2 text-sm max-w-xs ml-auto font-mono-tabular">
            <div className="flex justify-between text-stone-600">
              <span className="font-sans">Subtotal</span>
              <span>
                {settings.currencySymbol}
                {confirmedOrder.subtotal.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span className="font-sans">Shipping Fee</span>
              <span>
                {confirmedOrder.shippingFee === 0
                  ? 'Complimentary'
                  : `${settings.currencySymbol}${confirmedOrder.shippingFee.toFixed(2)}`}
              </span>
            </div>
            <div className="flex justify-between text-base font-bold text-stone-900 pt-2 border-t border-stone-200">
              <span className="font-sans">Total</span>
              <span>
                {settings.currencySymbol}
                {confirmedOrder.total.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="pt-6 border-t border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-stone-500">
              <PackageCheck className="w-4 h-4 text-stone-700" />
              <span>{settings.deliveryInfo}</span>
            </div>
            <button
              type="button"
              onClick={onReturnToShop}
              className="px-6 py-3 text-xs font-semibold bg-stone-900 text-white hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  // CHECKOUT FORM
  return (
    <div className="min-h-screen bg-[#FAF9F6] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex items-center justify-between border-b border-stone-200 pb-5">
          <button
            type="button"
            onClick={onReturnToShop}
            className="flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-stone-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to {settings.shopName}</span>
          </button>

          <div className="flex items-center gap-2 text-xs text-stone-600">
            <ShieldCheck className="w-4 h-4 text-emerald-800" />
            <span>Verified Secure Checkout</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Customer details form */}
          <form
            onSubmit={handleSubmitOrder}
            noValidate
            className="lg:col-span-7 bg-white border border-stone-200 p-6 sm:p-8 space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-serif-display font-semibold text-stone-900">
                  Delivery & Contact Details
                </h1>
                <p className="text-xs text-stone-500 mt-1">
                  Enter your delivery address below. Available stock and live catalog prices are validated in real time.
                </p>
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                className="p-4 bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Delivery Option: 2 Options when delivery fee is enabled, or Free Delivery notice when disabled */}
            {settings.enableDeliveryFee !== false ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-stone-800">
                    Delivery Option <span className="text-red-600">*</span>
                  </label>
                  <span className="text-[11px] text-stone-500">Choose delivery destination</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDeliveryZone('in_dhaka')}
                    className={`flex items-center justify-between p-3.5 border text-left transition-all cursor-pointer ${
                      deliveryZone === 'in_dhaka'
                        ? 'border-stone-900 bg-stone-900 text-white shadow-sm ring-1 ring-stone-900'
                        : 'border-stone-200 bg-white hover:border-stone-400 text-stone-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          deliveryZone === 'in_dhaka'
                            ? 'border-white bg-white'
                            : 'border-stone-400 bg-transparent'
                        }`}
                      >
                        {deliveryZone === 'in_dhaka' && (
                          <div className="w-2 h-2 rounded-full bg-stone-900" />
                        )}
                      </div>
                      <div>
                        <span className="text-xs font-semibold block">
                          {settings.deliveryInDhakaLabel || 'In Dhaka'}
                        </span>
                        <span
                          className={`text-[11px] block mt-0.5 ${
                            deliveryZone === 'in_dhaka' ? 'text-stone-300' : 'text-stone-500'
                          }`}
                        >
                          Inside Dhaka City
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-mono-tabular font-bold shrink-0">
                      {settings.currencySymbol}
                      {Number(settings.deliveryFeeInDhaka ?? 100).toFixed(0)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeliveryZone('out_of_dhaka')}
                    className={`flex items-center justify-between p-3.5 border text-left transition-all cursor-pointer ${
                      deliveryZone === 'out_of_dhaka'
                        ? 'border-stone-900 bg-stone-900 text-white shadow-sm ring-1 ring-stone-900'
                        : 'border-stone-200 bg-white hover:border-stone-400 text-stone-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          deliveryZone === 'out_of_dhaka'
                            ? 'border-white bg-white'
                            : 'border-stone-400 bg-transparent'
                        }`}
                      >
                        {deliveryZone === 'out_of_dhaka' && (
                          <div className="w-2 h-2 rounded-full bg-stone-900" />
                        )}
                      </div>
                      <div>
                        <span className="text-xs font-semibold block">
                          {settings.deliveryOutOfDhakaLabel || 'Out of Dhaka'}
                        </span>
                        <span
                          className={`text-[11px] block mt-0.5 ${
                            deliveryZone === 'out_of_dhaka' ? 'text-stone-300' : 'text-stone-500'
                          }`}
                        >
                          Outside Dhaka / Nationwide
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-mono-tabular font-bold shrink-0">
                      {settings.currencySymbol}
                      {Number(settings.deliveryFeeOutOfDhaka ?? 120).toFixed(0)}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2.5">
                <Truck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>Free Delivery:</strong> All orders qualify for complimentary express delivery across all locations.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="checkout-name"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm bg-white border ${
                    fieldErrors.name ? 'border-red-500' : 'border-stone-300'
                  } focus:border-stone-900 focus:outline-none`}
                />
                {fieldErrors.name && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-phone"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Phone Number <span className="text-red-600">*</span>
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: '' }));
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm bg-white border ${
                    fieldErrors.phone ? 'border-red-500' : 'border-stone-300'
                  } focus:border-stone-900 focus:outline-none`}
                />
                {fieldErrors.phone && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.phone}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-email"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Email Address <span className="text-stone-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="checkout-email"
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-300 focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="checkout-address"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Full Street Address <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="checkout-address"
                  rows={2}
                  value={deliveryAddress}
                  onChange={(e) => {
                    setDeliveryAddress(e.target.value);
                    if (fieldErrors.address) setFieldErrors((prev) => ({ ...prev, address: '' }));
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm bg-white border ${
                    fieldErrors.address ? 'border-red-500' : 'border-stone-300'
                  } focus:border-stone-900 focus:outline-none`}
                />
                {fieldErrors.address && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.address}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-city"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  City / District <span className="text-red-600">*</span>
                </label>
                <input
                  id="checkout-city"
                  type="text"
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    if (fieldErrors.city) setFieldErrors((prev) => ({ ...prev, city: '' }));
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm bg-white border ${
                    fieldErrors.city ? 'border-red-500' : 'border-stone-300'
                  } focus:border-stone-900 focus:outline-none`}
                />
                {fieldErrors.city && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.city}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-postal"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Postal / ZIP Code <span className="text-stone-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="checkout-postal"
                  type="text"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-300 focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="checkout-notes"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Delivery Notes <span className="text-stone-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="checkout-notes"
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-300 focus:border-stone-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs text-stone-500">
                <Truck className="w-4 h-4 text-stone-700 shrink-0" />
                <span>
                  Complimentary delivery on orders over {settings.currencySymbol}
                  {settings.freeShippingThreshold.toFixed(2)}
                </span>
              </div>

              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  isValidating ||
                  validatedItems.length === 0
                }
                className={`px-8 py-3.5 text-xs font-semibold tracking-wide transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 ${
                  isSubmitting ||
                  isValidating ||
                  validatedItems.length === 0
                    ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
                    : 'bg-stone-900 text-white hover:bg-stone-800 cursor-pointer'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Stock & Submitting...</span>
                  </>
                ) : (
                  <span>
                    Confirm & Place Order ({settings.currencySymbol}
                    {total.toFixed(2)})
                  </span>
                )}
              </button>
            </div>
          </form>

          {/* Order Summary */}
          <div className="lg:col-span-5 bg-white border border-stone-200 p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <h2 className="text-lg font-serif-display font-semibold text-stone-900">
                Order Summary
              </h2>
              {isValidating && (
                <span className="flex items-center gap-1.5 text-xs text-stone-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Validating...</span>
                </span>
              )}
            </div>

            {validationErrors.length > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                {validationErrors.map((err, i) => (
                  <p key={i} className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{err}</span>
                  </p>
                ))}
              </div>
            )}

            {validatedItems.length === 0 && !isValidating ? (
              <div className="py-8 text-center space-y-3 text-stone-500 text-xs">
                <p>No items currently in your checkout bag.</p>
                <button
                  type="button"
                  onClick={onReturnToShop}
                  className="px-4 py-2 bg-stone-900 text-white text-xs font-medium"
                >
                  Return to Shop & Select a Piece
                </button>
              </div>
            ) : (
              <div className="divide-y divide-stone-200">
                {validatedItems.map((vItem, idx) => {
                  const rawProduct = products.find((p) => p.id === vItem.productId);
                  return (
                    <div key={`${vItem.productId}-${idx}`} className="py-4 space-y-3">
                      <div className="flex items-start gap-4">
                        <div className="w-20 h-20 bg-stone-100 border border-stone-200 shrink-0 overflow-hidden">
                          <ResilientImage
                            src={vItem.image}
                            alt={vItem.productName}
                            className="w-full h-full"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm font-semibold text-stone-900 truncate">
                            {vItem.productName}
                          </h3>
                          <p className="text-xs text-stone-500 font-mono-tabular mt-0.5">
                            SKU: {vItem.sku} · {settings.currencySymbol}
                            {vItem.unitPrice.toFixed(2)}
                          </p>

                          {rawProduct && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                              <select
                                aria-label="Select size"
                                value={items[idx]?.size || vItem.size}
                                onChange={(e) =>
                                  handleVariantChange(idx, 'size', e.target.value)
                                }
                                className="px-2 py-1 bg-stone-50 border border-stone-300 text-xs"
                              >
                                {rawProduct.sizes.map((s) => (
                                  <option key={s} value={s}>
                                    Size: {s}
                                  </option>
                                ))}
                              </select>

                              <select
                                aria-label="Select color"
                                value={items[idx]?.color || vItem.color}
                                onChange={(e) =>
                                  handleVariantChange(idx, 'color', e.target.value)
                                }
                                className="px-2 py-1 bg-stone-50 border border-stone-300 text-xs"
                              >
                                {rawProduct.colors.map((c) => (
                                  <option key={c.name} value={c.name}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>

                        <div className="text-right font-mono-tabular">
                          <span className="text-sm font-semibold text-stone-900">
                            {settings.currencySymbol}
                            {vItem.lineTotal.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-stone-500">
                          Quantity (Available: {rawProduct?.stock ?? vItem.quantity})
                        </span>
                        <div className="flex items-center border border-stone-300">
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(idx, -1)}
                            className="w-7 h-7 flex items-center justify-center text-stone-700 hover:bg-stone-100"
                          >
                            -
                          </button>
                          <span className="w-8 text-center font-mono-tabular font-semibold">
                            {vItem.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(idx, 1)}
                            className="w-7 h-7 flex items-center justify-center text-stone-700 hover:bg-stone-100"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Totals */}
            <div className="space-y-2.5 pt-4 border-t border-stone-200 text-sm font-mono-tabular">
              <div className="flex justify-between text-stone-600">
                <span className="font-sans">Subtotal</span>
                <span>
                  {settings.currencySymbol}
                  {subtotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span className="font-sans">
                  {settings.enableDeliveryFee !== false
                    ? `Delivery (${
                        deliveryZone === 'in_dhaka'
                          ? settings.deliveryInDhakaLabel || 'In Dhaka'
                          : settings.deliveryOutOfDhakaLabel || 'Out of Dhaka'
                      })`
                    : 'Delivery'}
                </span>
                <span>
                  {shippingFee === 0
                    ? 'Free'
                    : `${settings.currencySymbol}${shippingFee.toFixed(2)}`}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-stone-900 pt-3 border-t border-stone-200">
                <span className="font-sans">Total Due</span>
                <span>
                  {settings.currencySymbol}
                  {total.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="p-3.5 bg-stone-50 border border-stone-200 text-xs text-stone-600 space-y-1">
              <p className="font-semibold text-stone-800">
                Authentic Material & Sizing Guarantee
              </p>
              <p>{settings.returnPolicy}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
