import React, { useState } from 'react';
import { Shirt } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  objectPosition?: 'center' | 'top' | 'bottom' | 'left' | 'right';
  loading?: 'lazy' | 'eager';
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = '',
  objectPosition = 'center',
  loading = 'lazy',
}) => {
  const [hasError, setHasError] = useState(false);

  const posClass =
    objectPosition === 'top'
      ? 'object-top'
      : objectPosition === 'bottom'
      ? 'object-bottom'
      : objectPosition === 'left'
      ? 'object-left'
      : objectPosition === 'right'
      ? 'object-right'
      : 'object-center';

  if (!src || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-stone-200/90 text-stone-600 p-6 text-center select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <Shirt className="w-8 h-8 stroke-[1.25] mb-2 text-stone-500" />
        <span className="text-xs font-medium tracking-wide text-stone-600 line-clamp-2 max-w-[180px]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={loading}
      onError={() => setHasError(true)}
      className={`object-cover ${posClass} ${className}`}
    />
  );
};
