import { useState } from 'react';
import { Landmark } from 'lucide-react';

interface EditorialImageProps {
  src: string;
  alt: string;
  caption?: string;
  className?: string;
  aspectClassName?: string;
}

export function EditorialImage({
  src,
  alt,
  caption,
  className = '',
  aspectClassName = 'aspect-[4/3]',
}: EditorialImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className={`w-full ${className}`}>
      <div
        className={`relative w-full overflow-hidden bg-[#F3F5F8] border border-[#E5E9EF] ${aspectClassName}`}
      >
        {!failed ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#FAFAF7]">
            <Landmark className="w-8 h-8 text-[#B39457] mb-3" aria-hidden="true" />
            <p className="font-serif text-base text-[#172B4D]">{alt}</p>
            <p className="text-xs text-[#526174] mt-1">ALFA RESEARCH Visual Archive</p>
          </div>
        )}
      </div>
      {caption && (
        <figcaption className="mt-2.5 text-xs font-serif italic text-[#526174]">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
