import React, { useState } from 'react';
import { Eye, ShoppingBag, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Product, Category } from '../types';
import { ResilientImage } from './ResilientImage';

interface ProductCardProps {
  product: Product;
  categories: Category[];
  currencySymbol: string;
  onViewDetails: (product: Product, selectedSize: string, selectedColor: string) => void;
  onAddToCart: (product: Product, size: string, color: string, quantity: number) => void;
  onBuyNow: (product: Product, size: string, color: string, quantity: number) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  categories,
  currencySymbol,
  onViewDetails,
  onAddToCart,
  onBuyNow,
}) => {
  const [selectedSize, setSelectedSize] = useState<string>(product.sizes[0] || 'M');
  const [selectedColor, setSelectedColor] = useState<string>(
    product.colors[0]?.name || 'Default'
  );
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const [addedFeedback, setAddedFeedback] = useState<boolean>(false);

  const images = product.images && product.images.length > 0 ? product.images : [''];

  const discountPercentage =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : null;

  const isOutOfStock = product.stock <= 0;

  const primaryCategoryName =
    categories.find((c) => product.categoryIds.includes(c.id))?.name || 'Collection';

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOutOfStock) return;
    onAddToCart(product, selectedSize, selectedColor, 1);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1400);
  };

  const handleBuyNowClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOutOfStock) return;
    onBuyNow(product, selectedSize, selectedColor, 1);
  };

  const nextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveImageIndex((prev) => (prev + 1) % images.length);
  };

  const prevImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveImageIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  return (
    <article className="group flex flex-col bg-white border border-stone-200/90 transition-transform duration-200 hover:-translate-y-0.5">
      {/* 4:3 Image Container */}
      <div
        onClick={() => onViewDetails(product, selectedSize, selectedColor)}
        className="relative aspect-[4/3] w-full bg-stone-100 overflow-hidden cursor-pointer"
      >
        <ResilientImage
          src={images[activeImageIndex]}
          alt={product.name}
          className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Status text kicker (Max 1 clean tag) */}
        <div className="absolute top-3 left-3 bg-stone-950/85 text-stone-100 px-2.5 py-1 text-[11px] font-medium tracking-wider">
          {isOutOfStock
            ? 'Sold Out'
            : discountPercentage
            ? `Save ${discountPercentage}%`
            : product.newArrival
            ? 'New Arrival'
            : product.featured
            ? 'Featured Piece'
            : primaryCategoryName}
        </div>

        {/* Image pagination */}
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={prevImage}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center bg-white/90 text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextImage}
              aria-label="Next image"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center bg-white/90 text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1 bg-black/40">
              {images.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`View image ${idx + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageIndex(idx);
                  }}
                  className={`h-1 transition-all ${
                    activeImageIndex === idx ? 'w-4 bg-white' : 'w-1.5 bg-white/50'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Card Details */}
      <div className="flex flex-col flex-1 p-5 justify-between gap-4">
        <div>
          <h3
            onClick={() => onViewDetails(product, selectedSize, selectedColor)}
            className="text-base font-semibold text-stone-900 hover:text-stone-700 cursor-pointer line-clamp-1"
          >
            {product.name}
          </h3>

          <div className="mt-1.5 flex items-baseline gap-2.5 font-mono-tabular">
            <span className="text-[15px] font-semibold text-stone-900">
              {currencySymbol}
              {product.price.toFixed(2)}
            </span>
            {product.originalPrice && product.originalPrice > product.price && (
              <>
                <span className="text-xs text-stone-400 line-through">
                  {currencySymbol}
                  {product.originalPrice.toFixed(2)}
                </span>
                <span className="text-xs font-medium text-amber-800">
                  -{discountPercentage}%
                </span>
              </>
            )}
          </div>
        </div>

        {/* Sizes and Colors */}
        <div className="space-y-2.5 pt-2 border-t border-stone-100">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-stone-500">Size</span>
            <div className="flex items-center gap-1 flex-wrap justify-end">
              {product.sizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSelectedSize(size)}
                  className={`px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedSize === size
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-stone-500 truncate">
              Color: <strong className="font-medium text-stone-800">{selectedColor}</strong>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {product.colors.map((color) => (
                <button
                  key={color.name}
                  type="button"
                  title={color.name}
                  aria-label={`Select color ${color.name}`}
                  onClick={() => setSelectedColor(color.name)}
                  className={`w-5 h-5 rounded-full border transition-transform ${
                    selectedColor === color.name
                      ? 'ring-2 ring-offset-1 ring-stone-900 scale-105'
                      : 'border-stone-300 hover:scale-105'
                  }`}
                  style={{ backgroundColor: color.hex }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Action Buttons: View Details, Add to Cart, Buy Now */}
        <div className="pt-2 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onViewDetails(product, selectedSize, selectedColor)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View Details</span>
            </button>

            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleAdd}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isOutOfStock
                  ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                  : addedFeedback
                  ? 'bg-emerald-800 text-white'
                  : 'border border-stone-900 text-stone-900 hover:bg-stone-900 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{addedFeedback ? 'Added' : 'Add to Cart'}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isOutOfStock}
            onClick={handleBuyNowClick}
            className={`w-full flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 ${
              isOutOfStock
                ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                : 'bg-stone-900 text-white hover:bg-stone-800'
            }`}
          >
            <span>{isOutOfStock ? 'Unavailable' : 'Buy Now'}</span>
            {!isOutOfStock && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </article>
  );
};
