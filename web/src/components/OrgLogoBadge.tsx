import { useState } from 'react';
import type { BrandDTO } from '../../../shared/types';
import { getInitials } from '../lib/format';

export function OrgLogoBadge({
  brand,
  organization,
  size = 'md',
}: {
  brand: BrandDTO;
  organization: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'h-8 w-8 rounded-[8px] text-[11px]'
      : size === 'lg'
        ? 'h-11 w-11 rounded-[12px] text-[14px]'
        : 'h-9 w-9 rounded-[10px] text-[12px]';

  const showImg = Boolean(brand.logoUrl) && !imgFailed;

  return (
    <div
      className={`inline-flex ${dims} shrink-0 items-center justify-center overflow-hidden border border-[#EAECEF] bg-white font-semibold text-[#111315] select-none`}
      aria-hidden="true"
    >
      {showImg ? (
        <img
          src={brand.logoUrl!}
          alt={`${organization} logo`}
          className="h-full w-full object-cover"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span
          className="flex h-full w-full items-center justify-center bg-[#F7F8FA] text-[#374151]"
          style={brand.accentColor ? { color: brand.accentColor } : undefined}
        >
          {getInitials(organization || brand.name)}
        </span>
      )}
    </div>
  );
}
