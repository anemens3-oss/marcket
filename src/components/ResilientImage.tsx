import React, { useState } from 'react';
import { Shield } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  game?: string;
  className?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  game,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#171717] border border-[#333333] text-[#92918C] p-6 select-none ${className}`}
      >
        <Shield className="w-8 h-8 text-[#C7A77A] mb-2 stroke-[1.5]" />
        <span className="text-xs font-mono-num tracking-wider text-[#F1F0EC] text-center line-clamp-1">
          {alt}
        </span>
        {game && (
          <span className="text-[11px] text-[#92918C] mt-1">
            {game} · MARKET X VAULT
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
