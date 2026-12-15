import { Avatar } from '@/components/quartz/ui/avatar';
import type { BrandDTO } from '../../../shared/types';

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

  return (
    <Avatar
      type="source"
      size={avatarSize}
      name={organization || brand.name}
      src={brand.logoUrl ?? undefined}
      decorative
    />
  );
}
