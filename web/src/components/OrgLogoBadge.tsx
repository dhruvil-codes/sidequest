import { Avatar, AvatarFallback, AvatarImage } from '@/components/quartz/ui/avatar';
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
  const avatarSize = size === 'sm' ? 'sm' : size === 'lg' ? 'lg' : 'default';
  const label = organization || brand.name;
  const monogram = size === 'sm' ? getInitials(label).slice(0, 1) : getInitials(label);

  return (
    <Avatar type="source" size={avatarSize} name={label} decorative>
      {brand.logoUrl && (
        <AvatarImage
          src={brand.logoUrl}
          alt=""
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
      <AvatarFallback>{monogram}</AvatarFallback>
    </Avatar>
  );
}
