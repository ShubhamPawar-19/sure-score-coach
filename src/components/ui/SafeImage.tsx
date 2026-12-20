import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function SafeImage({ src, alt, className = '', fallbackTitle }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EFF2EF] text-[#0F3D2E] p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <ShieldCheck className="h-8 w-8 opacity-60" />
        {fallbackTitle && (
          <p className="mt-2 text-xs font-medium text-[#525B56]">{fallbackTitle}</p>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
