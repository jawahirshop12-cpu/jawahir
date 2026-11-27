import React, { useState } from 'react';
import { X, ShoppingBag, ArrowRight, Check } from 'lucide-react';
import type { Product, Category, WebsiteSettings } from '../types';
import { ResilientImage } from './ResilientImage';

interface ProductDetailModalProps {
  product: Product;
  initialSize: string;
  initialColor: string;
  categories: Category[];
  settings: WebsiteSettings;
  onClose: () => void;
  onAddToCart: (product: Product, size: string, color: string, quantity: number) => void;
  onBuyNow: (product: Product, size: string, color: string, quantity: number) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  initialSize,
  initialColor,
  categories: _categories,
  settings,
  onClose,
  onAddToCart,
  onBuyNow,
}) => {
  const [selectedSize, setSelectedSize] = useState(
    initialSize || product.sizes[0] || 'M'
  );
  const [selectedColor, setSelectedColor] = useState(
    initialColor || product.colors[0]?.name || 'Default'
  );
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [addedToast, setAddedToast] = useState(false);

  const images = product.images && product.images.length > 0 ? product.images : [''];
  const isOutOfStock = product.stock <= 0;
  const discountPercentage =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : null;

  const handleAdd = () => {
    if (isOutOfStock) return;
    onAddToCart(product, selectedSize, selectedColor, quantity);
    setAddedToast(true);
    setTimeout(() => setAddedToast(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
    >
      <div className="relative w-full max-w-4xl bg-white border border-stone-200 overflow-hidden my-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-10 w-10 h-10 flex items-center justify-center bg-white/90 text-stone-900 hover:bg-stone-100 border border-stone-200 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-2 items-stretch">
          {/* Gallery */}
          <div className="bg-stone-100 flex flex-col justify-between p-6">
            <div className="aspect-[4/3] w-full bg-white overflow-hidden border border-stone-200">
              <ResilientImage
                src={images[activeImageIdx]}
                alt={product.name}
                className="w-full h-full"
              />
            </div>

            {images.length > 1 && (
              <div className="grid grid-cols-4 gap-2.5 mt-4">
                {images.map((imgUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`aspect-[4/3] overflow-hidden border transition-all ${
                      activeImageIdx === idx
                        ? 'border-stone-900 ring-1 ring-stone-900'
                        : 'border-stone-200 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <ResilientImage
                      src={imgUrl}
                      alt={`${product.name} thumbnail ${idx + 1}`}
                      className="w-full h-full"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Purchasing module */}
          <div className="p-6 md:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <h2
                id="pdp-modal-title"
                className="text-2xl md:text-3xl font-serif-display font-semibold text-stone-900"
              >
                {product.name}
              </h2>

              <div className="flex items-baseline gap-3 font-mono-tabular">
                <span className="text-xl font-semibold text-stone-900">
                  {settings.currencySymbol}
                  {product.price.toFixed(2)}
                </span>
                {product.originalPrice && product.originalPrice > product.price && (
                  <>
                    <span className="text-sm text-stone-400 line-through">
                      {settings.currencySymbol}
                      {product.originalPrice.toFixed(2)}
                    </span>
                    <span className="text-xs font-medium text-amber-800">
                      Save {discountPercentage}%
                    </span>
                  </>
                )}
              </div>

              <p className="text-sm text-stone-600 leading-relaxed">
                {product.description}
              </p>

              {/* Sizes */}
              <div className="space-y-2 pt-2">
                <label className="block text-xs font-semibold text-stone-800">
                  Select Size: <span className="font-normal text-stone-600">{selectedSize}</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {product.sizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSelectedSize(size)}
                      className={`px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        selectedSize === size
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-300 bg-white text-stone-800 hover:border-stone-900'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {/* Colors */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-stone-800">
                  Select Color: <span className="font-normal text-stone-600">{selectedColor}</span>
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {product.colors.map((color) => (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => setSelectedColor(color.name)}
                      className={`flex items-center gap-2 px-3 py-1.5 text-xs border transition-colors whitespace-nowrap shrink-0 ${
                        selectedColor === color.name
                          ? 'border-stone-900 bg-stone-100 font-medium text-stone-900'
                          : 'border-stone-200 text-stone-600 hover:border-stone-400'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-stone-300"
                        style={{ backgroundColor: color.hex }}
                      />
                      <span>{color.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity */}
              {!isOutOfStock && (
                <div className="flex items-center gap-4 pt-1">
                  <span className="text-xs font-semibold text-stone-800">Quantity</span>
                  <div className="flex items-center border border-stone-300">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="w-9 h-9 flex items-center justify-center text-stone-700 hover:bg-stone-100"
                    >
                      -
                    </button>
                    <span className="w-10 text-center text-xs font-mono-tabular font-semibold">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                      className="w-9 h-9 flex items-center justify-center text-stone-700 hover:bg-stone-100"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="space-y-4 pt-4 border-t border-stone-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={handleAdd}
                  className={`flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    isOutOfStock
                      ? 'border-stone-200 bg-stone-100 text-stone-400 cursor-not-allowed'
                      : addedToast
                      ? 'border-emerald-800 bg-emerald-800 text-white'
                      : 'border-stone-900 text-stone-900 hover:bg-stone-900 hover:text-white'
                  }`}
                >
                  {addedToast ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Added to Bag</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      <span>Add to Cart</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={() => onBuyNow(product, selectedSize, selectedColor, quantity)}
                  className={`flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isOutOfStock
                      ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                      : 'bg-stone-900 text-white hover:bg-stone-800'
                  }`}
                >
                  <span>Buy Now</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
